import { asList, cleanText, fetchJson, fetchText, parseXml } from './http.ts';
import type { Camera } from './types.ts';

/** A camera plus its upstream media URLs, which never leave the server. */
export interface CameraRecord extends Camera {
  imageUrl: string;
  videoUrl: string | null;
}

export interface CameraNetwork {
  id: string;
  name: string;
  homepage: string;
  refreshMs: number;
  /** Media is only ever fetched from these hosts. */
  hosts: string[];
  load: () => Promise<CameraRecord[]>;
}

type Draft = Omit<CameraRecord, 'network' | 'hasVideo' | 'videoUrl' | 'area'> & { videoUrl?: string | null; area?: string | null };

const MINUTE = 60_000;

function network(id: string, name: string, homepage: string, hosts: string[], load: () => Promise<Draft[]>, refreshMs = 30 * MINUTE): CameraNetwork {
  return {
    id, name, homepage, hosts, refreshMs,
    load: async () => {
      const unique = new Map<string, CameraRecord>();
      for (const d of await load()) {
        const onHost = [d.imageUrl, d.videoUrl].every((u) => !u || (URL.canParse(u) && new URL(u).protocol === 'https:' && hosts.includes(new URL(u).host)));
        if (!onHost || !d.name || !Number.isFinite(d.lat) || !Number.isFinite(d.lng) || (d.lat === 0 && d.lng === 0)) continue;
        const key = `${id}-${d.id}`;
        unique.set(key, { ...d, id: key, area: d.area || null, network: id, videoUrl: d.videoUrl ?? null, hasVideo: Boolean(d.videoUrl) });
      }
      return [...unique.values()];
    },
  };
}

/**
 * Only feeds that a public authority itself publishes for reuse belong here.
 * Never add private, leaked, or unsecured cameras.
 */
export const NETWORKS: CameraNetwork[] = [
  network('tfl', 'Transport for London', 'https://tfl.gov.uk/info-for/open-data-users/', ['s3-eu-west-1.amazonaws.com'], async () => {
    const list: any[] = await fetchJson('https://api.tfl.gov.uk/Place/Type/JamCam');
    return list.flatMap((c) => {
      const prop = (key: string) => c.additionalProperties?.find((p: any) => p.key === key)?.value;
      if (prop('available') !== 'true' || !prop('imageUrl')) return [];
      return [{ id: String(c.id).replace('JamCams_', ''), name: String(c.commonName), area: 'London', country: 'GB', lat: c.lat, lng: c.lon, imageUrl: prop('imageUrl'), videoUrl: prop('videoUrl') ?? null }];
    });
  }),
  network('fintraffic', 'Fintraffic', 'https://www.digitraffic.fi/en/', ['weathercam.digitraffic.fi'], async () => {
    const data = await fetchJson('https://tie.digitraffic.fi/api/weathercam/v1/stations');
    return data.features.flatMap((s: any) => {
      const preset = s.properties.presets?.find((p: any) => p.inCollection);
      if (!preset) return [];
      const [road, ...place] = String(s.properties.name).split('_');
      const [lng, lat] = s.geometry.coordinates;
      return [{ id: s.id, name: place.length ? `${place.join(' ')}, ${road}` : road!, country: 'FI', lat, lng, imageUrl: `https://weathercam.digitraffic.fi/${preset.id}.jpg` }];
    });
  }),
  network('hktd', 'Hong Kong Transport Department', 'https://data.gov.hk/en-data/dataset/hk-td-tis_2-traffic-snapshot-images', ['tdcctv.data.one.gov.hk'], async () => {
    const doc = parseXml(await fetchText('https://static.data.gov.hk/td/traffic-snapshot-images/code/Traffic_Camera_Locations_En.xml'));
    return asList<any>(doc['image-list']?.image).map((c) => ({
      id: cleanText(c.key), name: cleanText(c.description).replace(/\s*\[[^\]]*\]$/, ''), area: cleanText(c.district), country: 'HK',
      lat: Number(c.latitude), lng: Number(c.longitude), imageUrl: cleanText(c.url),
    }));
  }),
  network('nzta', 'NZ Transport Agency Waka Kotahi', 'https://www.journeys.nzta.govt.nz/traffic-cameras', ['trafficnz.info'], async () => {
    const doc = parseXml(await fetchText('https://trafficnz.info/service/traffic/rest/4/cameras/all'));
    return asList<any>(doc.response?.camera).flatMap((c) =>
      c.offline === 'true' || c.underMaintenance === 'true' ? [] : [{
        id: cleanText(c.id), name: cleanText(c.name), area: cleanText(c.region?.name), country: 'NZ',
        lat: Number(c.latitude), lng: Number(c.longitude), imageUrl: `https://trafficnz.info${cleanText(c.imageUrl)}`,
      }]);
  }),
  network('vegagerdin', 'Vegagerðin (Icelandic Roads)', 'https://umferdin.is/en', ['www.vegagerdin.is'], async () => {
    const list: any[] = await fetchJson('https://gagnaveita.vegagerdin.is/api/vefmyndavelar2014_1');
    return list.map((c) => ({
      id: String(c.Slod).split('/').pop()!.replace(/\.\w+$/, ''), name: String(c.Skyring || c.Myndavel), area: String(c.Myndavel), country: 'IS', lat: c.Breidd, lng: c.Lengd, imageUrl: String(c.Slod),
    }));
  }),
  // Image URLs here are timestamped, so the list itself has to stay fresh.
  network('lta', 'Singapore Land Transport Authority', 'https://data.gov.sg', ['images.data.gov.sg'], async () => {
    const data = await fetchJson('https://api.data.gov.sg/v1/transport/traffic-images');
    return asList<any>(data.items?.[0]?.cameras).map((c) => ({
      id: String(c.camera_id), name: `Camera ${c.camera_id}`, area: 'Singapore', country: 'SG', lat: c.location.latitude, lng: c.location.longitude, imageUrl: c.image,
    }));
  }, 2 * MINUTE),
];
