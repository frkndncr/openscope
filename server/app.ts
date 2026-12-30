import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { STREAM_HOSTS } from './cameras/networks.ts';
import { COUNTRIES } from './classify.ts';
import { getMedia } from './media.ts';
import { flights } from './flights.ts';
import { exposure, hostLookup, shodanReady, ShodanInput } from './shodan.ts';
import type { NewsQuery } from './news.ts';
import { advisories, getCamera, getCameraJson, getEvents, getHosts, getStatus, imagery, news } from './store.ts';
import type { Box } from './types.ts';
import { CATEGORIES, OUTLET_KINDS } from './types.ts';

const DIST = resolve(import.meta.dirname, '../dist');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

/** Map tiles, satellite pictures, and live video that the browser fetches itself. */
const MAP_HOSTS = [
  'server.arcgisonline.com', 'gibs.earthdata.nasa.gov', 'view.eumetsat.int', 'tiles.openfreemap.org', 'api.rainviewer.com', 'tilecache.rainviewer.com',
  's3.amazonaws.com', 'earth-search.aws.element84.com', 'sentinel-cogs.s3.us-west-2.amazonaws.com',
];
const CONNECT = [...MAP_HOSTS, ...STREAM_HOSTS].map((h) => `https://${h}`).join(' ');

