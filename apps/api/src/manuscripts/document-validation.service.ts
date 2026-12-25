import { BadRequestException, Injectable } from '@nestjs/common';
import * as yauzl from 'yauzl';
import type { Entry, ZipFile } from 'yauzl';

export type ManuscriptFormat = 'PDF' | 'EPUB';

@Injectable()
export class DocumentValidationService {
  async detectAndValidate(buffer: Buffer, originalName: string): Promise<ManuscriptFormat> {
    if (!buffer?.length) throw new BadRequestException('The uploaded file is empty.');
    const extension = originalName.toLowerCase().split('.').pop();

    // PDF signatures may legally follow a small amount of leading data; do not trust MIME headers.
    const pdfHeader = buffer.subarray(0, Math.min(buffer.length, 1024)).indexOf(Buffer.from('%PDF-'));
    if (extension === 'pdf' && pdfHeader >= 0) return 'PDF';

    // EPUB is a ZIP container with mandatory, specifically structured entries.
    if (extension === 'epub' && buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b) {
      try {
        await this.validateEpubContainer(buffer);
      } catch (error) {
        if (error instanceof BadRequestException) throw error;
        throw new BadRequestException('EPUB archive is missing required metadata or is invalid.');
      }
      return 'EPUB';
    }

    throw new BadRequestException('File content does not match a supported PDF or EPUB document.');
  }

  private async validateEpubContainer(buffer: Buffer): Promise<void> {
    const zip = await new Promise<ZipFile>((resolve, reject) => {
      yauzl.fromBuffer(buffer, {
        lazyEntries: true,
        decodeStrings: true,
        validateEntrySizes: true,
        strictFileNames: true,
      }, (error, file) => error || !file ? reject(error ?? new Error('Invalid EPUB archive.')) : resolve(file));
    });

    try {
      await new Promise<void>((resolve, reject) => {
        let entryCount = 0;
        let totalUncompressed = 0;
        let mimetypeValid = false;
        let containerValid = false;
        let sawMimetypeEntry = false;
        let sawContainerEntry = false;
        let settled = false;
        const fail = (error: Error) => {
          if (settled) return;
          settled = true;
          reject(error);
        };
        const finish = () => {
          if (settled) return;
          settled = true;
          if (mimetypeValid && containerValid) resolve();
          else reject(new Error('EPUB container is missing required metadata.'));
        };

        zip.on('error', fail);
        zip.on('end', finish);
        zip.on('entry', (entry: Entry) => {
          entryCount += 1;
          totalUncompressed += entry.uncompressedSize;
          if (entryCount === 1 && entry.fileName !== 'mimetype') {
            fail(new Error('EPUB mimetype entry must be first.'));
            return;
          }
          if (entryCount > 10_000 || totalUncompressed > 500 * 1024 * 1024) {
            fail(new Error('EPUB archive exceeds structural limits.'));
            return;
          }

          if (entry.fileName !== 'mimetype' && entry.fileName !== 'META-INF/container.xml') {
            zip.readEntry();
            return;
          }
          if (entry.fileName === 'mimetype') {
            if (sawMimetypeEntry) { fail(new Error('EPUB contains duplicate mimetype entries.')); return; }
            sawMimetypeEntry = true;
          } else {
            if (sawContainerEntry) { fail(new Error('EPUB contains duplicate container entries.')); return; }
            sawContainerEntry = true;
          }
          const limit = entry.fileName === 'mimetype' ? 128 : 256 * 1024;
          if (entry.uncompressedSize > limit || entry.fileName.endsWith('/')) {
            fail(new Error('EPUB metadata entry is invalid.'));
            return;
          }
          if (entry.fileName === 'mimetype' && entry.compressionMethod !== 0) {
            fail(new Error('EPUB mimetype entry must be uncompressed.'));
            return;
          }

          zip.openReadStream(entry, (streamError, stream) => {
            if (streamError || !stream) {
              fail(streamError ?? new Error('Unable to read EPUB metadata.'));
              return;
            }
            const chunks: Buffer[] = [];
            let received = 0;
            stream.on('data', (chunk: Buffer) => {
              received += chunk.length;
              if (received > limit) {
                stream.destroy(new Error('EPUB metadata entry is too large.'));
                return;
              }
              chunks.push(chunk);
            });
            stream.on('error', fail);
            stream.on('end', () => {
              const content = Buffer.concat(chunks).toString('utf8');
              if (entry.fileName === 'mimetype') mimetypeValid = content === 'application/epub+zip';
              else containerValid = /<container\b/.test(content) && /<rootfile\b/.test(content);
              zip.readEntry();
            });
          });
        });
        zip.readEntry();
      });
    } catch {
      throw new BadRequestException('The uploaded EPUB is not a valid EPUB container.');
    } finally {
      zip.close();
    }
  }
}
