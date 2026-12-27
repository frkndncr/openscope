/** Loads every camera network and fetches sample pictures from each. Usage: npm run check:cameras [id…] */
import { NETWORKS, type CameraRecord } from '../server/cameras/networks.ts';
import { fetchBytes } from '../server/http.ts';
import { sniff } from '../server/media.ts';

const only = process.argv.slice(2);
const sample = (list: CameraRecord[], n: number) => Array.from({ length: Math.min(n, list.length) }, (_, i) => list[Math.floor(((i + 0.5) * list.length) / n)]!);

async function works(c: CameraRecord): Promise<boolean> {
  try {
    const { body } = await fetchBytes(c.imageUrl || c.streamUrl!, { timeoutMs: 12_000 });
    return c.imageUrl ? sniff(body) !== null : body.toString('utf8', 0, 7) === '#EXTM3U';
  } catch { return false; }
}

let total = 0;
await Promise.all(NETWORKS.filter((n) => only.length === 0 || only.includes(n.id)).map(async (n) => {
  const started = Date.now();
  try {
    const cameras = await n.load();
    total += cameras.length;
    const ok = (await Promise.all(sample(cameras, 6).map(works))).filter(Boolean).length;
    console.log(`${ok >= 3 ? 'ok  ' : 'FAIL'} ${n.id.padEnd(11)} ${String(cameras.length).padStart(5)} cameras, ${ok}/6 pictures, ${cameras.filter((c) => c.streamUrl).length} live, ${((Date.now() - started) / 1000).toFixed(0)}s`);
  } catch (error) {
    console.log(`FAIL ${n.id.padEnd(11)} ${error instanceof Error ? error.message : error}`);
  }
}));
console.log(`${total} cameras`);
