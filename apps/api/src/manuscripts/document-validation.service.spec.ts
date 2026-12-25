import { BadRequestException } from '@nestjs/common';
import { DocumentValidationService } from './document-validation.service';

describe('DocumentValidationService', () => {
  const service = new DocumentValidationService();

  it('recognises a PDF from its file signature rather than the MIME header', async () => {
    const buffer = Buffer.from('%PDF-1.7\n%FOLIO test fixture');
    await expect(service.detectAndValidate(buffer, 'book.pdf')).resolves.toBe('PDF');
  });

  it('rejects a renamed PDF with an EPUB extension', async () => {
    const buffer = Buffer.from('%PDF-1.7\n%FOLIO test fixture');
    await expect(service.detectAndValidate(buffer, 'book.epub')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects empty files', async () => {
    await expect(service.detectAndValidate(Buffer.alloc(0), 'empty.pdf')).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects non-document content', async () => {
    await expect(service.detectAndValidate(Buffer.from('not a document'), 'book.pdf')).rejects.toBeInstanceOf(BadRequestException);
  });


  it('accepts an EPUB with the required mimetype and container entries', async () => {
    const epub = Buffer.from('UEsDBBQAAAAAAKQumF1vYassFAAAABQAAAAIAAAAbWltZXR5cGVhcHBsaWNhdGlvbi9lcHViK3ppcFBLAwQUAAAACACkLphdjPi/9HoAAAClAAAAFgAAAE1FVEEtSU5GL2NvbnRhaW5lci54bWxVjksKAjEQBa8Seisz0X2SAcG1A56gjR0NZtJNEkVvb9z42T14VFFmeixJ3anUyNnCZlzD5Izn3DBmKv+PM4W5hZiofqcKt5QGwXaxsN9t54N+05TbyBJALXSKOLSnkAUUSdFj60LNdJTaMX/FM616BGhn9I9ffyLcC1BLAwQUAAAACACkLphdgQjH3ykAAAA2AAAAEQAAAE9FQlBTL2NvbnRlbnQub3Bms7GvyM1RKEstKs7Mz7NVMtQzULK3sylITM5OTE9FiBsDxe1s9KHidgBQSwECFAMUAAAAAACkLphdb2GrLBQAAAAUAAAACAAAAAAAAAAAAAAAgAEAAAAAbWltZXR5cGVQSwECFAMUAAAACACkLphdjPi/9HoAAAClAAAAFgAAAAAAAAAAAAAAgAE6AAAATUVUQS1JTkYvY29udGFpbmVyLnhtbFBLAQIUAxQAAAAIAKQumF2BCMffKQAAADYAAAARAAAAAAAAAAAAAACAAegAAABPRUJQUy9jb250ZW50Lm9wZlBLBQYAAAAAAwADALkAAABAAQAAAAA=', 'base64');
    await expect(service.detectAndValidate(epub, 'novel.epub')).resolves.toBe('EPUB');
  });

  it('rejects ZIP files that do not contain EPUB metadata', async () => {
    const invalidZipHeader = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x00, 0x00, 0x00, 0x00]);
    await expect(service.detectAndValidate(invalidZipHeader, 'book.epub')).rejects.toBeInstanceOf(BadRequestException);
  });
});
