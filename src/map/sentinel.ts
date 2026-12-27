import { project, unproject, utm } from '../../shared/geo.ts';

/** The newest usable Sentinel-2 pass over a point, cut to a window and ready to lay on the map. */
export interface SentinelScene {
  url: string;
  corners: [[number, number], [number, number], [number, number], [number, number]];
  takenAt: string;
  cloud: number;
}

const SEARCH = 'https://earth-search.aws.element84.com/v1/collections/sentinel-2-l2a/items';
const PIXELS = 1400;

/**
 * Turns raw reflectance into a picture. Haze is taken off each band, then one
 * shared brightness is applied, so colours stay true. Zero means no data.
 */
export function expose(bands: ArrayLike<number>[]): Uint8ClampedArray<ArrayBuffer> {
  const ranges = bands.map((band) => {
    const sample: number[] = [];
    for (let i = 0; i < band.length; i += 23) if (band[i]! > 0) sample.push(band[i]!);
    sample.sort((a, b) => a - b);
    const at = (share: number) => sample[Math.floor(sample.length * share)] ?? 1;
    const low = at(0.005);
    // Clouds are far brighter than land; let them burn out instead of darkening the ground.
    return [low, Math.min(at(0.985), Math.max(low + 2200, at(0.7) * 1.6))] as const;
  });
  const span = Math.max(1, ...ranges.map(([low, high]) => high - low));
  const out = new Uint8ClampedArray(bands[0]!.length * 4);
  for (let i = 0, j = 0; i < bands[0]!.length; i++, j += 4) {
    let seen = false;
    for (let c = 0; c < 3; c++) {
      const value = bands[c]![i]!;
      if (value > 0) seen = true;
      out[j + c] = 255 * Math.max(0, (value - ranges[c]![0]) / span) ** 0.75;
    }
    out[j + 3] = seen ? 255 : 0;
  }
  return out;
}

export async function newestScene(lng: number, lat: number, widthMetres: number, signal: AbortSignal): Promise<SentinelScene | null> {
  const box = [lng - 0.005, lat - 0.005, lng + 0.005, lat + 0.005].join();
  const res = await fetch(`${SEARCH}?limit=60&bbox=${box}`, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const { features } = (await res.json()) as { features: any[] };
  const [scene] = features
    .filter((f) => f.assets.red && f.assets.green && f.assets.blue && f.properties['eo:cloud_cover'] <= 25 && (f.properties['s2:nodata_pixel_percentage'] ?? 0) < 60)
    .sort((a, b) => b.properties.datetime.localeCompare(a.properties.datetime));
  if (!scene) return null;

  const { fromUrl } = await import('geotiff');
  // The ready-made colour file is overexposed on deserts and snow, so read the raw bands.
  const bands = await Promise.all(['red', 'green', 'blue'].map((band) => fromUrl(scene.assets[band].href, {}, signal)));
  const zone = utm(scene.properties['proj:epsg'] ?? Number(String(scene.properties['proj:code']).replace(/\D/g, '')));
  const full = await bands[0]!.getImage();
  const [west, south, east, north] = full.getBoundingBox() as [number, number, number, number];

  // Keep the window inside the scene, so the picture never has blank margins.
  const size = Math.min(Math.max(widthMetres, 8_000), east - west);
  const [x, y] = project(lng, lat, zone);
  const left = Math.min(Math.max(x - size / 2, west), east - size);
  const bottom = Math.min(Math.max(y - size / 2, south), north - size);
  const bbox = [left, bottom, left + size, bottom + size];
  const width = Math.min(PIXELS, Math.round(size / 10));
  const raw = await Promise.all(bands.map(async (tiff) => (await tiff.readRasters({ bbox, width, height: width, interleave: true, signal })) as unknown as Uint16Array));
  const rgb = expose(raw);

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = width;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(width, width);
  image.data.set(rgb);
  ctx.putImageData(image, 0, 0);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) throw new Error('Could not draw the picture');
  const top = bottom + size;
  return {
    url: URL.createObjectURL(blob),
    corners: [unproject(left, top, zone), unproject(left + size, top, zone), unproject(left + size, bottom, zone), unproject(left, bottom, zone)],
    takenAt: scene.properties.datetime,
    cloud: Math.round(scene.properties['eo:cloud_cover']),
  };
}
