import { createHash, randomUUID, webcrypto } from 'node:crypto';
import { dbDescribe, makeBook, makeUser, resetDb, testClient } from '../testing/db';
import { OfflineService } from './offline.service';

dbDescribe('offline licences against the real schema', () => {
  const db = testClient();
  const body = Buffer.from('Chapter one of a test book.');
  const storage = { getReaderAsset: async () => body };
  const service = new OfflineService(db as any, storage as any);
  const env = { ...process.env };
  const subtle = webcrypto.subtle;
  let publicKey: string;
  let privateKey: webcrypto.CryptoKey;
  beforeAll(async () => {
    process.env.SESSION_SECRET = 's'.repeat(40);
    await resetDb(db);
    const pair = await subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, false, ['wrapKey', 'unwrapKey']);
    publicKey = Buffer.from(await subtle.exportKey('spki', pair.publicKey)).toString('base64');
    privateKey = pair.privateKey;
  });
  afterAll(async () => { process.env = env; await db.$disconnect(); });

  const setup = async (rights?: string[]) => {
    const [author, reader] = [await makeUser(db, 'author'), await makeUser(db, 'reader')];
    const book = await makeBook(db, author.id, 10_000n, rights);
    await db.publicationAsset.create({ data: { publicationVersionId: book.publishedVersionId!, sequence: 1, kind: 'EPUB_CHAPTER', mimeType: 'text/plain', storageKey: randomUUID(), checksumSha256: createHash('sha256').update(body).digest('hex'), sizeBytes: BigInt(body.length) } as any });
    const entitlement = await db.entitlement.create({ data: { userId: reader.id, publicationId: book.id, sourceType: 'PURCHASE', status: 'ACTIVE' } });
    const deviceId = randomUUID();
    const issue = () => service.issue(reader.id, { publicationId: book.id, deviceId, deviceName: 'Test browser', publicKey }, 'web');
    return { reader, book, entitlement, deviceId, issue };
  };

  it('lets the browser unwrap a non-exportable key and decrypt only its own section', async () => {
    const { reader, issue } = await setup();
    const licence: any = await issue();
    expect(licence.key).toBeUndefined();
    const key = await subtle.unwrapKey('raw', Buffer.from(licence.wrappedKey, 'base64'), privateKey, { name: 'RSA-OAEP' }, { name: 'AES-GCM' }, false, ['decrypt']);
    const sealed = await service.asset(reader.id, licence.licenceId, 1);
    expect(sealed.includes(body)).toBe(false);
    const open = (aad: string) => subtle.decrypt({ name: 'AES-GCM', iv: sealed.subarray(0, 12), additionalData: Buffer.from(aad) }, key, sealed.subarray(12));
    await expect(open(`${licence.licenceId}:${licence.versionId}:1`).then((b) => Buffer.from(b).toString())).resolves.toBe(body.toString());
    await expect(open(`${licence.licenceId}:${licence.versionId}:2`)).rejects.toBeDefined();
    const days = (new Date(licence.expiresAt).getTime() - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7);
  });

  it.each(['REVOKED', 'TRANSFERRED', 'SUSPENDED'] as const)('ends access on renewal once the copy is %s', async (status) => {
    const { reader, entitlement, deviceId, issue } = await setup();
    const licence = await issue();
    await db.entitlement.update({ where: { id: entitlement.id }, data: { status } });
    await expect(service.renew(reader.id, licence.licenceId, deviceId, publicKey)).rejects.toMatchObject({ response: { code: 'OFFLINE_ACCESS_ENDED' } });
    await expect(service.asset(reader.id, licence.licenceId, 1)).rejects.toMatchObject({ response: { code: 'OFFLINE_ACCESS_ENDED' } });
    await expect(issue()).rejects.toThrow('no longer have access');
  });

  it('keeps an administrator revocation, and lets a removed download be fetched again', async () => {
    const { reader, deviceId, issue } = await setup();
    const licence = await issue();
    await service.remove(reader.id, licence.licenceId);
    await expect(service.renew(reader.id, licence.licenceId, deviceId, publicKey)).rejects.toThrow('no longer licensed');
    await expect(issue()).resolves.toMatchObject({ licenceId: licence.licenceId });
    await db.offlineLicence.update({ where: { id: licence.licenceId }, data: { revokedAt: new Date(), revokedBy: 'ADMIN' } });
    await expect(issue()).rejects.toThrow('switched off');
  });

  it('needs the offline right and refuses other accounts and devices', async () => {
    const noRight = await setup(['ONLINE_READING', 'COMMERCIAL_DISTRIBUTION']);
    await expect(noRight.issue()).rejects.toThrow('not allowed offline');
    const a = await setup();
    const licence = await a.issue();
    const other = await makeUser(db, 'other');
    await expect(service.asset(other.id, licence.licenceId, 1)).rejects.toThrow('no longer licensed');
    await expect(service.renew(a.reader.id, licence.licenceId, randomUUID(), publicKey)).rejects.toThrow('another device');
  });
});
