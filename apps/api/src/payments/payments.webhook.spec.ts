import { PaymentsService } from './payments.service';

describe('PaymentsService webhook inbox', () => {
  const prisma = {
    paymentWebhookEvent: {
      create: jest.fn(),
      findUnique: jest.fn(),
    },
  };
  const razorpay = {
    verifyWebhookSignature: jest.fn(),
  };
  let service: PaymentsService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new PaymentsService(prisma as never, razorpay as never);
  });

  it('stores only settlement fields for order.paid and keeps the payment entity needed by the worker', () => {
    const body = {
      event: 'order.paid',
      payload: {
        order: { entity: { id: 'order_123', notes: { private: 'omit' } } },
        payment: { entity: {
          id: 'pay_123', order_id: 'order_123', amount: 25000,
          currency: 'INR', status: 'captured', email: 'reader@example.com',
          contact: '+910000000000', method: 'card', card: { last4: '4242' },
        } },
      },
    };
    const sanitise = (service as unknown as { sanitiseWebhookPayload: (type: string, value: typeof body) => unknown }).sanitiseWebhookPayload;
    expect(sanitise.call(service, 'order.paid', body)).toEqual({
      event: 'order.paid',
      payload: { payment: { entity: {
        id: 'pay_123', order_id: 'order_123', amount: 25000,
        currency: 'INR', status: 'captured', error_code: null,
        error_description: null,
      } } },
    });
  });

  it('acknowledges only after the signed event has been durably inserted', async () => {
    const rawBody = Buffer.from('{"event":"payment.captured"}');
    razorpay.verifyWebhookSignature.mockReturnValue(true);
    prisma.paymentWebhookEvent.create.mockResolvedValue({ id: 'event_1' });
    const body = {
      event: 'payment.captured',
      payload: { payment: { entity: {
        id: 'pay_123', order_id: 'order_123', amount: 25000,
        currency: 'INR', status: 'captured', email: 'reader@example.com',
      } } },
    };

    await expect(service.handleWebhook(rawBody, 'valid-signature', 'evt_123', body)).resolves.toEqual({ received: true, queued: true });
    expect(razorpay.verifyWebhookSignature).toHaveBeenCalledWith(rawBody, 'valid-signature');
    expect(prisma.paymentWebhookEvent.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        providerEventId: 'evt_123',
        payload: expect.not.objectContaining({ email: 'reader@example.com' }),
      }),
    }));
  });

  it('returns a duplicate acknowledgement for an already stored provider event ID', async () => {
    const rawBody = Buffer.from('{"event":"payment.captured"}');
    razorpay.verifyWebhookSignature.mockReturnValue(true);
    prisma.paymentWebhookEvent.create.mockRejectedValue({ code: 'P2002' });
    prisma.paymentWebhookEvent.findUnique.mockResolvedValue({ status: 'PROCESSED' });
    const body = {
      event: 'payment.captured',
      payload: { payment: { entity: {
        id: 'pay_123', order_id: 'order_123', amount: 25000,
        currency: 'INR', status: 'captured',
      } } },
    };

    await expect(service.handleWebhook(rawBody, 'valid-signature', 'evt_123', body)).resolves.toEqual({ received: true, duplicate: true, status: 'PROCESSED' });
  });
});
