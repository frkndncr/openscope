import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { COUNTRIES } from './classify.ts';
import { getMedia } from './media.ts';
import { getCameras, getEvents, getStatus, getStories } from './store.ts';

const DIST = resolve(import.meta.dirname, '../dist');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
};

const SECURITY = {
  // WebGL shader materials set inline styles; everything else is same-origin only.
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data: blob:; media-src 'self'; style-src 'self' 'unsafe-inline'; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

const API: Record<string, () => unknown> = {
  '/api/news': getStories,
  '/api/cameras': getCameras,
  '/api/events': getEvents,
  '/api/status': getStatus,
  '/api/countries': () => COUNTRIES,
};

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

async function handle(req: IncomingMessage, res: ServerResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(req, res, 405, { error: 'Method not allowed' });
  let path: string;
  try {
    path = decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname);
  } catch {
    return sendJson(req, res, 400, { error: 'Bad request' });
  }

  if (path === '/healthz') return send(req, res, 200, 'text/plain', 'ok');
  if (Object.hasOwn(API, path)) return sendJson(req, res, 200, API[path]!());

  const media = /^\/api\/cameras\/([\w.-]{1,80})\/(image|video)$/.exec(path);
  if (media) {
    try {
      const found = await getMedia(media[1]!, media[2] as 'image' | 'video');
      if (!found) return sendJson(req, res, 404, { error: 'Unknown camera' });
      res.setHeader('X-Fetched-At', new Date(found.at).toISOString());
      return send(req, res, 200, found.type, found.body, 'public, max-age=15');
    } catch {
      return sendJson(req, res, 502, { error: 'The camera operator did not return a picture' });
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
