import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { providerAmount } from './money';
import { afterSync, parseRecord, type PurchaseRecord } from './recovery';
import { commerce } from './api';

// Only opaque identifiers are stored: never payment credentials or book content.
const slot = (user: string, kind: string, id: string) => `folio.purchase.${user}.${kind}.${id}`;
const save = (name: string, record: PurchaseRecord) => SecureStore.setItemAsync(name, JSON.stringify(record));
const inflight = new Set<string>();

/** Runs a request with a stored idempotency key, reused until the server confirms success. */
export async function withKey<T>(user: string, kind: string, id: string, run: (key: string) => Promise<T>): Promise<T> {
  const name = slot(user, kind, id);
  const record = parseRecord(await SecureStore.getItemAsync(name)) ?? { key: Crypto.randomUUID() };
  await save(name, record);
  const result = await run(record.key);
  await SecureStore.deleteItemAsync(name);
  return result;
}

export async function pay(user: string, kind: 'book' | 'resale', id: string, title: string, coinMinor?: string): Promise<string> {
  const name = slot(user, kind, id);
  if (inflight.has(name)) throw new Error('This purchase is already in progress.');
  inflight.add(name);
  try {
    let record = parseRecord(await SecureStore.getItemAsync(name));
    if (record?.orderId) {
      const state = await commerce.sync(record.orderId);
      const next = afterSync(state);
      if (next === 'review') throw new Error(state.message);
      if (next === 'confirmed') { await SecureStore.deleteItemAsync(name); return 'Your earlier payment is confirmed. Check your library.'; }
      if (next === 'discard') record = null;
    }
    record ??= { key: Crypto.randomUUID() };
    await save(name, record);
    const order = await commerce.checkout(kind, id, record.key, coinMinor);
    await save(name, { ...record, orderId: order.orderId }); // before Checkout, so a killed app can recover
    if (order.alreadyPaid || order.status === 'PAID') return 'This order is already paid. Check your library.';
    if (!order.keyId || !order.providerOrderId) throw new Error('The order is not ready for payment. Try again shortly.');
    const amount = providerAmount(order.amountMinor, order.currency);
    const { default: Razorpay } = await import('react-native-razorpay');
    let result;
    try {
      result = await Razorpay.open({ key: order.keyId, order_id: order.providerOrderId, amount, currency: 'INR', name: 'FOLIO', description: title });
    } catch (e) {
      throw new Error((e as { description?: string }).description || 'Payment was not completed.');
    }
    const verified = await commerce.verify(order.orderId, result);
    if (!verified.accessGranted) throw new Error(verified.message);
    await SecureStore.deleteItemAsync(name);
    return 'Payment confirmed. Check your library.';
  } finally {
    inflight.delete(name);
  }
}

/** After a restart, asks the server to settle anything paid while the app was not listening. */
export async function recoverPending(): Promise<void> {
  const open = (await commerce.orders()).filter((o) => o.status === 'AWAITING_PAYMENT').slice(0, 5);
  for (const order of open) await commerce.sync(order.id);
}
