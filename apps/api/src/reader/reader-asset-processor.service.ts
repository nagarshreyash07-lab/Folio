import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { execFile as execFileCallback } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { promises as fs } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import * as yauzl from 'yauzl';
import type { Entry, ZipFile } from 'yauzl';
import { PrismaService } from '../database/prisma.service';
import { PrivateObjectStorageService } from '../storage/private-object-storage.service';

type DerivedAsset = {
  sequence: number;
  title: string | null;
  kind: 'PDF_PAGE' | 'EPUB_CHAPTER';
  mimeType: 'image/png' | 'text/plain';
  body: Buffer;
};

type ClaimedJob = { id: string; publicationId: string; publicationVersionId: string; attempts: number };

function runCommand(command: string, args: string[], timeout = 120_000): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFileCallback(command, args, { timeout, maxBuffer: 2 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      if (error) reject(new Error(`${command} failed: ${(stderr || error.message || '').slice(0, 800)}`));
      else resolve({ stdout: String(stdout), stderr: String(stderr) });
    });
  });
}

@Injectable()
export class ReaderAssetProcessorService {
  private readonly logger = new Logger(ReaderAssetProcessorService.name);
  private readonly maxPages = boundedNumber(process.env.READER_MAX_PAGES, 1200, 1, 2000);
  private readonly maxDerivedBytes = boundedNumber(process.env.READER_MAX_DERIVED_MB, 300, 25, 1000) * 1024 * 1024;

  constructor(private readonly prisma: PrismaService, private readonly storage: PrivateObjectStorageService) {}

