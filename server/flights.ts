import { asList } from './http.ts';
import type { Aircraft, Box } from './types.ts';

/**
 * Live aircraft inside the map view, from the OpenSky Network, with community
 * ADS-B (adsb.lol) as a fallback. Both are free and need no key. Answers are
 * cached briefly and shared, so many viewers make few upstream calls.
 */
const cache = new Map<string, { at: number; value: Aircraft[] }>();
const FT_TO_M = 0.3048;
const KT_TO_MS = 0.514444;

export function parseOpenSky(d: any): Aircraft[] {
  return asList<any[]>(d?.states)
    .map((s): Aircraft | null => {
      const lng = s[5];
      const lat = s[6];
      if (typeof lat !== 'number' || typeof lng !== 'number') return null;
      return {
        id: String(s[0]),
        callsign: typeof s[1] === 'string' && s[1].trim() ? s[1].trim() : null,
        lat, lng,
        heading: typeof s[10] === 'number' ? s[10] : 0,
        altitude: typeof s[13] === 'number' ? s[13] : typeof s[7] === 'number' ? s[7] : null,
        velocity: typeof s[9] === 'number' ? s[9] : null,
        country: typeof s[2] === 'string' ? s[2] : null,
        onGround: Boolean(s[8]),
        source: 'OpenSky Network',
      };
    })
    .filter((a): a is Aircraft => a !== null);
}

export function parseAdsb(d: any): Aircraft[] {
  return asList<any>(d?.ac)
    .map((a): Aircraft | null => {
      if (typeof a.lat !== 'number' || typeof a.lon !== 'number') return null;
      return {
        id: String(a.hex ?? ''),
        callsign: typeof a.flight === 'string' && a.flight.trim() ? a.flight.trim() : a.r ? String(a.r) : null,
        lat: a.lat, lng: a.lon,
        heading: typeof a.track === 'number' ? a.track : typeof a.true_heading === 'number' ? a.true_heading : 0,
        altitude: typeof a.alt_baro === 'number' ? a.alt_baro * FT_TO_M : null,
        velocity: typeof a.gs === 'number' ? a.gs * KT_TO_MS : null,
        country: null,
        onGround: a.alt_baro === 'ground',
        source: 'adsb.lol',
      };
    })
    .filter((a): a is Aircraft => a !== null);
}

export async function flights(box: Box): Promise<Aircraft[]> {
  const key = [box.west, box.south, box.east, box.north].map((n) => n.toFixed(1)).join(',');
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 8_000) return hit.value;

  let list: Aircraft[] = [];
  try {
    const res = await fetch(`https://opensky-network.org/api/states/all?lamin=${box.south}&lomin=${box.west}&lamax=${box.north}&lomax=${box.east}`, { signal: AbortSignal.timeout(12_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    list = parseOpenSky(await res.json());
  } catch {
    const lat = (box.south + box.north) / 2;
    const lon = (box.west + box.east) / 2;
    const radius = Math.min(250, Math.max(10, Math.round(((box.north - box.south) / 2) * 60)));
    const res = await fetch(`https://api.adsb.lol/v2/point/${lat.toFixed(3)}/${lon.toFixed(3)}/${radius}`, { signal: AbortSignal.timeout(12_000) });
    if (res.ok) list = parseAdsb(await res.json());
  }
  list = list.slice(0, 1500);
  cache.set(key, { at: Date.now(), value: list });
  if (cache.size > 80) cache.delete(cache.keys().next().value!);
  return list;
}
