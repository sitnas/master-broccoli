// backend/src/core/s3/s3.service.ts
// Presigned URL a scadenza breve (default 300s): il client carica DIRETTAMENTE
// su S3 (foto documento, firma SVG, documento GDPR) senza transitare dal backend.
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';

export type S3Namespace = 'document-photos' | 'signatures' | 'gdpr-documents';

@Injectable()
export class S3Service {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly ttl: number;

  constructor(config: ConfigService) {
    const endpoint = config.get<string>('S3_ENDPOINT'); // dev: MinIO locale
    this.client = new S3Client({
      region: config.getOrThrow('AWS_REGION'),
      credentials: {
        accessKeyId: config.getOrThrow('AWS_ACCESS_KEY_ID'),
        secretAccessKey: config.getOrThrow('AWS_SECRET_ACCESS_KEY'),
      },
      ...(endpoint ? { endpoint, forcePathStyle: true } : {}),
    });
    this.bucket = config.getOrThrow('AWS_S3_BUCKET');
    this.ttl = Number(config.get('S3_PRESIGN_TTL_SECONDS') ?? 300);
  }

  /** Genera chiave + URL di upload. La cifratura at-rest è SSE lato bucket. */
  async createUploadUrl(namespace: S3Namespace, contentType: string) {
    const key = `${namespace}/${randomUUID()}`;
    const url = await getSignedUrl(
      this.client,
      new PutObjectCommand({ Bucket: this.bucket, Key: key, ContentType: contentType }),
      { expiresIn: this.ttl },
    );
    return { key, url, expiresInSeconds: this.ttl };
  }

  /** URL di lettura temporaneo. La visualizzazione di foto/firme va AUDITATA a monte. */
  async createDownloadUrl(key: string): Promise<string> {
    return getSignedUrl(
      this.client,
      new GetObjectCommand({ Bucket: this.bucket, Key: key }),
      { expiresIn: this.ttl },
    );
  }

  /** Usata dal job di retention per purgare foto/firme scadute (TTL 2 anni). */
  async deleteObject(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }
}
