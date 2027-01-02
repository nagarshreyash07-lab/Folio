// Encrypted offline copies. Only ciphertext and non-exportable keys are written to this browser.
import { API_BASE, ApiError, apiRequest } from './api';
import { checkLicence } from './offline-policy';

export type OfflineBook = {
  id: string; userId: string; publicationId: string; licenceId: string; versionId: string; keyId: string; key: CryptoKey;
  title: string; assetKind: 'PDF_PAGE' | 'EPUB_CHAPTER'; assetCount: number; stored: number; watermark: string;
  expiresAt: string; clockOffsetMs: number; lastSeenMs: number;
};
type Licence = Omit<OfflineBook, 'id' | 'userId' | 'key' | 'stored' | 'clockOffsetMs' | 'lastSeenMs'> & { wrappedKey: string; serverTime: string };

let opened: Promise<IDBDatabase> | undefined;
function database() {
  opened ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('folio-offline', 1);
    request.onupgradeneeded = () => { for (const name of ['device', 'books', 'assets']) request.result.createObjectStore(name); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { opened = undefined; reject(request.error); };
  });
  return opened;
}
async function run<T>(store: string, mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T> {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const request = work(tx.objectStore(store));
    tx.oncomplete = () => resolve(request ? request.result : (undefined as T));
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
const bytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
const toBase64 = (buffer: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buffer)));
const assetRange = (bookId: string) => IDBKeyRange.bound(`${bookId}:`, `${bookId}:\uffff`);

async function device() {
  const saved = await run<{ id: string; pair: CryptoKeyPair } | undefined>('device', 'readonly', (s) => s.get('this'));
  if (saved) return saved;
  const pair = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, false, ['wrapKey', 'unwrapKey']);
  const made = { id: crypto.randomUUID(), pair };
  await run('device', 'readwrite', (s) => { s.put(made, 'this'); });
  return made;
}
const publicKey = async (pair: CryptoKeyPair) => toBase64(await crypto.subtle.exportKey('spki', pair.publicKey));

export const listBooks = () => run<OfflineBook[]>('books', 'readonly', (s) => s.getAll());

export async function deleteBook(id: string) {
  await run('assets', 'readwrite', (s) => { s.delete(assetRange(id)); });
  await run('books', 'readwrite', (s) => { s.delete(id); });
}

async function save(userId: string, licence: Licence, pair: CryptoKeyPair) {
  const id = `${userId}:${licence.publicationId}`;
  const old = await run<OfflineBook | undefined>('books', 'readonly', (s) => s.get(id));
  const changed = !old || old.keyId !== licence.keyId || old.versionId !== licence.versionId || old.licenceId !== licence.licenceId;
  if (changed) await run('assets', 'readwrite', (s) => { s.delete(assetRange(id)); });
  const key = await crypto.subtle.unwrapKey('raw', bytes(licence.wrappedKey), pair.privateKey, { name: 'RSA-OAEP' }, { name: 'AES-GCM' }, false, ['decrypt']);
  const { wrappedKey: _wrapped, serverTime, ...rest } = licence;
  const now = Date.parse(serverTime);
  const book: OfflineBook = { ...rest, id, userId, key, stored: changed ? 0 : old!.stored, clockOffsetMs: now - Date.now(), lastSeenMs: now };
  await run('books', 'readwrite', (s) => { s.put(book, id); });
  return book;
}

/** Fetches whatever is missing, so an interrupted download carries on where it stopped. */
async function fill(book: OfflineBook, progress?: (done: number, total: number) => void) {
  for (let n = book.stored + 1; n <= book.assetCount; n++) {
    const response = await fetch(`${API_BASE}/reader/offline/licences/${book.licenceId}/assets/${n}`, { credentials: 'include', cache: 'no-store' });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new ApiError(typeof payload.message === 'string' ? payload.message : `Download failed (${response.status}).`, response.status, payload.code);
    }
    const sealed = await response.arrayBuffer();
    await run('assets', 'readwrite', (s) => { s.put(sealed, `${book.id}:${n}`); });
    book.stored = n;
    await run('books', 'readwrite', (s) => { s.put(book, book.id); });
    progress?.(n, book.assetCount);
  }
}

export async function download(userId: string, publicationId: string, progress?: (done: number, total: number) => void) {
  const { id, pair } = await device();
  const deviceName = /Android|iPhone|iPad/.test(navigator.userAgent) ? 'Mobile browser' : 'Web browser';
  const licence = await apiRequest<Licence>('/reader/offline/licences', { method: 'POST', body: JSON.stringify({ publicationId, deviceId: id, deviceName, publicKey: await publicKey(pair) }) });
  await fill(await save(userId, licence, pair), progress);
  void navigator.storage?.persist?.();
}

export async function removeBook(book: OfflineBook) {
  await apiRequest(`/reader/offline/licences/${book.licenceId}`, { method: 'DELETE' }).catch(() => undefined);
  await deleteBook(book.id);
}

/**
 * Renews this account's copies and removes anyone else's. A refusal from the server deletes the copy;
 * being offline or rate limited leaves it until its date.
 */
export async function renewAll(userId: string) {
  const books = await listBooks();
  for (const other of books.filter((b) => b.userId !== userId)) await deleteBook(other.id);
  const mine = books.filter((b) => b.userId === userId);
  if (!mine.length) return;
  const { id, pair } = await device();
  for (const book of mine) {
    try {
      const licence = await apiRequest<Licence>(`/reader/offline/licences/${book.licenceId}/renew`, { method: 'POST', body: JSON.stringify({ deviceId: id, publicKey: await publicKey(pair) }) });
      await fill(await save(userId, licence, pair));
    } catch (error) {
      if (error instanceof ApiError && error.code === 'OFFLINE_ACCESS_ENDED') await deleteBook(book.id);
    }
  }
  window.dispatchEvent(new Event('folio-offline-changed'));
}

/** Called on sign out: copies, keys and the device identity all go. */
export async function wipeOffline() {
  for (const name of ['books', 'assets', 'device']) await run(name, 'readwrite', (s) => { s.clear(); });
}

export async function openSection(book: OfflineBook, sequence: number): Promise<{ text?: string; image?: Blob }> {
  const state = checkLicence(book, Date.now());
  if (state === 'clock') throw new Error('The device clock has moved backwards. Connect to the internet to renew.');
  if (state === 'expired') throw new Error('This copy needs renewing. Connect to the internet and open FOLIO.');
  book.lastSeenMs = Math.max(book.lastSeenMs, Date.now() + book.clockOffsetMs);
  await run('books', 'readwrite', (s) => { s.put(book, book.id); });
  const sealed = await run<ArrayBuffer | undefined>('assets', 'readonly', (s) => s.get(`${book.id}:${sequence}`));
  if (!sealed) throw new Error('This section has not been downloaded yet.');
  const clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: sealed.slice(0, 12), additionalData: new TextEncoder().encode(`${book.licenceId}:${book.versionId}:${sequence}`) }, book.key, sealed.slice(12));
  return book.assetKind === 'EPUB_CHAPTER' ? { text: new TextDecoder().decode(clear) } : { image: new Blob([clear], { type: 'image/png' }) };
}
