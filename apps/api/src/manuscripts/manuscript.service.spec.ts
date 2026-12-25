import { BadRequestException } from '@nestjs/common';
import { ManuscriptService } from './manuscript.service';

describe('ManuscriptService', () => {
  let prisma: any;
  let storage: any;
  let validator: any;
  let scanner: any;
  let service: ManuscriptService;

  beforeEach(() => {
    process.env.NODE_ENV = 'test';
    prisma = {
      $transaction: jest.fn(),
      tx: {
        publication: { create: jest.fn().mockResolvedValue({ id: 'pub-1', title: 'A Test Book', status: 'DRAFT', createdAt: new Date() }) },
        publicationFile: { create: jest.fn().mockResolvedValue({ id: 'file-1', originalName: 'book.pdf', detectedMime: 'application/pdf', sizeBytes: BigInt(20), checksumSha256: 'hash', status: 'CLEAN', createdAt: new Date() }) },
        publicationVersion: { create: jest.fn().mockResolvedValue({ id: 'version-1' }) },
      },
    };
    prisma.$transaction.mockImplementation((callback: (tx: any) => Promise<unknown>) => callback(prisma.tx));
    storage = { bucketName: 'folio-originals-private', putQuarantinedObject: jest.fn(), promoteQuarantinedObject: jest.fn(), deleteObject: jest.fn() };
    validator = { detectAndValidate: jest.fn().mockResolvedValue('PDF') };
    scanner = { scan: jest.fn().mockResolvedValue('CLEAN') };
    service = new ManuscriptService(prisma, storage, validator, scanner);
  });

  it('creates an unapproved draft and keeps storage keys out of the response', async () => {
    const result = await service.upload('user-1', { title: 'A Test Book' }, {
      originalname: '../../book.pdf',
      size: 20,
      buffer: Buffer.from('%PDF-1.7 test'),
    } as Express.Multer.File);

    expect(storage.putQuarantinedObject).toHaveBeenCalledWith(expect.stringMatching(/^quarantine\/[0-9a-f-]+\.pdf$/), expect.any(Buffer), expect.any(String));
    expect(storage.promoteQuarantinedObject).toHaveBeenCalledWith(expect.stringMatching(/^quarantine\//), expect.stringMatching(/^originals\//), expect.any(String));
    expect(prisma.tx.publication.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ creatorId: 'user-1', status: 'DRAFT' }) }));
    expect(prisma.tx.publicationFile.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ uploadedById: 'user-1', status: 'CLEAN' }) }));
    expect(result.publication.file).not.toHaveProperty('storageKey');
    expect(result.publication.file).not.toHaveProperty('bucketName');
  });

  it('keeps the file unapproved when no scanner is configured', async () => {
    scanner.scan.mockResolvedValue('UNAVAILABLE');
    prisma.tx.publicationFile.create.mockResolvedValue({ id: 'file-1', originalName: 'book.pdf', detectedMime: 'application/pdf', sizeBytes: BigInt(20), checksumSha256: 'hash', status: 'UPLOADED', createdAt: new Date() });

    const result = await service.upload('user-1', { title: 'A Test Book' }, {
      originalname: 'book.pdf', size: 20, buffer: Buffer.from('%PDF-1.7 test'),
    } as Express.Multer.File);

    expect(result.publication.file.status).toBe('UPLOADED');
    expect(result.nextStep).toContain('quarantined');
  });


  it('keeps malware-positive files quarantined and marks them INFECTED', async () => {
    scanner.scan.mockResolvedValue('INFECTED');
    prisma.tx.publicationFile.create.mockResolvedValue({ id: 'file-1', originalName: 'book.pdf', detectedMime: 'application/pdf', sizeBytes: BigInt(20), checksumSha256: 'hash', status: 'INFECTED', createdAt: new Date() });

    const result = await service.upload('user-1', { title: 'A Test Book' }, {
      originalname: 'book.pdf', size: 20, buffer: Buffer.from('%PDF-1.7 test'),
    } as Express.Multer.File);

    expect(result.publication.file.status).toBe('INFECTED');
    expect(result.nextStep).toContain('quarantined');
  });

  it('rejects a missing file before storage is called', async () => {
    await expect(service.upload('user-1', { title: 'A Test Book' }, undefined)).rejects.toBeInstanceOf(BadRequestException);
    expect(storage.putQuarantinedObject).not.toHaveBeenCalled();
  });

  it('deletes the quarantined object if database persistence fails', async () => {
    prisma.tx.publication.create.mockRejectedValue(new Error('database unavailable'));

    await expect(service.upload('user-1', { title: 'A Test Book' }, {
      originalname: 'book.pdf', size: 20, buffer: Buffer.from('%PDF-1.7 test'),
    } as Express.Multer.File)).rejects.toThrow('The manuscript could not be registered. Please retry.');

    expect(storage.deleteObject).toHaveBeenCalledWith(expect.stringMatching(/^quarantine\/[0-9a-f-]+\.pdf$/));
  });
});