const SECURITY = {
  'Content-Security-Policy':
    `default-src 'self'; connect-src 'self' blob: ${CONNECT}; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const oneOf = <T extends string>(value: string | null, options: readonly T[]): T | undefined => options.find((o) => o === value);
const clamp = (value: string | null, fallback: number, min: number, max: number) => {
  const n = value === null ? fallback : Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.floor(n))) : fallback;
};

function readQuery(p: URLSearchParams): NewsQuery {
  const country = p.get('country');
  const lang = p.get('lang');
  return {
    country: country && /^[A-Z]{2}$/.test(country) ? country : undefined,
    lang: lang && /^[a-z]{2,3}$/.test(lang) ? lang : undefined,
    category: oneOf(p.get('category'), CATEGORIES),
    kind: oneOf(p.get('kind'), OUTLET_KINDS),
    q: p.get('q')?.slice(0, 100),
    hours: clamp(p.get('hours'), 24, 1, 168),
    sort: oneOf(p.get('sort'), ['newest', 'reported'] as const) ?? 'newest',
    limit: clamp(p.get('limit'), 40, 1, 200),
    offset: clamp(p.get('offset'), 0, 0, 100_000),
  };
}

const API: Record<string, (p: URLSearchParams) => string> = {
  '/api/news': (p) => JSON.stringify(news.search(readQuery(p))),
  '/api/news/points': (p) => JSON.stringify(news.points(readQuery(p))),
  '/api/news/countries': (p) => JSON.stringify(news.byCountry(readQuery(p).hours)),
  '/api/cameras': () => getCameraJson(),
  '/api/events': () => JSON.stringify(getEvents()),
  '/api/status': () => JSON.stringify(getStatus()),
  '/api/countries': () => JSON.stringify(COUNTRIES),
  '/api/advisories': () => JSON.stringify(advisories),
  '/api/config': () => JSON.stringify({ shodan: shodanReady() }),
  '/api/imagery': () => JSON.stringify(imagery),
};

/** Many viewers ask for the same thing, so answers are reused for a few seconds. */
const answers = new Map<string, { at: number; body: string }>();
function answer(path: string, params: URLSearchParams): string {
  params.sort();
  const key = `${path}?${params}`;
  const hit = answers.get(key);
  if (hit && Date.now() - hit.at < 10_000) return hit.body;
  const body = API[path]!(params);
  answers.delete(key);
  answers.set(key, { at: Date.now(), body });
  if (answers.size > 200) answers.delete(answers.keys().next().value!);
  return body;
}

function send(req: IncomingMessage, res: ServerResponse, status: number, type: string, body: Buffer | string, cache = 'no-store') {
  let out = Buffer.from(body as string);
  const headers: Record<string, string | number> = { ...SECURITY, 'Content-Type': type, 'Cache-Control': cache, Vary: 'Accept-Encoding' };
  if (out.length > 1024 && /json|text|svg/.test(type) && /\bgzip\b/.test(String(req.headers['accept-encoding']))) {
    out = gzipSync(out);
    headers['Content-Encoding'] = 'gzip';
  }
  headers['Content-Length'] = out.length;
  res.writeHead(status, headers).end(req.method === 'HEAD' ? undefined : out);
}

const sendJson = (req: IncomingMessage, res: ServerResponse, status: number, data: unknown) =>
  send(req, res, status, TYPES['.json']!, JSON.stringify(data));

function readBox(p: URLSearchParams): Box | null {
  const read = (k: string) => (p.has(k) && Number.isFinite(Number(p.get(k))) ? Number(p.get(k)) : null);
  const west = read('west');
  const south = read('south');
  const east = read('east');
  const north = read('north');
  if (west === null || south === null || east === null || north === null) return null;
  if (north <= south || east <= west || south < -90 || north > 90 || west < -180 || east > 180) return null;
  return { west, south, east, north };
}

async function handle(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(req, res, 405, { error: 'Method not allowed' });
  let path: string;
  let params: URLSearchParams;
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    path = decodeURIComponent(url.pathname);
    params = url.searchParams;
  } catch {
    return sendJson(req, res, 400, { error: 'Bad request' });
  }

  if (path === '/healthz') return send(req, res, 200, 'text/plain', 'ok');
  if (Object.hasOwn(API, path)) return send(req, res, 200, TYPES['.json']!, answer(path, params));

  const media = /^\/api\/cameras\/([\w.-]{1,80})\/(image|video)$/.exec(path);
  if (media) {
    try {
      const camera = getCamera(media[1]!);
      const found = camera && (await getMedia(camera, getHosts(camera.network), media[2] as 'image' | 'video'));
      if (!found) return sendJson(req, res, 404, { error: 'Unknown camera' });
      res.setHeader('X-Fetched-At', new Date(found.at).toISOString());
      return send(req, res, 200, found.type, found.body, 'public, max-age=15');
    } catch {
      return sendJson(req, res, 502, { error: 'The camera operator did not return a picture' });
    }
  }
  if (path === '/api/flights') {
    const box = readBox(params);
    if (!box) return sendJson(req, res, 400, { error: 'Pass west, south, east, and north.' });
    try {
      return sendJson(req, res, 200, await flights(box));
    } catch {
      return sendJson(req, res, 502, { error: 'Flight data is unavailable right now.' });
    }
  }
  if (path === '/api/shodan/host' || path === '/api/shodan/exposure') {
    if (!shodanReady()) return sendJson(req, res, 503, { error: 'Host intelligence is switched off on this server.' });
    try {
      if (path === '/api/shodan/host') {
        const host = await hostLookup(params.get('q') ?? '');
        return sendJson(req, res, host ? 200 : 404, host ?? { error: 'Shodan has no record of that host.' });
      }
      return sendJson(req, res, 200, await exposure(params.get('country') ?? ''));
    } catch (error) {
      const bad = error instanceof ShodanInput;
      return sendJson(req, res, bad ? 400 : 502, { error: error instanceof Error ? error.message : 'Lookup failed.' });
    }
  }
  if (path.startsWith('/api/')) return sendJson(req, res, 404, { error: 'Not found' });

  const file = resolve(DIST, `.${path === '/' ? '/index.html' : path}`);
  if (!file.startsWith(DIST + sep)) return sendJson(req, res, 404, { error: 'Not found' });
  try {
    const cache = path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache';
    return send(req, res, 200, TYPES[extname(file)] ?? 'application/octet-stream', await readFile(file), cache);
  } catch {
    return sendJson(req, res, 404, { error: 'Not found' });
  }
}

export const app = createServer((req, res) => {
  handle(req, res).catch((error) => {
    console.error(error);
    if (!res.headersSent) sendJson(req, res, 500, { error: 'Internal error' });
    else res.destroy();
  });
});
