import { InternalServerErrorException } from '@nestjs/common';
import type { XMLParser } from 'fast-xml-parser';
import type { DiscoveryState } from './discovery.types';

export function parseDiscovery(xml: string, zoneName: string, parser: XMLParser): DiscoveryState {
  const root = parser.parse(xml);
  const discovery = root?.['wopi-discovery'] ?? root;
  const selectedZone = toArray(discovery?.['net-zone']).find(
    (zone) => String(zone?.name ?? '').toLowerCase() === zoneName.toLowerCase(),
  );

  if (!selectedZone) {
    throw new InternalServerErrorException(
      `Office discovery document does not contain the configured network zone: ${zoneName}`,
    );
  }

  const actions = toArray(selectedZone?.app).flatMap((app) =>
    toArray(app?.action)
      .filter((action) =>
        typeof action?.ext === 'string' &&
        typeof action?.name === 'string' &&
        typeof action?.urlsrc === 'string',
      )
      .map((action) => ({
        name: String(action.name),
        extension: String(action.ext),
        url: String(action.urlsrc),
      })),
  );

  const proofKey = discovery?.['proof-key'];
  if (actions.length === 0 || !proofKey?.modulus || !proofKey?.exponent) {
    throw new InternalServerErrorException('Office discovery document is missing actions or proof keys');
  }

  return {
    actions,
    currentProofKey: {
      modulus: String(proofKey.modulus),
      exponent: String(proofKey.exponent),
    },
    oldProofKey: proofKey.oldmodulus && proofKey.oldexponent
      ? { modulus: String(proofKey.oldmodulus), exponent: String(proofKey.oldexponent) }
      : undefined,
  };
}

export function isDiscoveryReady(state: DiscoveryState): boolean {
  return state.actions.length > 0 && Boolean(state.currentProofKey);
}

export function getActionUrl(
  state: DiscoveryState,
  allowedOrigins: Set<string>,
  extension: string,
  mode: 'view' | 'edit',
): string {
  const normalizedExtension = extension.replace(/^\./, '').toLowerCase();
  const preferredNames = mode === 'view' ? ['embedview', 'view'] : ['edit'];
  const action = preferredNames
    .map((name) => state.actions.find((candidate) =>
      candidate.extension.toLowerCase() === normalizedExtension &&
      candidate.name.toLowerCase() === name,
    ))
    .find((candidate) => candidate !== undefined);

  if (!action) {
    throw new InternalServerErrorException(
      `Office discovery has no ${mode} action for .${normalizedExtension}`,
    );
  }

  let parsedAction: URL;
  try {
    parsedAction = new URL(action.url);
  } catch {
    throw new InternalServerErrorException('Office discovery returned an invalid action URL');
  }

  if (
    parsedAction.protocol !== 'https:' ||
    parsedAction.username ||
    parsedAction.password ||
    !allowedOrigins.has(parsedAction.origin)
  ) {
    throw new InternalServerErrorException('Office discovery returned an untrusted action URL');
  }

  return parsedAction.toString();
}

function toArray<T>(value: T | T[] | undefined): T[] {
  if (value === undefined || value === null) return [];

  return Array.isArray(value) ? value : [value];
}
