import { XMLParser } from 'fast-xml-parser';

const HEADERS = { 'User-Agent': 'OpenScope/1.0 (open-source news and camera dashboard)', 'Digitraffic-User': 'OpenScope' };

export class HttpError extends Error {}

/** Fetches with a deadline and a hard cap on body size. */
export async function fetchBytes(
  url: string,
  { timeoutMs = 20_000, maxBytes = 12_000_000, redirect = 'follow' as RequestRedirect } = {},
): Promise<{ body: Buffer; type: string; location: string | null }> {
  const res = await fetch(url, { headers: HEADERS, redirect, signal: AbortSignal.timeout(timeoutMs) });
  const location = res.headers.get('location');
  if (redirect === 'manual' && res.status >= 300 && res.status < 400 && location) {
    await res.body?.cancel();
    return { body: Buffer.alloc(0), type: '', location };
  }
  if (!res.ok || !res.body) throw new HttpError(`HTTP ${res.status}`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of res.body) {
    size += chunk.byteLength;
    if (size > maxBytes) throw new HttpError('Response too large');
    chunks.push(chunk);
  }
  return { body: Buffer.concat(chunks), type: res.headers.get('content-type') ?? '', location: null };
}

export async function fetchText(url: string): Promise<string> {
  return (await fetchBytes(url)).body.toString('utf8').replace(/^\uFEFF/, '');
}

export async function fetchJson(url: string): Promise<any> {
  return JSON.parse(await fetchText(url));
}

// Entities are decoded by cleanText, so feeds cannot trigger entity expansion.
const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', processEntities: false, parseTagValue: false });
export const parseXml = (text: string): any => xml.parse(text);

export const asList = <T>(value: T | T[] | undefined | null): T[] =>
  value === undefined || value === null ? [] : Array.isArray(value) ? value : [value];

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—', hellip: '…' };

function decode(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (whole, ref: string) => {
    if (ref[0] !== '#') return NAMED[ref.toLowerCase()] ?? whole;
    const code = ref[1]?.toLowerCase() === 'x' ? parseInt(ref.slice(2), 16) : parseInt(ref.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

/** Turns a feed value (string, CDATA, or node with attributes) into plain text. */
export function cleanText(value: unknown): string {
  const raw = typeof value === 'object' && value !== null ? (value as Record<string, unknown>)['#text'] : value;
  if (raw === undefined || raw === null) return '';
  const stripped = decode(String(raw)).replace(/<[^>]*>/g, ' ');
  return decode(stripped).replace(/\s+/g, ' ').trim();
}

export function safeUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}
