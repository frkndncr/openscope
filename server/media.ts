import { fetchBytes } from './http.ts';
import { getCamera } from './store.ts';

interface Media { body: Buffer; type: string; at: number }

const TTL_MS = 20_000;
const MAX_ENTRIES = 150;
const cache = new Map<string, Media>();
const pending = new Map<string, Promise<Media>>();

/** Reads the type from the bytes: some operators send a wrong Content-Type. */
export function sniff(body: Buffer): string | null {
  if (body.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (body.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'image/png';
  if (body.subarray(4, 8).toString('latin1') === 'ftyp') return 'video/mp4';
  return null;
}

/**
 * Fetches a frame or clip for a known camera. Callers pass a camera ID, never a
 * URL, so this cannot be used as an open proxy. Viewers share one upstream
 * request, and the camera operator never sees their IP addresses.
 */
export async function getMedia(id: string, kind: 'image' | 'video'): Promise<Media | null> {
  const camera = getCamera(id);
  const url = kind === 'image' ? camera?.imageUrl : camera?.videoUrl;
  if (!url) return null;

  const key = `${kind}:${id}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit;

  const running = pending.get(key);
  if (running) return running;

  const job = fetchBytes(url, { timeoutMs: 15_000, maxBytes: 8_000_000, redirect: 'error' })
    .then(({ body }) => {
      const mime = sniff(body);
      if (!mime?.startsWith(kind)) throw new Error('Unexpected media type');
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
