import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { toSafeProviderAmount } from './payment.math';

type RazorpayOrder = { id: string; amount: number; currency: string; status: string };
type RazorpayPayment = { id: string; order_id: string; amount: number; currency: string; status: string; error_code?: string; error_description?: string };
type RazorpayRefund = { id: string; payment_id: string; amount: number; currency: string; status: 'pending' | 'processed' | 'failed'; receipt?: string };

@Injectable()
export class RazorpayProvider {
  isConfigured(): boolean {
    return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET && process.env.RAZORPAY_WEBHOOK_SECRET);
  }

  getPublicKeyId(): string {
    if (!this.isConfigured()) throw new ServiceUnavailableException('Payment processing is not configured.');
    return process.env.RAZORPAY_KEY_ID!;
  }

  verifyCheckoutSignature(orderId: string, paymentId: string, signature: string): boolean {
    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!secret || !/^[a-f0-9]{64}$/i.test(signature)) return false;
    const expected = createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest();
    const actual = Buffer.from(signature, 'hex');
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  verifyWebhookSignature(rawBody: Buffer, signature: string | undefined): boolean {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret || !signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
    const expected = createHmac('sha256', secret).update(rawBody).digest();
    const actual = Buffer.from(signature, 'hex');
    return actual.length === expected.length && timingSafeEqual(actual, expected);
  }

  async createOrder(input: { amountMinor: bigint; currency: 'INR'; receipt: string; orderId: string }): Promise<RazorpayOrder> {
    const amount = toSafeProviderAmount(input.amountMinor);
    return this.request<RazorpayOrder>('/orders', {
      method: 'POST',
      body: JSON.stringify({ amount, currency: input.currency, receipt: input.receipt, notes: { folio_order_id: input.orderId } }),
    });
  }

  async fetchPayment(paymentId: string): Promise<RazorpayPayment> {
    if (!/^pay_[A-Za-z0-9]+$/.test(paymentId)) throw new ServiceUnavailableException('Payment reference is invalid.');
    return this.request<RazorpayPayment>(`/payments/${encodeURIComponent(paymentId)}`, { method: 'GET' });
  }

  async fetchOrderPayments(providerOrderId: string): Promise<{ items: RazorpayPayment[] }> {
    if (!/^order_[A-Za-z0-9]+$/.test(providerOrderId)) throw new ServiceUnavailableException('Payment order reference is invalid.');
    return this.request<{ items: RazorpayPayment[] }>(`/orders/${encodeURIComponent(providerOrderId)}/payments`, { method: 'GET' });
  }

  async createRefund(input: { paymentId: string; amountMinor: bigint; currency: string; receipt: string; orderId: string }): Promise<RazorpayRefund> {
    const amount = toSafeProviderAmount(input.amountMinor);
    const refund = await this.request<RazorpayRefund>(`/payments/${encodeURIComponent(input.paymentId)}/refund`, {
      method: 'POST',
      body: JSON.stringify({ amount, receipt: input.receipt, notes: { folio_order_id: input.orderId, folio_refund_receipt: input.receipt } }),
      headers: { 'X-Refund-Idempotency': input.receipt },
    });
    if (!refund?.id || refund.payment_id !== input.paymentId || refund.amount !== amount || refund.currency !== input.currency || !['pending', 'processed', 'failed'].includes(refund.status)) {
      throw new ServiceUnavailableException('Payment provider refund response did not match the requested refund. Reconciliation is required.');
    }
    return refund;
  }

  private async request<T>(path: string, options: { method: 'GET' | 'POST'; body?: string; headers?: Record<string, string> }): Promise<T> {
    const keyId = process.env.RAZORPAY_KEY_ID;
    const secret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !secret) throw new ServiceUnavailableException('Payment provider credentials are not configured.');
    let response: Response;
    try {
      response = await fetch(`https://api.razorpay.com/v1${path}`, {
        method: options.method,
        headers: {
          Authorization: `Basic ${Buffer.from(`${keyId}:${secret}`).toString('base64')}`,
          Accept: 'application/json',
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...options.headers,
        },
        body: options.body,
        signal: AbortSignal.timeout(12_000),
      });
    } catch {
      throw new ServiceUnavailableException('Payment provider could not be reached. Retry using the same FOLIO idempotency key.');
    }
    const payload = await response.json().catch(() => null) as (T & { error?: { description?: string; code?: string } }) | null;
    if (!response.ok || !payload) {
      // Do not return provider bodies or credentials to clients.
      throw new ServiceUnavailableException('Payment provider rejected or could not complete the request. Reconcile the provider order before retrying.');
    }
    return payload;
  }
}
