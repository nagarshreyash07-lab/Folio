import { apiRequest } from '../../api/client';
import type { SyncResult } from './recovery';
export type Listing = { id: string; publicationId?: string; title: string; slug?: string; priceMinor: string; currency?: string; expiresAt?: string };
export type Mine = { id: string; entitlementId: string; status: string; priceMinor: string; couponCode: string | null };
export type Wallet = { balanceMinor: string; entries: { id: string; amountMinor: string; reason: string; createdAt: string }[] };
export type Order = { id: string; orderNumber: string; status: string; currency: string; totalMinor: string; createdAt: string; items: { title: string; amountMinor: string; currency: string }[] };
export type Connection = { id: string; name: string; accepted: boolean; incoming: boolean };
export type Checkout = { orderId: string; status: string; alreadyPaid?: boolean; keyId?: string; providerOrderId?: string; amountMinor?: string; currency?: string };
export type Gift = { orderId: string; title: string; direction: 'SENT' | 'RECEIVED'; name: string; amountMinor: string; reversed: boolean; createdAt: string };
const post = <T>(path: string, body: unknown = {}) => apiRequest<T>(path, { method: 'POST', body: JSON.stringify(body) });
export const commerce = {
 wallet: () => apiRequest<Wallet>('/me/transfers/wallet'), orders: () => apiRequest<Order[]>('/payments/orders'),
 listings: () => apiRequest<Listing[]>('/transfers/listings'), mine: () => apiRequest<Mine[]>('/me/transfers/listings'),
 coupon: (code: string) => apiRequest<Listing>(`/me/transfers/coupons/${encodeURIComponent(code)}`),
 list: (entitlementId: string, priceMinor: string) => post('/me/transfers/listings', { entitlementId, priceMinor }),
 cancel: (id: string) => post(`/me/transfers/listings/${encodeURIComponent(id)}/cancel`),
 gift: (connectionId: string, publicationId: string, idempotencyKey: string) => post('/payments/gifts', { connectionId, publicationId, idempotencyKey }),
 connections: () => apiRequest<Connection[]>('/me/connections'),
 checkout: (kind: 'book' | 'resale', id: string, idempotencyKey: string, coinMinor?: string) => post<Checkout>(kind === 'book' ? '/payments/checkout' : '/payments/resale-checkout', { [kind === 'book' ? 'publicationId' : 'listingId']: id, idempotencyKey, ...(coinMinor ? { coinMinor } : {}) }),
 sync: (id: string) => post<SyncResult>(`/payments/orders/${encodeURIComponent(id)}/sync`),
 myGifts: () => apiRequest<Gift[]>('/payments/my-gifts'),
 verify: (id: string, result: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => post<{ status: string; accessGranted: boolean; message: string }>(`/payments/orders/${encodeURIComponent(id)}/verify`, result),
};
