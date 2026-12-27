import { PaymentsService } from './payments.service';

const make = (order: any, payments: any[] = []) => {
  const fetchOrderPayments = jest.fn().mockResolvedValue({ items: payments });
  const service = new PaymentsService({ commerceOrder: { findFirst: jest.fn().mockResolvedValue(order) } } as any, { fetchOrderPayments } as any);
  const settle = jest.spyOn(service as any, 'settleCapturedPayment').mockResolvedValue({ status: 'PAID', accessGranted: true, message: 'ok' });
  return { service, settle, fetchOrderPayments };
};
const open = { status: 'AWAITING_PAYMENT', providerOrderId: 'order_A', failureReason: null };

describe('order sync', () => {
  it("does not look up another person's order", async () => {
    const t = make(null);
    await expect(t.service.syncOrder('u2', 'o1')).rejects.toThrow('not found');
    expect(t.fetchOrderPayments).not.toHaveBeenCalled();
  });
  it('settles only a captured payment for this order', async () => {
    const t = make(open, [{ status: 'failed', order_id: 'order_A' }, { status: 'captured', order_id: 'order_B' }, { id: 'pay_1', status: 'captured', order_id: 'order_A' }]);
    await expect(t.service.syncOrder('u1', 'o1')).resolves.toMatchObject({ accessGranted: true });
    expect(t.settle).toHaveBeenCalledWith(expect.objectContaining({ id: 'pay_1' }), false, false);
  });
  it('grants nothing for an authorised but uncaptured payment', async () => {
    const t = make(open, [{ status: 'authorized', order_id: 'order_A' }]);
    await expect(t.service.syncOrder('u1', 'o1')).resolves.toMatchObject({ accessGranted: false });
    expect(t.settle).not.toHaveBeenCalled();
  });
  it('flags a paid order that needs review and never settles it again', async () => {
    const t = make({ status: 'PAID', failureReason: 'refund review' });
    await expect(t.service.syncOrder('u1', 'o1')).resolves.toMatchObject({ accessGranted: false, review: true });
    expect(t.settle).not.toHaveBeenCalled();
  });
});
