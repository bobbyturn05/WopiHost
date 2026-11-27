import { extname } from 'path';

export function getFileExtension(filename: string): string {
  return extname(filename).replace(/^\./, '');
}

export function getForwardedWdParameters(query: Record<string, unknown>): Array<readonly [string, string]> {
  return Object.entries(query)
    .filter(([name, value]) => /^wd[A-Za-z0-9_]*$/i.test(name) && (typeof value === 'string' || Array.isArray(value)))
    .flatMap(([name, value]) => (Array.isArray(value) ? value : [value])
      .filter((item): item is string => typeof item === 'string')
      .map((item) => [name, item] as const));
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/'/g, '&#39;');
}
