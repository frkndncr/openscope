import { cleanText, fetchJson } from '../http.ts';
import type { Draft } from './networks.ts';

/**
 * Many North American road agencies run the same 511 site software. Each has a
 * public camera list page, and this reads the table behind it.
 */
export interface Site511 { id: string; name: string; host: string; country: 'US' | 'CA'; area: string }

/**
 * FL511 is left out on purpose: its terms allow personal use only.
 */
export const SITES_511: Site511[] = [
  { id: 'ga', name: 'Georgia 511', host: '511ga.org', country: 'US', area: 'Georgia' },
  { id: 'pa', name: '511PA', host: '511pa.com', country: 'US', area: 'Pennsylvania' },
  { id: 'on', name: 'Ontario 511', host: '511on.ca', country: 'CA', area: 'Ontario' },
  { id: 'nv', name: 'Nevada 511', host: 'www.nvroads.com', country: 'US', area: 'Nevada' },
  { id: 'az', name: 'AZ511', host: 'www.az511.com', country: 'US', area: 'Arizona' },
  { id: 'idaho', name: 'Idaho 511', host: '511.idaho.gov', country: 'US', area: 'Idaho' },
  { id: 'ab', name: '511 Alberta', host: '511.alberta.ca', country: 'CA', area: 'Alberta' },
  { id: 'ne', name: 'New England 511', host: 'newengland511.org', country: 'US', area: 'New England' },
  { id: 'ct', name: 'CTroads', host: 'ctroads.org', country: 'US', area: 'Connecticut' },
  { id: 'la', name: '511 Louisiana', host: '511la.org', country: 'US', area: 'Louisiana' },
  { id: 'ak', name: '511 Alaska', host: '511.alaska.gov', country: 'US', area: 'Alaska' },
  { id: 'ns', name: '511 Nova Scotia', host: '511.novascotia.ca', country: 'CA', area: 'Nova Scotia' },
  { id: 'sk', name: 'Saskatchewan Highway Hotline', host: 'hotline.gov.sk.ca', country: 'CA', area: 'Saskatchewan' },
];

const PAGE = 100;

function pageUrl(host: string, start: number): string {
  const query = { columns: [{ data: null, name: '' }, { name: 'sortOrder', s: true }], order: [{ column: 1, dir: 'asc' }], start, length: PAGE, search: { value: '' } };
  return `https://${host}/List/GetData/Cameras?${new URLSearchParams({ query: JSON.stringify(query), lang: 'en-US' })}`;
}

export function parse511(rows: any[], site: Site511): Draft[] {
  return rows.flatMap((row) => {
    const point = /POINT \((-?[\d.]+) (-?[\d.]+)\)/.exec(row.latLng?.geography?.wellKnownText ?? '');
    const image = row.images?.find((i: any) => i.imageUrl && !i.disabled && !i.blocked);
    if (!point || !image) return [];
    // Streams that ask for authorisation are left alone; their still picture is public.
    const open = image.videoUrl && !image.isVideoAuthRequired && !image.videoDisabled && /^https:.*\.m3u8$/.test(image.videoUrl);
    return [{
      id: String(row.id), name: [row.location, row.roadway].map((n) => cleanText(n)).find((n) => n && n !== 'N/A') ?? site.name, area: site.area, country: site.country,
      lat: Number(point[2]), lng: Number(point[1]), imageUrl: new URL(image.imageUrl, `https://${site.host}`).href,
      streamUrl: open ? image.videoUrl : null,
    }];
  });
}

export async function load511(site: Site511): Promise<Draft[]> {
  const first = await fetchJson(pageUrl(site.host, 0));
  const rows: any[] = [...first.data];
  for (let start = PAGE; start < first.recordsFiltered; start += PAGE) rows.push(...(await fetchJson(pageUrl(site.host, start))).data);
  return parse511(rows, site);
}
