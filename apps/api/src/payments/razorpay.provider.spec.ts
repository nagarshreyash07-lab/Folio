import { createHmac } from 'node:crypto';
import { RazorpayProvider } from './razorpay.provider';

describe('RazorpayProvider signature checks', () => {
  const provider = new RazorpayProvider();
  const original = { key: 'RAZORPAY_KEY_SECRET', webhook: 'RAZORPAY_WEBHOOK_SECRET' };
  beforeEach(() => { process.env.RAZORPAY_KEY_SECRET = 'test-secret'; process.env.RAZORPAY_WEBHOOK_SECRET = 'webhook-secret'; });
  afterAll(() => { process.env.RAZORPAY_KEY_SECRET = original.key; process.env.RAZORPAY_WEBHOOK_SECRET = original.webhook; });

  it('verifies the checkout HMAC over provider order ID and payment ID', () => {
    const orderId = 'order_ABC123'; const paymentId = 'pay_DEF456';
    const signature = createHmac('sha256', 'test-secret').update(`${orderId}|${paymentId}`).digest('hex');
    expect(provider.verifyCheckoutSignature(orderId, paymentId, signature)).toBe(true);
    expect(provider.verifyCheckoutSignature(orderId, 'pay_OTHER', signature)).toBe(false);
  });
  it('verifies webhook signatures using the exact raw request bytes', () => {
    const body = Buffer.from('{"event":"payment.captured"}');
    const signature = createHmac('sha256', 'webhook-secret').update(body).digest('hex');
    expect(provider.verifyWebhookSignature(body, signature)).toBe(true);
    expect(provider.verifyWebhookSignature(Buffer.from('{"event":"payment.failed"}'), signature)).toBe(false);
    expect(provider.verifyWebhookSignature(body, undefined)).toBe(false);
  });
});