  /** Claims one durable job using SKIP LOCKED so multiple worker processes can run safely. */
  async processNextJob(): Promise<boolean> {
    const claimed = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<ClaimedJob[]>(Prisma.sql`
        WITH candidate AS (
          SELECT "id" FROM "ReaderAssetJob"
          WHERE "status" = 'QUEUED'::"ReaderAssetJobStatus"
             OR ("status" = 'PROCESSING'::"ReaderAssetJobStatus" AND "lockedAt" < NOW() - INTERVAL '30 minutes')
          ORDER BY "createdAt" ASC
          FOR UPDATE SKIP LOCKED
          LIMIT 1
        )
        UPDATE "ReaderAssetJob" AS job
        SET "status" = 'PROCESSING'::"ReaderAssetJobStatus",
            "attempts" = job."attempts" + 1,
            "lockedAt" = NOW(),
            "updatedAt" = NOW()
        FROM candidate
        WHERE job."id" = candidate."id"
        RETURNING job."id", job."publicationId", job."publicationVersionId", job."attempts"
      `);
      return rows[0] ?? null;
    });
    if (!claimed) return false;

    try {
      await this.processVersion(claimed.publicationId, claimed.publicationVersionId);
      await this.prisma.readerAssetJob.update({
        where: { id: claimed.id },
        data: { status: 'COMPLETED', lockedAt: null, lastError: null },
      });
    } catch (error) {
      const message = (error instanceof Error ? error.message : 'Unknown processing error').replace(/[\r\n\t]/g, ' ').slice(0, 950);
      const finalFailure = claimed.attempts >= 5;
      await this.prisma.readerAssetJob.update({
        where: { id: claimed.id },
        data: { status: finalFailure ? 'FAILED' : 'QUEUED', lockedAt: null, lastError: message },
      });
      this.logger.error(`Reader asset job ${claimed.id} ${finalFailure ? 'failed permanently' : 'will retry'}: ${message}`);
    }
    return true;
  }

  private async processVersion(publicationId: string, versionId: string): Promise<void> {
    const publication = await this.prisma.publication.findFirst({
      where: { id: publicationId, status: 'PUBLISHED', publishedVersionId: versionId },
      select: {
        id: true,
        title: true,
        priceMinor: true,
        publishedLicence: { select: { id: true, status: true, territoryMode: true, validFrom: true, expiresAt: true, rights: { select: { rightType: true, allowed: true } } } },
        publishedVersion: { select: { id: true, checksumSha256: true, originalFile: { select: { id: true, storageKey: true, detectedMime: true, status: true, checksumSha256: true } } } },
      },
    });
    if (!publication?.publishedVersion || publication.publishedVersion.id !== versionId) {
      throw new Error('The publication is no longer attached to this version.');
    }
    const now = new Date();
    const licence = publication.publishedLicence;
    if (!licence || licence.status !== 'APPROVED' || licence.territoryMode !== 'WORLDWIDE'
      || (licence.validFrom && licence.validFrom > now) || (licence.expiresAt && licence.expiresAt <= now)
      || !licence.rights.some((right) => right.rightType === 'ONLINE_READING' && right.allowed)
      || (publication.priceMinor !== null && publication.priceMinor > 0n
        && !licence.rights.some((right) => right.rightType === 'COMMERCIAL_DISTRIBUTION' && right.allowed))) {
      throw new Error('The publication no longer has a current licence for its reading and commercial-distribution model.');
    }
    const original = publication.publishedVersion.originalFile;
    if (original.status !== 'CLEAN') throw new Error('The original manuscript did not pass malware scanning.');
    const source = await this.storage.getProtectedObject(original.storageKey);
    const sourceChecksum = createHash('sha256').update(source).digest('hex');
    if (sourceChecksum !== original.checksumSha256 || sourceChecksum !== publication.publishedVersion.checksumSha256) throw new Error('The original manuscript failed its stored checksum verification.');
    const assets = original.detectedMime === 'application/pdf'
      ? await this.renderPdf(source, publication.title)
      : original.detectedMime === 'application/epub+zip'
        ? await this.renderEpub(source)
        : (() => { throw new Error('The original manuscript format is not supported by the reader processor.'); })();

    if (!assets.length) throw new Error('No readable content was produced from the manuscript.');
    const uploadedKeys: string[] = [];
    const runId = randomUUID();
    const previousAssets = await this.prisma.publicationAsset.findMany({ where: { publicationVersionId: versionId }, select: { storageKey: true } });
    let totalBytes = 0;
    try {
      const rows: Array<{
        id: string; publicationVersionId: string; kind: 'PDF_PAGE' | 'EPUB_CHAPTER'; sequence: number;
        title: string | null; storageKey: string; mimeType: string; checksumSha256: string; sizeBytes: bigint;
      }> = [];
      for (const asset of assets) {
        totalBytes += asset.body.byteLength;
        if (totalBytes > this.maxDerivedBytes) throw new Error('Derived reading assets exceed the configured processing limit.');
        const checksum = createHash('sha256').update(asset.body).digest('hex');
        const extension = asset.kind === 'PDF_PAGE' ? 'png' : 'txt';
        const key = `reader-assets/${publicationId}/${versionId}/${runId}/${asset.kind.toLowerCase()}/${String(asset.sequence).padStart(5, '0')}.${extension}`;
        await this.storage.putReaderAsset(key, asset.body, asset.mimeType, checksum);
        uploadedKeys.push(key);
        rows.push({
          id: randomUUID(), publicationVersionId: versionId, kind: asset.kind, sequence: asset.sequence,
          title: asset.title, storageKey: key, mimeType: asset.mimeType, checksumSha256: checksum,
          sizeBytes: BigInt(asset.body.byteLength),
        });
      }
      await this.prisma.$transaction(async (tx) => {
        const stillCurrent = await tx.publication.findFirst({
          where: { id: publicationId, status: 'PUBLISHED', publishedVersionId: versionId },
          select: { id: true },
        });
        if (!stillCurrent) throw new Error('Publication changed while reader assets were being generated.');
        await tx.publicationAsset.deleteMany({ where: { publicationVersionId: versionId } });
        await tx.publicationAsset.createMany({ data: rows });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
      await Promise.all(previousAssets.map((asset) => this.storage.deleteReaderAsset(asset.storageKey).catch((error) => {
        this.logger.warn(`Obsolete reader asset cleanup failed for ${asset.storageKey}: ${(error as Error).message}`);
      })));
    } catch (error) {
      await Promise.all(uploadedKeys.map((key) => this.storage.deleteReaderAsset(key).catch(() => undefined)));
      throw error;
    }
  }

  private async renderPdf(buffer: Buffer, title: string): Promise<DerivedAsset[]> {
    const directory = await fs.mkdtemp(join(tmpdir(), 'folio-reader-pdf-'));
    const input = join(directory, 'source.pdf');
    const prefix = join(directory, 'page');
    try {
      await fs.writeFile(input, buffer, { mode: 0o600 });
      const info = await runCommand(process.env.PDFINFO_BIN ?? 'pdfinfo', [input], 30_000);
      const pageCount = Number(info.stdout.match(/^Pages:\s+(\d+)/m)?.[1] ?? 0);
      if (!Number.isInteger(pageCount) || pageCount < 1 || pageCount > this.maxPages) {
        throw new Error(`PDF page count is missing or exceeds the configured limit of ${this.maxPages}.`);
      }
      const result: DerivedAsset[] = [];
      let totalRenderedBytes = 0;
      for (let page = 1; page <= pageCount; page += 1) {
        await runCommand(process.env.PDFTOPPM_BIN ?? 'pdftoppm', [
          '-f', String(page), '-l', String(page), '-singlefile', '-png', '-scale-to', '1600', input, `${prefix}-${page}`,
        ], 120_000);
        const body = await fs.readFile(`${prefix}-${page}.png`);
        if (!body.length || body.byteLength > 12 * 1024 * 1024) throw new Error(`Rendered PDF page ${page} is empty or too large.`);
        totalRenderedBytes += body.byteLength;
        if (totalRenderedBytes > this.maxDerivedBytes) throw new Error('Rendered PDF exceeds the configured derived-asset size limit.');
        result.push({ sequence: page, title: `${title} — Page ${page}`, kind: 'PDF_PAGE', mimeType: 'image/png', body });
      }
      return result;
    } finally {
      await fs.rm(directory, { recursive: true, force: true });
    }
  }

  private async renderEpub(buffer: Buffer): Promise<DerivedAsset[]> {
    const entries = await this.readEpubTextEntries(buffer);
    const container = entries.get('META-INF/container.xml');
    if (!container) throw new Error('EPUB container metadata is missing.');
    const rootfilePath = container.match(/full-path\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!rootfilePath) throw new Error('EPUB package document could not be located.');
    const opfPath = normaliseZipPath(rootfilePath);
    const opf = entries.get(opfPath);
    if (!opf) throw new Error('EPUB package document is missing.');

    const manifest = new Map<string, { href: string; mediaType: string }>();
    for (const match of opf.matchAll(/<item\b([^>]*)\/?\s*>/gi)) {
      const attrs = parseXmlAttributes(match[1] ?? '');
      if (attrs.id && attrs.href && attrs['media-type']) manifest.set(attrs.id, { href: attrs.href, mediaType: attrs['media-type'] });
    }
    const spineIds = [...opf.matchAll(/<itemref\b([^>]*)\/?\s*>/gi)]
      .map((match) => parseXmlAttributes(match[1] ?? '').idref)
      .filter((value): value is string => Boolean(value));
    const result: DerivedAsset[] = [];
    let totalChapterBytes = 0;
    const opfDirectory = posix.dirname(opfPath);
    for (const id of spineIds) {
      const item = manifest.get(id);
      if (!item || !['application/xhtml+xml', 'text/html'].includes(item.mediaType)) continue;
      const href = decodeURIComponent(item.href.split('#')[0] ?? '');
      const path = normaliseZipPath(posix.join(opfDirectory, href));
      const chapter = entries.get(path);
      if (!chapter) continue;
      const text = htmlToPlainText(chapter);
      if (!text) continue;
      const chapterBytes = Buffer.byteLength(text, 'utf8');
      if (chapterBytes > 3 * 1024 * 1024) throw new Error('An EPUB chapter exceeds the reader chapter size limit.');
      totalChapterBytes += chapterBytes;
      if (totalChapterBytes > this.maxDerivedBytes) throw new Error('EPUB chapters exceed the configured derived-asset size limit.');
      const title = extractChapterTitle(chapter) || `Chapter ${result.length + 1}`;
      result.push({ sequence: result.length + 1, title, kind: 'EPUB_CHAPTER', mimeType: 'text/plain', body: Buffer.from(text, 'utf8') });
      if (result.length > 500) throw new Error('EPUB contains more than 500 readable chapters.');
    }
    if (!result.length) throw new Error('No readable chapters were found in the EPUB spine.');
    return result;
  }

  private async readEpubTextEntries(buffer: Buffer): Promise<Map<string, string>> {
    const zip = await new Promise<ZipFile>((resolve, reject) => {
      yauzl.fromBuffer(buffer, { lazyEntries: true, decodeStrings: true, validateEntrySizes: true, strictFileNames: true }, (error, file) => {
        if (error || !file) reject(error ?? new Error('EPUB could not be opened.'));
        else resolve(file);
      });
    });
    const results = new Map<string, string>();
    try {
      await new Promise<void>((resolve, reject) => {
        let count = 0;
        let totalUncompressed = 0;
        let totalRelevantBytes = 0;
        let settled = false;
        const fail = (error: Error) => { if (!settled) { settled = true; reject(error); } };
        zip.on('error', fail);
        zip.on('end', () => { if (!settled) { settled = true; resolve(); } });
        zip.on('entry', (entry: Entry) => {
          count += 1;
          totalUncompressed += entry.uncompressedSize;
          if (count > 10_000 || totalUncompressed > 500 * 1024 * 1024) { fail(new Error('EPUB exceeds safe archive processing limits.')); return; }
          let name: string;
          try { name = normaliseZipPath(entry.fileName); }
          catch (error) { fail(error instanceof Error ? error : new Error('EPUB contains an unsafe path.')); return; }
          if (results.has(name)) { fail(new Error('EPUB contains duplicate normalised archive paths.')); return; }
          const relevant = name === 'META-INF/container.xml' || /\.(opf|xhtml|html|htm)$/i.test(name);
          if (!relevant || name.endsWith('/')) { zip.readEntry(); return; }
          if (entry.uncompressedSize > 20 * 1024 * 1024) { fail(new Error('EPUB reading document exceeds the processing limit.')); return; }
          zip.openReadStream(entry, (error, stream) => {
            if (error || !stream) { fail(error ?? new Error('Unable to read EPUB content.')); return; }
            const chunks: Buffer[] = [];
            let received = 0;
            stream.on('data', (chunk: Buffer) => {
              received += chunk.length;
              totalRelevantBytes += chunk.length;
              if (received > 20 * 1024 * 1024) { stream.destroy(new Error('EPUB reading document is too large.')); return; }
              if (totalRelevantBytes > this.maxDerivedBytes) { stream.destroy(new Error('EPUB text resources exceed the configured processing limit.')); return; }
              chunks.push(chunk);
            });
            stream.on('error', fail);
            stream.on('end', () => { if (settled) return; results.set(name, Buffer.concat(chunks).toString('utf8')); zip.readEntry(); });
          });
        });
        zip.readEntry();
      });
      return results;
    } finally {
      zip.close();
    }
  }
}

function normaliseZipPath(value: string): string {
  const decoded = decodeURIComponent(value.replace(/\\/g, '/'));
  if (decoded.startsWith('/') || /^[a-zA-Z]:/.test(decoded)) throw new Error('EPUB contains an unsafe absolute path.');
  const normalised = posix.normalize(decoded);
  if (normalised === '..' || normalised.startsWith('../')) throw new Error('EPUB contains a path traversal entry.');
  return normalised;
}

function parseXmlAttributes(source: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const match of source.matchAll(/([\w:-]+)\s*=\s*(["'])(.*?)\2/g)) result[match[1] ?? ''] = decodeXmlEntities(match[3] ?? '');
  return result;
}

function decodeXmlEntities(value: string): string {
  const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith('#x')) {
      const code = Number.parseInt(entity.slice(2), 16);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    if (entity.startsWith('#')) {
      const code = Number.parseInt(entity.slice(1), 10);
      return Number.isFinite(code) && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    return named[entity.toLowerCase()] ?? match;
  });
}

export function htmlToPlainText(source: string): string {
  const text = source
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|svg|math|iframe|object|embed|form)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<(br|hr)\b[^>]*>/gi, '\n')
    .replace(/<\/(p|div|section|article|h[1-6]|li|tr|blockquote|pre)\s*>/gi, '\n\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeXmlEntities(text)
    .replace(/\r/g, '\n')
    .replace(/[\t\f\v ]+/g, ' ')
    .replace(/\s+([,.!?;:])/g, '$1')
    .split('\n').map((line) => line.trim()).join('\n')
    .replace(/\n{3,}/g, '\n\n').trim();
}

function extractChapterTitle(source: string): string | null {
  const match = source.match(/<(h1|title)\b[^>]*>([\s\S]*?)<\/\1\s*>/i);
  if (!match?.[2]) return null;
  const title = htmlToPlainText(match[2]).slice(0, 500);
  return title || null;
}

function boundedNumber(raw: string | undefined, fallback: number, minimum: number, maximum: number): number {
  const parsed = Number(raw ?? fallback);
  return Number.isFinite(parsed) ? Math.min(maximum, Math.max(minimum, Math.floor(parsed))) : fallback;
}
