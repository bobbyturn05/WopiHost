import { createPublicKey, verify, type JsonWebKey } from 'crypto';
import { InternalServerErrorException } from '@nestjs/common';
import type { Request } from 'express';
import type { OfficeProofKey } from '../../discovery/discovery.service';

const DOTNET_UNIX_EPOCH_TICKS = 621355968000000000n;
const TICKS_PER_MILLISECOND = 10000n;
const MAX_CLOCK_SKEW_TICKS = 20n * 60n * 1000n * TICKS_PER_MILLISECOND;

export function createProofPayload(
  publicOrigin: string,
  request: Request,
  accessToken: string,
  timestamp: bigint,
): Buffer {
  // originalUrl preserves the path and query string signed by Office.
  const requestUrl = Buffer.from(`${publicOrigin}${request.originalUrl}`.toUpperCase(), 'utf8');
  const token = Buffer.from(accessToken, 'utf8');
  const timestampBytes = Buffer.alloc(8);
  timestampBytes.writeBigUInt64BE(timestamp);

  return Buffer.concat([
    withLength(token),
    token,
    withLength(requestUrl),
    requestUrl,
    withLength(timestampBytes),
    timestampBytes,
  ]);
}

export function verifyProofSignature(signature: string, payload: Buffer, key: OfficeProofKey): boolean {
  try {
    const jwk: JsonWebKey = {
      kty: 'RSA',
      n: Buffer.from(key.modulus, 'base64').toString('base64url'),
      e: Buffer.from(key.exponent, 'base64').toString('base64url'),
    };
    const publicKey = createPublicKey({ key: jwk, format: 'jwk' });
    return verify('sha256', payload, publicKey, Buffer.from(signature, 'base64'));
  } catch {
    return false;
  }
}

export function assertRequestToken(originalUrl: string, accessToken: string): void {
  const query = originalUrl.split('?', 2)[1] ?? '';
  const tokens = new URLSearchParams(query).getAll('access_token');
  if (tokens.length !== 1 || tokens[0] !== accessToken) {
    throw new InternalServerErrorException('WOPI URL access_token does not match the authenticated token');
  }
}

export function parseProofTimestamp(value: string, now: number): bigint {
  if (!/^\d+$/.test(value)) {
    throw new InternalServerErrorException('Invalid WOPI timestamp');
  }

  const timestamp = BigInt(value);
  const currentTicks = DOTNET_UNIX_EPOCH_TICKS + BigInt(now) * TICKS_PER_MILLISECOND;
  const difference = timestamp >= currentTicks ? timestamp - currentTicks : currentTicks - timestamp;
  if (difference > MAX_CLOCK_SKEW_TICKS || timestamp > 0x7fffffffffffffffn) {
    throw new InternalServerErrorException('WOPI timestamp is outside the allowed window');
  }

  return timestamp;
}

export function getProofHeader(request: Request, name: string): string | undefined {
  const value = request.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

function withLength(value: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(value.length);
  return length;
}
