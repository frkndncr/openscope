import { createHash } from 'node:crypto';
import type { CameraRecord } from './cameras/networks.ts';
import { fetchBytes, HttpError } from './http.ts';

interface Media { body: Buffer; type: string; at: number }

const TTL_MS = 20_000;
const MAX_ENTRIES = 250;
const cache = new Map<string, Media>();
/** Picture hash to the cameras that sent it. */
const sightings = new Map<string, Set<string>>();
const pending = new Map<string, Promise<Media>>();

/** Follows up to three redirects, but never off the operator's own hosts. */
async function fetchFrom(url: string, hosts: string[], hops = 3): Promise<{ body: Buffer }> {
  const { host, protocol } = new URL(url);
  if (protocol !== 'https:' || !hosts.includes(host)) throw new HttpError('Redirected off site');
  const result = await fetchBytes(url, { timeoutMs: 15_000, maxBytes: 8_000_000, redirect: 'manual' });
  if (!result.location) return result;
  if (hops === 0) throw new HttpError('Too many redirects');
  return fetchFrom(new URL(result.location, url).href, hosts, hops - 1);
}

/**
 * Operators send a "stream not available" card in place of a picture. Two real
 * cameras never send identical bytes, so a repeated picture must be a card.
 */
export function isPlaceholder(cameraId: string, body: Buffer): boolean {
  const hash = createHash('sha1').update(body).digest('base64');
  const cameras = sightings.get(hash) ?? new Set();
  sightings.delete(hash);
  if (cameras.size < 5) cameras.add(cameraId);
  sightings.set(hash, cameras);
  if (sightings.size > 5000) sightings.delete(sightings.keys().next().value!);
  return cameras.size >= 2;
}

/** Reads the type from the bytes: some operators send a wrong Content-Type. */
export function sniff(body: Buffer): string | null {
  if (body.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (body.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'image/png';
  if (body.subarray(0, 4).toString('latin1') === 'GIF8') return 'image/gif';
  if (body.subarray(4, 8).toString('latin1') === 'ftyp') return 'video/mp4';
  return null;
}

/**
 * Fetches a frame or clip for a known camera. Callers pass a camera ID, never a
 * URL, so this cannot be used as an open proxy. Viewers share one upstream
 * request, and the camera operator never sees their IP addresses.
 */
export async function getMedia(camera: CameraRecord, hosts: string[], kind: 'image' | 'video'): Promise<Media | null> {
  const url = kind === 'image' ? camera.imageUrl : camera.videoUrl;
  if (!url) return null;

  const key = `${kind}:${camera.id}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit;

  const running = pending.get(key);
  if (running) return running;

  const job = fetchFrom(url, hosts)
    .then(({ body }) => {
      const mime = sniff(body);
      if (!mime?.startsWith(kind)) throw new Error('Unexpected media type');
      if (kind === 'image' && isPlaceholder(camera.id, body)) throw new Error('Camera is off air');
      const media = { body, type: mime, at: Date.now() };
      cache.delete(key);
      cache.set(key, media);
      while (cache.size > MAX_ENTRIES) cache.delete(cache.keys().next().value!);
      return media;
    })
    .finally(() => pending.delete(key));
  pending.set(key, job);
  return job;
}
