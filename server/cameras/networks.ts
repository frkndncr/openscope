import { asList, cleanText, fetchJson, fetchText, parseXml } from '../http.ts';
import type { Camera } from '../types.ts';
import { LKS94, unmercator, unproject } from '../../shared/geo.ts';
import japanRivers from '../data/japan-river-cameras.json' with { type: 'json' };
import oregon from '../data/oregon-cameras.json' with { type: 'json' };
import { SITES_511, load511 } from './platform511.ts';

/** A camera plus its upstream picture and clip URLs, which never leave the server. */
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

export type Draft = Omit<CameraRecord, 'network' | 'hasVideo' | 'hasImage' | 'videoUrl' | 'streamUrl' | 'area'> & { videoUrl?: string | null; streamUrl?: string | null; area?: string | null };

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** Hosts that serve live video straight to the browser. Mirrored in the Content Security Policy. */
export const STREAM_HOSTS = ['*.its.nv.gov', '*.dotd.la.gov', 'video.deldot.gov', 'kamera.vegvesen.no'];
const streamAllowed = (url: string) => URL.canParse(url) && STREAM_HOSTS.some((h) => (h.startsWith('*') ? new URL(url).hostname.toLowerCase().endsWith(h.slice(1)) : new URL(url).hostname === h));

function network(id: string, name: string, homepage: string, hosts: string[], load: () => Promise<Draft[]>, refreshMs = 6 * HOUR): CameraNetwork {
  return {
    id, name, homepage, hosts, refreshMs,
    load: async () => {
      const unique = new Map<string, CameraRecord>();
      for (const d of await load()) {
        const onHost = [d.imageUrl, d.videoUrl].every((u) => !u || (URL.canParse(u) && new URL(u).protocol === 'https:' && hosts.includes(new URL(u).host)));
        if (!onHost || !d.name || !Number.isFinite(d.lat) || !Number.isFinite(d.lng) || (d.lat === 0 && d.lng === 0) || Math.abs(d.lat) > 90 || Math.abs(d.lng) > 180) continue;
        const key = `${id}-${d.id.replace(/[^\w.-]/g, '_').slice(0, 70)}`;
        const streamUrl = d.streamUrl && streamAllowed(d.streamUrl) ? d.streamUrl : null;
        if (!d.imageUrl && !streamUrl) continue;
        unique.set(key, {
          id: key, name: d.name, area: d.area || null, country: d.country, lat: +d.lat.toFixed(5), lng: +d.lng.toFixed(5), network: id,
          imageUrl: d.imageUrl, videoUrl: d.videoUrl ?? null, hasVideo: Boolean(d.videoUrl), hasImage: Boolean(d.imageUrl), streamUrl,
        });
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
  ...SITES_511.map((site) => network(site.id, site.name, `https://${site.host}`, [site.host], () => load511(site), 12 * HOUR)),
  network('dgt', 'Dirección General de Tráfico', 'https://nap.dgt.es', ['etraffic.dgt.es'], async () => {
    // Read with patterns: only three fields matter, and prefixes vary between releases.
    const text = await fetchText('https://nap.dgt.es/datex2/v3/dgt/DevicePublication/camaras_datex2_v36.xml');
    return text.split(/<\w+:device /).slice(1).map((d) => {
      const get = (tag: string) => new RegExp(`<\\w+:${tag}>([^<]*)<`).exec(d)?.[1] ?? '';
      const id = /\bid="(\d+)"/.exec(d)?.[1] ?? '';
      const km = get('kilometerPoint');
      return { id, name: [get('roadName'), km && `km ${km}`].filter(Boolean).join(' '), area: get('province') || get('municipality'), country: 'ES', lat: Number(get('latitude')), lng: Number(get('longitude')), imageUrl: `https://etraffic.dgt.es/camarasEtraffic/${id}.jpg` };
    });
  }),
  network('sct', 'Servei Català de Trànsit', 'https://transit.gencat.cat', ['mct.gencat.cat'], async () => {
    const text = await fetchText('https://www.gencat.cat/transit/opendata/cameres.xml');
    return text.split('<cite:cameres ').slice(1).flatMap((c) => {
      const get = (tag: string) => cleanText(new RegExp(`<cite:${tag}>([^<]*)<`).exec(c)?.[1]);
      const point = />(-?[\d.]+),(-?[\d.]+)<\/gml:coordinates>/.exec(c);
      const cam = /sctidcam=([\w.-]+)/.exec(get('link'))?.[1];
      return point && cam ? [{ id: cam, name: `${get('carretera')} km ${get('pk')}`, area: get('municipi'), country: 'ES', lat: Number(point[2]), lng: Number(point[1]), imageUrl: `https://mct.gencat.cat/mct2bo/RenderService?sctidcam=${cam}` }] : [];
    });
  }),
  network('vegvesen', 'Statens vegvesen', 'https://www.vegvesen.no/trafikk/', ['kamera.atlas.vegvesen.no'], async () => {
    const data = await fetchJson('https://ogckart-sn1.atlas.vegvesen.no/ogc/features/v1/collections/datex_3_1:CctvSimple/items?f=application/geo%2Bjson&limit=5000');
    return data.features.filter((f: any) => f.properties.stillImageUrl).map((f: any) => ({
      id: String(f.properties.cameraId), name: [f.properties.roadNumber, f.properties.description].filter(Boolean).join(' '), area: f.properties.orientationDescription, country: 'NO',
      lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], imageUrl: f.properties.stillImageUrl, streamUrl: f.properties.videoServiceLevel > 0 ? f.properties.videoUrl : null,
    }));
  }),
  network('eismoinfo', 'Eismoinfo (Via Lietuva)', 'https://eismoinfo.lt', ['eismoinfo.lt'], async () => {
    const list: any[] = await fetchJson('https://eismoinfo.lt/eismoinfo-backend/camera-info-table');
    return list.map((c) => {
      const [lng, lat] = unproject(c.x, c.y, LKS94);
      return { id: String(c.id), name: String(c.name), area: c.roadName, country: 'LT', lat, lng, imageUrl: String(c.image) };
    });
  }),
  network('wsdot', 'Washington State DOT', 'https://wsdot.com/travel/real-time/cameras', ['images.wsdot.wa.gov'], async () => {
    const data = await fetchJson('https://data.wsdot.wa.gov/travelcenter/Cameras.json');
    return data.features.map((c: any) => {
      const [lng, lat] = unmercator(c.geometry.x, c.geometry.y);
      return { id: String(c.attributes.CameraID), name: String(c.attributes.CameraTitle), area: 'Washington', country: 'US', lat, lng, imageUrl: String(c.attributes.ImageURL) };
    });
  }),
  network('idot', 'Illinois DOT / Travel Midwest', 'https://www.travelmidwest.com', ['cctv.travelmidwest.com', 'www.lakecountypassage.com'], async () => {
    const out: Draft[] = [];
    for (let offset = 0; offset < 20_000; offset += 1000) {
      const data = await fetchJson(`https://services2.arcgis.com/aIrBD8yn1TDTEXoz/arcgis/rest/services/TrafficCamerasTM_Public/FeatureServer/0/query?where=1%3D1&outFields=*&f=geojson&resultRecordCount=1000&resultOffset=${offset}`);
      for (const { properties: c, geometry: g } of data.features) {
        if (c.TooOld !== 'true' && g) out.push({ id: String(c.OBJECTID), name: `${c.CameraLocation} (${c.CameraDirection})`, area: 'Illinois', country: 'US', lat: g.coordinates[1], lng: g.coordinates[0], imageUrl: String(c.SnapShot) });
      }
      if (!data.properties?.exceededTransferLimit && !data.exceededTransferLimit) break;
    }
    return out;
  }),
  network('usgs-hivis', 'USGS river cameras', 'https://apps.usgs.gov/hivis/', ['usgs-nims-images.s3.amazonaws.com'], async () => {
    const list: any[] = await fetchJson('https://api.waterdata.usgs.gov/nims/v0/cameras');
    const recent = Date.now() - 2 * 24 * HOUR;
    return list.filter((c) => !c.hideCam && c.smallDir && Date.parse(c.newestImageDT) > recent).map((c) => ({
      id: c.camId, name: c.camName, area: c.stateAbrv, country: 'US', lat: Number(c.lat), lng: Number(c.lng), imageUrl: `${c.smallDir}${c.camId}_newest.jpg`,
    }));
  }),
  network('deldot', 'Delaware DOT', 'https://deldot.gov/map/', ['deldot.gov'], async () => {
    const data = await fetchJson('https://tmc.deldot.gov/json/videocamera.json');
    // Video only: the picture is the first frame, drawn by the browser.
    return data.videoCameras.filter((c: any) => c.enabled).map((c: any) => ({
      id: c.id, name: c.title, area: 'Delaware', country: 'US', lat: c.lat, lng: c.lon, imageUrl: '', streamUrl: String(c.urls.m3u8s).replace(':443', ''),
    }));
  }),
  network('austin', 'City of Austin', 'https://data.austintexas.gov', ['cctv.austinmobility.io'], async () => {
    const list: any[] = await fetchJson('https://data.austintexas.gov/resource/b4k4-adkb.json?$limit=3000');
    return list.filter((c) => c.camera_status === 'TURNED_ON' && c.location && c.screenshot_address).map((c) => ({
      id: c.camera_id, name: cleanText(c.location_name), area: 'Austin', country: 'US', lat: c.location.coordinates[1], lng: c.location.coordinates[0], imageUrl: c.screenshot_address,
    }));
  }),
  network('seattle', 'Seattle DOT', 'https://web.seattle.gov/Travelers/', ['www.seattle.gov'], async () => {
    const data = await fetchJson('https://web.seattle.gov/Travelers/api/Map/Data?zoomId=13&type=2');
    return data.Features.flatMap((f: any) => f.Cameras.filter((c: any) => c.Type === 'sdot').map((c: any) => ({
      id: c.Id, name: c.Description, area: 'Seattle', country: 'US', lat: f.PointCoordinate[0], lng: f.PointCoordinate[1], imageUrl: `https://www.seattle.gov/trafficcams/images/${encodeURIComponent(c.ImageUrl)}`,
    })));
  }),
  network('tripcheck', 'Oregon DOT TripCheck', 'https://www.tripcheck.com', ['www.tripcheck.com'], async () =>
    (oregon as [string, string, number, number][]).map(([file, name, lat, lng]) => ({ id: file.replace(/\.\w+$/, ''), name, area: 'Oregon', country: 'US', lat, lng, imageUrl: `https://www.tripcheck.com/roadcams/cams/${file}` }))),
  network('drivebc', 'DriveBC', 'https://www.drivebc.ca', ['www.drivebc.ca'], async () => {
    const list: any[] = await fetchJson('https://www.drivebc.ca/api/webcams/');
    return list.filter((c) => c.is_on && c.should_appear).map((c) => ({
      id: String(c.id), name: c.name, area: 'British Columbia', country: 'CA', lat: c.location.coordinates[1], lng: c.location.coordinates[0], imageUrl: `https://www.drivebc.ca/images/${c.id}.jpg`,
    }));
  }),
  network('toronto', 'City of Toronto', 'https://open.toronto.ca/dataset/traffic-cameras/', ['opendata.toronto.ca'], async () => {
    const data = await fetchJson('https://ckan0.cf.opendata.inter.prod-toronto.ca/dataset/a3309088-5fd4-4d34-8297-77c8301840ac/resource/4a568300-c7f8-496d-b150-dff6f5dc6d4f/download/traffic-camera-list-4326.geojson');
    return data.features.map((f: any) => {
      const [lng, lat] = f.geometry.coordinates.flat();
      return { id: String(f.properties.REC_ID), name: `${f.properties.MAINROAD} / ${f.properties.CROSSROAD}`, area: 'Toronto', country: 'CA', lat, lng, imageUrl: String(f.properties.IMAGEURL) };
    });
  }),
  network('mlit', 'MLIT river cameras (Japan)', 'https://www.river.go.jp', ['cam.river.go.jp'], async () =>
    (japanRivers as [string, string, string, number, number][]).map(([id, name, area, lat, lng]) => ({ id, name, area, country: 'JP', lat, lng, imageUrl: `https://cam.river.go.jp/cam/now/${id}.jpg` }))),
];
