// Offline copies: ciphertext in app storage, each licence and its key in the Keystore-backed SecureStore.
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { apiBase, apiRequest, ApiError, tokenStore } from '../../api/client';
import { base64 } from '../reader/api';
import { checkLicence } from './policy';

export type OfflineBook = {
  userId: string; publicationId: string; licenceId: string; versionId: string; keyId: string; key: string;
  title: string; assetKind: 'PDF_PAGE' | 'EPUB_CHAPTER'; assetCount: number; stored: number; watermark: string;
  expiresAt: string; clockOffsetMs: number; lastSeenMs: number;
};
type Licence = Omit<OfflineBook, 'userId' | 'stored' | 'clockOffsetMs' | 'lastSeenMs'> & { serverTime: string };

const INDEX = 'folio.offline.index';
const DEVICE = 'folio.offline.device';
const slot = (userId: string, publicationId: string) => `folio.offline.${userId}.${publicationId}`;
const folder = (userId: string, publicationId: string) => new Directory(Paths.document, 'offline', userId, publicationId);

async function index(): Promise<string[]> {
  return JSON.parse((await SecureStore.getItemAsync(INDEX)) ?? '[]') as string[];
}
async function deviceId() {
  const saved = await SecureStore.getItemAsync(DEVICE);
  if (saved) return saved;
  const made = Crypto.randomUUID();
  await SecureStore.setItemAsync(DEVICE, made);
  return made;
}
async function write(book: OfflineBook) {
  await SecureStore.setItemAsync(slot(book.userId, book.publicationId), JSON.stringify(book));
}
async function read(name: string): Promise<OfflineBook | null> {
  const raw = await SecureStore.getItemAsync(name);
  return raw ? (JSON.parse(raw) as OfflineBook) : null;
}

export async function listBooks(userId: string) {
  const books = await Promise.all((await index()).map(read));
  return books.filter((b): b is OfflineBook => b?.userId === userId);
}

export async function deleteBook(userId: string, publicationId: string) {
  const name = slot(userId, publicationId);
  // The key goes first, so leftover files can never be opened.
  await SecureStore.deleteItemAsync(name);
  const dir = folder(userId, publicationId);
  if (dir.exists) dir.delete();
  await SecureStore.setItemAsync(INDEX, JSON.stringify((await index()).filter((n) => n !== name)));
}

async function save(userId: string, licence: Licence) {
  const old = await read(slot(userId, licence.publicationId));
  const changed = !old || old.keyId !== licence.keyId || old.versionId !== licence.versionId || old.licenceId !== licence.licenceId;
  const dir = folder(userId, licence.publicationId);
  if (changed && dir.exists) dir.delete();
  if (!dir.exists) dir.create({ intermediates: true });
  const { serverTime, ...rest } = licence;
  const now = Date.parse(serverTime);
  const book: OfflineBook = { ...rest, userId, stored: changed ? 0 : old!.stored, clockOffsetMs: now - Date.now(), lastSeenMs: now };
  await write(book);
  const name = slot(userId, licence.publicationId);
  await SecureStore.setItemAsync(INDEX, JSON.stringify([...new Set([...(await index()), name])]));
  return book;
}

async function fill(book: OfflineBook, progress?: (done: number, total: number) => void) {
  const token = await tokenStore.get();
  if (!token) throw new ApiError('Sign in again.', 401);
  for (let n = book.stored + 1; n <= book.assetCount; n++) {
    const response = await fetch(`${apiBase()}/reader/offline/licences/${book.licenceId}/assets/${n}`, { credentials: 'omit', cache: 'no-store', headers: { Authorization: `Bearer ${token}`, 'X-Folio-Client': 'android' } });
    if (!response.ok) {
      const payload = await response.json().catch(() => ({}));
      throw new ApiError(typeof payload.message === 'string' ? payload.message : `Download failed (${response.status}).`, response.status, payload.code);
    }
    const file = new File(folder(book.userId, book.publicationId), `${n}.bin`);
    if (!file.exists) file.create();
    file.write(new Uint8Array(await response.arrayBuffer()));
    book.stored = n;
    await write(book);
    progress?.(n, book.assetCount);
  }
}

export async function download(userId: string, publicationId: string, progress?: (done: number, total: number) => void) {
  const licence = await apiRequest<Licence>('/reader/offline/licences', { method: 'POST', body: JSON.stringify({ publicationId, deviceId: await deviceId(), deviceName: 'Android app' }) });
  await fill(await save(userId, licence), progress);
}

export async function removeBook(book: OfflineBook) {
  await apiRequest(`/reader/offline/licences/${book.licenceId}`, { method: 'DELETE' }).catch(() => undefined);
  await deleteBook(book.userId, book.publicationId);
}

/** Only a clear refusal from the server deletes a copy; being offline leaves it until its date. */
export async function renewAll(userId: string) {
  for (const name of await index()) {
    const book = await read(name);
    if (book && book.userId !== userId) await deleteBook(book.userId, book.publicationId);
  }
  for (const book of await listBooks(userId)) {
    try {
      const licence = await apiRequest<Licence>(`/reader/offline/licences/${book.licenceId}/renew`, { method: 'POST', body: JSON.stringify({ deviceId: await deviceId() }) });
      await fill(await save(userId, licence));
    } catch (error) {
      if (error instanceof ApiError && error.code === 'OFFLINE_ACCESS_ENDED') await deleteBook(book.userId, book.publicationId);
    }
  }
}

export async function wipeOffline() {
  for (const name of await index()) await SecureStore.deleteItemAsync(name);
  await SecureStore.deleteItemAsync(INDEX);
  await SecureStore.deleteItemAsync(DEVICE);
  const root = new Directory(Paths.document, 'offline');
  if (root.exists) root.delete();
}

/** Decrypts one section into memory. Nothing readable is written to disk. */
export async function openSection(book: OfflineBook, sequence: number): Promise<{ text?: string; uri?: string }> {
  const state = checkLicence(book, Date.now());
  if (state === 'clock') throw new Error('The device clock has moved backwards. Connect to the internet to renew.');
  if (state === 'expired') throw new Error('This copy needs renewing. Connect to the internet and open FOLIO.');
  book.lastSeenMs = Math.max(book.lastSeenMs, Date.now() + book.clockOffsetMs);
  await write(book);
  const file = new File(folder(book.userId, book.publicationId), `${sequence}.bin`);
  if (!file.exists) throw new Error('This section has not been downloaded yet.');
  const key = await Crypto.AESEncryptionKey.import(book.key, 'base64');
  const clear = await Crypto.aesDecryptAsync(Crypto.AESSealedData.fromCombined(await file.bytes()), key, { additionalData: new TextEncoder().encode(`${book.licenceId}:${book.versionId}:${sequence}`) });
  return book.assetKind === 'EPUB_CHAPTER' ? { text: new TextDecoder().decode(clear) } : { uri: `data:image/png;base64,${base64(clear)}` };
}
