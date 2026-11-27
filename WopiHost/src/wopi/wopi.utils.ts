import { createHash } from 'crypto';
import { BadRequestException } from '@nestjs/common';
import type { MinioObjectMetadata } from '../storage/minio.service';

export function toWopiIdentity(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

export function getWopiVersion(metadata: MinioObjectMetadata): string {
  return (metadata.versionId && metadata.versionId !== 'null' ? metadata.versionId : undefined)
    ?? metadata.metadata?.['wopi-revision']
    ?? metadata.etag
    ?? metadata.lastModified?.toISOString()
    ?? '0';
}

export function getLockTtlMs(seconds: number | undefined, defaultSeconds: number): number {
  const ttlSeconds = seconds ?? defaultSeconds;
  if (!Number.isInteger(ttlSeconds) || ttlSeconds < 60 || ttlSeconds > 3600) {
    throw new BadRequestException('X-WOPI-LockExpirationTimeout must be between 60 and 3600 seconds');
  }

  return ttlSeconds * 1000;
}

export function parseLockExpirationTimeout(value?: string): number | undefined {
  if (value === undefined) return undefined;
  if (!/^\d+$/.test(value)) {
    throw new BadRequestException('Invalid X-WOPI-LockExpirationTimeout');
  }

  const seconds = Number(value);
  if (!Number.isSafeInteger(seconds) || seconds < 60 || seconds > 3600) {
    throw new BadRequestException('X-WOPI-LockExpirationTimeout must be between 60 and 3600 seconds');
  }

  return seconds;
}
