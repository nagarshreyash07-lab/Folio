import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { CopyObjectCommand, DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';

/** Private object-storage adapter. It deliberately never creates public URLs or ACLs. */
@Injectable()
export class PrivateObjectStorageService {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly readerBucket: string;

  constructor() {
    const endpoint = process.env.S3_ENDPOINT;
    const region = process.env.S3_REGION ?? 'us-east-1';
    const accessKeyId = process.env.S3_ACCESS_KEY_ID;
    const secretAccessKey = process.env.S3_SECRET_ACCESS_KEY;
    this.bucket = process.env.S3_BUCKET_ORIGINALS ?? '';
    this.readerBucket = process.env.S3_BUCKET_READER ?? '';

    if (!endpoint || !accessKeyId || !secretAccessKey || !this.bucket) {
      throw new Error('Private object storage is not fully configured. Set S3_ENDPOINT, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY and S3_BUCKET_ORIGINALS.');
    }

    this.client = new S3Client({
      endpoint,
      region,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === 'true',
      credentials: { accessKeyId, secretAccessKey },
    });
  }

  get bucketName(): string { return this.bucket; }

  async putQuarantinedObject(key: string, body: Buffer, sha256: string): Promise<void> {
    try {
      await this.client.send(new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentLength: body.byteLength,
        // Keep the original opaque to browsers and prevent inline rendering.
        ContentType: 'application/octet-stream',
        ContentDisposition: 'attachment; filename="protected-manuscript.bin"',
        CacheControl: 'no-store',
        Metadata: { sha256, state: 'quarantine' },
        ServerSideEncryption: process.env.S3_SERVER_SIDE_ENCRYPTION === 'true' ? 'AES256' : undefined,
      }));
    } catch {
      throw new InternalServerErrorException('Private manuscript storage is temporarily unavailable.');
    }
  }

  async promoteQuarantinedObject(sourceKey: string, cleanKey: string, sha256: string, deleteSource = true): Promise<void> {
    await this.client.send(new CopyObjectCommand({
      Bucket: this.bucket,
      Key: cleanKey,
      CopySource: `${this.bucket}/${sourceKey.split('/').map(encodeURIComponent).join('/')}`,
      MetadataDirective: 'REPLACE',
      ContentType: 'application/octet-stream',
      ContentDisposition: 'attachment; filename="protected-manuscript.bin"',
      CacheControl: 'no-store',
      Metadata: { sha256, state: 'clean' },
      ServerSideEncryption: process.env.S3_SERVER_SIDE_ENCRYPTION === 'true' ? 'AES256' : undefined,
    }));
    if (deleteSource) await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: sourceKey }));
  }

  async getProtectedObject(key: string): Promise<Buffer> {
    try {
      const response = await this.client.send(new GetObjectCommand({ Bucket: this.bucket, Key: key }));
      if (!response.Body) throw new Error('Object body was empty.');
      return Buffer.from(await response.Body.transformToByteArray());
    } catch {
      throw new InternalServerErrorException('The protected evidence file is unavailable.');
    }
  }

  async putReaderAsset(key: string, body: Buffer, contentType: string, sha256: string): Promise<void> {
    if (!this.readerBucket) throw new InternalServerErrorException('Private reader storage is not configured.');
    try {
      await this.client.send(new PutObjectCommand({
        Bucket: this.readerBucket,
        Key: key,
        Body: body,
        ContentLength: body.byteLength,
        // Store derived assets privately and opaque to storage-layer browsers.
        ContentType: 'application/octet-stream',
        ContentDisposition: 'attachment; filename="folio-reader-asset.bin"',
        CacheControl: 'no-store',
        Metadata: { sha256, contentType, state: 'derived-reader-asset' },
        ServerSideEncryption: process.env.S3_SERVER_SIDE_ENCRYPTION === 'true' ? 'AES256' : undefined,
      }));
    } catch {
      throw new InternalServerErrorException('Private reader asset storage is temporarily unavailable.');
    }
  }

  async getReaderAsset(key: string): Promise<Buffer> {
    if (!this.readerBucket) throw new InternalServerErrorException('Private reader storage is not configured.');
    try {
      const response = await this.client.send(new GetObjectCommand({ Bucket: this.readerBucket, Key: key }));
      if (!response.Body) throw new Error('Reader asset body was empty.');
      return Buffer.from(await response.Body.transformToByteArray());
    } catch {
      throw new InternalServerErrorException('The protected reading asset is unavailable.');
    }
  }

  async deleteReaderAsset(key: string): Promise<void> {
    if (!this.readerBucket) return;
    await this.client.send(new DeleteObjectCommand({ Bucket: this.readerBucket, Key: key }));
  }

  async deleteObject(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}
