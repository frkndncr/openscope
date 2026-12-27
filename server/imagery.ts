import { fetchText } from './http.ts';
import type { Imagery } from './types.ts';

/**
 * Finds when the newest weather satellite pictures were taken. The map must ask
 * for these exact times: without one, EUMETSAT's cache can answer with a picture
 * that is days old, and nothing in the reply says so.
 */
const capabilities = (layer: string) => `https://view.eumetsat.int/geoserver/${layer.replace(':', '/')}/ows?service=WMS&version=1.3.0&request=GetCapabilities&_=${Math.floor(Date.now() / 60_000)}`;

export function readDefaultTime(xml: string): string | null {
  const tag = /<Dimension\b[^>]*\bname="time"[^>]*>/.exec(xml)?.[0];
  return checked(/\bdefault="([^"]+)"/.exec(tag ?? '')?.[1]);
}

/** A time from the last twelve hours, or null. Anything older is not worth calling live. */
export function checked(value: string | null | undefined, now = Date.now()): string | null {
  const at = Date.parse(value ?? '');
  return Number.isNaN(at) || now - at > 12 * 3600_000 || at - now > 3600_000 ? null : new Date(at).toISOString().replace('.000Z', 'Z');
}

const eumetsat = async (layer: string) => readDefaultTime(await fetchText(capabilities(layer)));

async function goes(side: 'East' | 'West'): Promise<string | null> {
  const res = await fetch(`https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-${side}_ABI_GeoColor/default/default/GoogleMapsCompatible_Level7/1/0/0.png`, { method: 'HEAD', signal: AbortSignal.timeout(20_000) });
  return checked(res.headers.get('layer-time-actual'));
}

export async function loadImagery(): Promise<Imagery> {
  const found = await Promise.allSettled([eumetsat('mtg_fd:rgb_geocolour'), eumetsat('mumi:worldcloudmap_ir108'), goes('East'), goes('West')]);
  const [meteosat, clouds, goesEast, goesWest] = found.map((r) => (r.status === 'fulfilled' ? r.value : null)) as [string | null, string | null, string | null, string | null];
  if (!meteosat && !clouds && !goesEast && !goesWest) throw new Error('No satellite reported a recent picture');
  return { meteosat, clouds, goesEast, goesWest };
}
