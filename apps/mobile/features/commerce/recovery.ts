export type PurchaseRecord = { key: string; orderId?: string };
export type SyncResult = { status: string; accessGranted: boolean; review: boolean; message: string };

/** What to do with a stored purchase before opening Checkout again. */
export function afterSync(s: SyncResult): 'confirmed' | 'review' | 'discard' | 'continue' {
  if (s.review) return 'review'; // money captured, no access: never start a second charge
  if (s.accessGranted) return 'confirmed';
  return ['REFUNDED', 'CANCELLED'].includes(s.status) ? 'discard' : 'continue';
}

export function parseRecord(value: string | null): PurchaseRecord | null {
  if (!value) return null;
  try { const r = JSON.parse(value); if (typeof r?.key === 'string') return r; } catch { /* older builds stored the bare key */ }
  return { key: value };
}

export function rupeesToPaise(value: string): string | null {
  const m = /^(\d{1,9})(?:\.(\d{1,2}))?$/.exec(value.trim());
  return m ? String(BigInt(m[1]) * 100n + BigInt((m[2] ?? '').padEnd(2, '0') || '0')) : null;
}
