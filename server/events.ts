import { asList, cleanText, fetchJson, fetchText, parseXml, safeUrl } from './http.ts';
import type { WorldEvent } from './types.ts';

export interface EventSource {
  id: string;
  name: string;
  homepage: string;
  load: () => Promise<WorldEvent[]>;
}

const GDACS_KINDS: Record<string, string> = { EQ: 'earthquake', TC: 'storm', FL: 'flood', VO: 'volcano', DR: 'drought', WF: 'wildfire' };
const EONET_KINDS: Record<string, string> = { wildfires: 'wildfire', severeStorms: 'storm', volcanoes: 'volcano', floods: 'flood', drought: 'drought' };

const valid = (e: WorldEvent) => Number.isFinite(e.lat) && Number.isFinite(e.lng) && safeUrl(e.url) !== null && !Number.isNaN(Date.parse(e.at));

export const EVENT_SOURCES: EventSource[] = [
  {
    id: 'usgs', name: 'USGS', homepage: 'https://earthquake.usgs.gov',
    load: async () => {
      const data = await fetchJson('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson');
      return data.features.map((q: any): WorldEvent => ({
        id: `usgs-${q.id}`, title: String(q.properties.title), kind: 'earthquake', lat: q.geometry.coordinates[1], lng: q.geometry.coordinates[0],
        at: new Date(q.properties.time).toISOString(), url: q.properties.url, source: 'USGS',
      })).filter(valid);
    },
  },
  {
    id: 'gdacs', name: 'GDACS', homepage: 'https://www.gdacs.org',
    load: async () => {
      const doc = parseXml(await fetchText('https://www.gdacs.org/xml/rss.xml'));
      return asList<any>(doc.rss?.channel?.item)
        // Green alerts have little humanitarian impact and would bury the rest.
        .filter((i) => cleanText(i['gdacs:alertlevel']) !== 'Green')
        .map((i): WorldEvent => ({
          id: `gdacs-${cleanText(i.guid)}`, title: cleanText(i.title), kind: GDACS_KINDS[cleanText(i['gdacs:eventtype'])] ?? 'other',
          lat: Number(i['geo:Point']?.['geo:lat'] ?? NaN), lng: Number(i['geo:Point']?.['geo:long'] ?? NaN),
          at: new Date(Date.parse(cleanText(i.pubDate)) || 0).toISOString(), url: cleanText(i.link), source: 'GDACS',
        })).filter(valid);
    },
  },
  {
    id: 'eonet', name: 'NASA EONET', homepage: 'https://eonet.gsfc.nasa.gov',
    load: async () => {
      const data = await fetchJson('https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=14&limit=150');
      return data.events.flatMap((e: any): WorldEvent[] => {
        const last = e.geometry?.at(-1);
        if (last?.type !== 'Point') return [];
        return [{
          id: `eonet-${e.id}`, title: String(e.title), kind: EONET_KINDS[e.categories?.[0]?.id] ?? 'other', lat: last.coordinates[1], lng: last.coordinates[0],
          at: last.date, url: e.sources?.[0]?.url ?? e.link, source: 'NASA EONET',
        }];
      }).filter(valid);
    },
  },
];
