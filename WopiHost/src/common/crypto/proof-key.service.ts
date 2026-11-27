import { Injectable, InternalServerErrorException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';

import { DiscoveryService } from '../../discovery/discovery.service';
import { Clock } from '../time/clock';
import {
  assertRequestToken,
  createProofPayload,
  getProofHeader,
  parseProofTimestamp,
  verifyProofSignature,
} from './proof-key.utils';

@Injectable()
export class ProofKeyService {
  private readonly publicOrigin: string;
  private discoveryRefresh?: Promise<void>;

  constructor(
    private readonly discovery: DiscoveryService,
    config: ConfigService,
    private readonly clock: Clock,
  ) {
    this.publicOrigin = config.getOrThrow<string>('app.publicWopiOrigin').replace(/\/+$/, '');
  }

  verifyRequest(request: Request, accessToken: string): void {
    const proof = getProofHeader(request, 'x-wopi-proof');
    const proofOld = getProofHeader(request, 'x-wopi-proofold');
    const timestampHeader = getProofHeader(request, 'x-wopi-timestamp');

    if (!proof || !timestampHeader) {
      throw new InternalServerErrorException('Missing WOPI proof headers');
    }

    const timestamp = parseProofTimestamp(timestampHeader, this.clock.now().getTime());
    assertRequestToken(request.originalUrl, accessToken);
    // Use the public origin because TLS may terminate before Express.
    const payload = createProofPayload(this.publicOrigin, request, accessToken, timestamp);
    const keys = this.discovery.getProofKeys();

    const proofWithCurrentKey = !!keys.current && verifyProofSignature(proof, payload, keys.current);
    const oldProofWithCurrentKey = !!keys.current && !!proofOld && verifyProofSignature(proofOld, payload, keys.current);
    const proofWithOldKey = !!keys.old && verifyProofSignature(proof, payload, keys.old);

    if (!proofWithCurrentKey && !oldProofWithCurrentKey && !proofWithOldKey) {
      throw new InternalServerErrorException('WOPI proof validation failed');
    }

    // Microsoft recommends refreshing discovery when a request verifies with the old key.
    if (proofWithOldKey || oldProofWithCurrentKey) {
      void this.refreshDiscovery();
    }
  }

  private refreshDiscovery(): Promise<void> {
    if (!this.discoveryRefresh) {
      this.discoveryRefresh = this.discovery.refresh().finally(() => {
        this.discoveryRefresh = undefined;
      });
    }

    return this.discoveryRefresh.catch(() => undefined);
  }
}
