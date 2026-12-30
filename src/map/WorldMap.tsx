import { AttributionControl, Map as MapGL, NavigationControl, Popup, ScaleControl, setWorkerUrl, type GeoJSONSource, type MapMouseEvent, type RasterTileSource } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { useEffect, useRef, useState } from 'react';
import type { Aircraft, Camera, Country, Imagery, ShodanHost, StoryPoint, WorldEvent } from '../../server/types.ts';
import { useI18n } from '../i18n';
import { newestScene, type SentinelScene } from './sentinel';
import { BASEMAPS, BASEMAP_LAYERS, buildStyle, CLOUD_LAYERS, dailyDate, LABEL_LAYERS, nameIn, type Basemap } from './style';

setWorkerUrl(workerUrl);

export interface Focus { lat: number; lng: number; zoom: number }
export interface Viewport { west: number; south: number; east: number; north: number; lat: number; lng: number; zoom: number }

interface Props {
  countries: Country[];
  points: StoryPoint[];
  cameras: Camera[];
  events: WorldEvent[];
  imagery: Imagery | null;
  aircraft: Aircraft[];
  flightsOn: boolean;
  onToggleFlights: (on: boolean) => void;
  recon: ShodanHost | null;
  selected: string | null;
  focus: Focus | null;
  panels: boolean;
  onTogglePanels: () => void;
  onSelectCountry: (code: string) => void;
  onOpenCamera: (camera: Camera) => void;
  onMove: (view: Viewport) => void;
}

const LAYER_GROUPS = { cameras: ['camera-glow', 'camera'], news: ['news-far', 'news-near'], hazards: ['hazard'] } as const;
type LayerKey = keyof typeof LAYER_GROUPS;

const collection = <T extends { lat: number; lng: number }>(items: T[], props: (item: T, index: number) => object) => ({
  type: 'FeatureCollection' as const,
  features: items.map((item, i) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [item.lng, item.lat] }, properties: props(item, i) })),
});

/** Popup content is built from text nodes, because titles come from the open web. */
function linkList(items: { title: string; url: string; detail: string }[], heading: string | null): HTMLElement {
  const box = document.createElement('div');
  if (heading) {
    const h = document.createElement('strong');
    h.textContent = heading;
    box.append(h);
  }
  for (const item of items) {
    const a = document.createElement('a');
    a.href = item.url;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    a.textContent = item.title;
    const small = document.createElement('small');
    small.textContent = item.detail;
    box.append(a, small);
  }
  return box;
}

const PLANE = 'M16 1 L17.6 11 L31 18.4 L31 20.6 L17.6 17 L17.2 25 L22.5 29 L22.5 30.6 L16 28.6 L9.5 30.6 L9.5 29 L14.8 25 L14.4 17 L1 20.6 L1 18.4 L14.4 11 Z';

/** A plane drawn at twice the size, for sharp edges on dense screens. */
function planeImage(fill: string): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d')!;
  g.scale(2, 2);
  const path = new Path2D(PLANE);
  g.lineJoin = 'round';
  g.lineWidth = 2.2;
  g.strokeStyle = 'rgba(4,8,12,0.9)';
  g.stroke(path);
  g.fillStyle = fill;
  g.fill(path);
  return g.getImageData(0, 0, 64, 64);
}

const feet = (m: number | null) => (m === null ? '–' : `${Math.round(m * 3.28084).toLocaleString()} ft`);
const knots = (v: number | null) => (v === null ? '–' : `${Math.round(v * 1.94384)} kt`);

/** Zoom that fits a country's largest landmass. */
function countryZoom(shape: any): number {
  let widest = 0;
  const polygons = shape?.geometry.type === 'Polygon' ? [shape.geometry.coordinates] : (shape?.geometry.coordinates ?? []);
  for (const [ring] of polygons) {
    const lngs = ring.map((p: number[]) => p[0]);
    const lats = ring.map((p: number[]) => p[1]);
    widest = Math.max(widest, Math.max(...lngs) - Math.min(...lngs), (Math.max(...lats) - Math.min(...lats)) * 1.6);
  }
  return widest === 0 ? 7 : Math.min(7, Math.max(2.6, Math.log2(360 / widest) + 0.5));
}

export default function WorldMap(props: Props) {
  const i18n = useI18n();
  const { t, lang } = i18n;
  const host = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapGL | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [basemap, setBasemap] = useState<Basemap>('live');
  const [layers, setLayers] = useState<Record<LayerKey, boolean>>({ cameras: true, news: true, hazards: true });
  const [terrain, setTerrain] = useState(false);
  const [radar, setRadar] = useState(false);
  const [scene, setScene] = useState<SentinelScene | 'loading' | 'none' | 'failed' | null>(null);
  const sceneJob = useRef<AbortController | null>(null);
  const latest = useRef({ ...props, i18n });
  latest.current = { ...props, i18n };
  if (error) throw error;

  useEffect(() => {
    let m: MapGL;
    try {
      m = new MapGL({
        container: host.current!, style: buildStyle(latest.current.i18n.lang), center: [30, 34], zoom: innerWidth < 700 ? 1.2 : 2.3, minZoom: 0.6, maxZoom: 18.5, maxPitch: 75, attributionControl: false,
      });
    } catch (e) {
      setError(e instanceof Error ? e : new Error(String(e)));
      return;
    }
    m.addControl(new AttributionControl({ compact: true }), 'bottom-right');
    // Credits start folded, so they do not cover the globe; the (i) button opens them.
    m.once('idle', () => host.current?.querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show'));
    m.addControl(new NavigationControl({ visualizePitch: true }), 'bottom-right');
    m.addControl(new ScaleControl(), 'bottom-right');

    // A slow turn until the first touch.
    let turning = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    let last = 0;
    const turn = (time: number) => {
      if (!turning) return;
      if (last && !document.hidden) m.jumpTo({ center: [m.getCenter().lng + ((time - last) / 1000) * 1.1, m.getCenter().lat] });
      last = time;
      requestAnimationFrame(turn);
    };
    const stop = () => { turning = false; };
    for (const event of ['mousedown', 'touchstart', 'wheel'] as const) m.on(event, stop);
    m.on('stopturning' as never, stop);

    const report = () => {
      if (turning) return;
      const b = m.getBounds();
      const c = m.getCenter();
      latest.current.onMove({ west: b.getWest(), south: b.getSouth(), east: b.getEast(), north: b.getNorth(), lat: c.lat, lng: c.lng, zoom: m.getZoom() });
    };
    m.on('moveend', report);

    const near = (e: MapMouseEvent, ids: string[]) => {
      const r = 6;
      return m.queryRenderedFeatures([[e.point.x - r, e.point.y - r], [e.point.x + r, e.point.y + r]], { layers: ids });
    };
    m.on('click', (e) => {
      const { points, events, cameras, i18n: { t: text, ago }, onOpenCamera, onSelectCountry } = latest.current;
      const popup = (content: HTMLElement) => new Popup({ maxWidth: '320px', focusAfterOpen: false }).setLngLat(e.lngLat).setDOMContent(content).addTo(m);

      const news = [...new Set(near(e, ['news-far', 'news-near']).map((f) => points[f.properties.i]))].filter((p) => p !== undefined);
      if (news.length > 0) {
        news.sort((a, b) => b.outlets - a.outlets);
        return void popup(linkList(news.slice(0, 8).map((p) => ({ title: p.title, url: p.url, detail: [text.category[p.category], p.outlet, text.outlets(p.outlets), ago(p.publishedAt)].join(', ') })), news[0]!.place));
      }
      const hazards = near(e, ['hazard']).map((f) => events[f.properties.i]).filter((x) => x !== undefined);
      if (hazards.length > 0) return void popup(linkList(hazards.slice(0, 6).map((h) => ({ title: h.title, url: h.url, detail: `${h.source}, ${ago(h.at)}` })), null));

      const planes = near(e, ['flight']);
      if (planes.length > 0) {
        const plane = latest.current.aircraft[planes[0]!.properties.i];
        if (plane) {
          const box = document.createElement('div');
          const h = document.createElement('strong');
          h.className = 'mono';
          h.textContent = plane.callsign || plane.id;
          const small = document.createElement('small');
          small.textContent = [plane.country, plane.onGround ? text.onGround : feet(plane.altitude), knots(plane.velocity), plane.heading === null ? null : `${Math.round(plane.heading)}°`].filter(Boolean).join(', ');
          const a = document.createElement('a');
          a.href = `https://globe.adsbexchange.com/?icao=${encodeURIComponent(plane.id)}`;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          a.textContent = text.flightTrack;
          box.append(h, small, a);
          return void popup(box);
        }
      }

      const lamps = near(e, ['camera']);
      if (lamps.length === 1 || (lamps.length > 0 && m.getZoom() >= 13)) return onOpenCamera(cameras[lamps[0]!.properties.i]!);
      if (lamps.length > 1) return void m.easeTo({ center: e.lngLat, zoom: m.getZoom() + 2.5, duration: 900 });

      const [land] = m.getZoom() < 5 ? m.queryRenderedFeatures(e.point, { layers: ['country-hit'] }) : [];
      if (land?.properties.code) onSelectCountry(land.properties.code);
    });
    m.on('mousemove', (e) => { m.getCanvas().style.cursor = near(e, ['news-far', 'news-near', 'hazard', 'camera', 'flight']).length > 0 ? 'pointer' : ''; });
    m.once('style.load', () => {
      m.addImage('plane', planeImage('#4cc9dd'), { pixelRatio: 2 });
      m.addImage('plane-ground', planeImage('#849ca8'), { pixelRatio: 2 });
      setMap(m);
      requestAnimationFrame(turn);
    });
    return () => { turning = false; sceneJob.current?.abort(); m.remove(); };
  }, []);

  // Keep the globe centred in the space the panels leave free.
  useEffect(() => {
    if (!map) return;
    const fit = () => {
      const wide = innerWidth > 1080 && props.panels;
      map.easeTo({ padding: { left: wide ? 420 : 0, right: wide ? 400 : 0, top: wide ? 60 : 50, bottom: wide ? 60 : 40 }, duration: 0 });
    };
    fit();
    addEventListener('resize', fit);
    return () => removeEventListener('resize', fit);
  }, [map, props.panels]);

  useEffect(() => {
    void map?.getSource<GeoJSONSource>('cameras')?.setData(collection(props.cameras, (c, i) => ({ i, live: c.streamUrl !== null })));
  }, [map, props.cameras]);
  useEffect(() => {
    void map?.getSource<GeoJSONSource>('news')?.setData(collection(props.points, (p, i) => ({ i, category: p.category, outlets: p.outlets })));
  }, [map, props.points]);
  useEffect(() => {
    void map?.getSource<GeoJSONSource>('hazards')?.setData(collection(props.events, (_, i) => ({ i })));
  }, [map, props.events]);

  useEffect(() => {
    void map?.getSource<GeoJSONSource>('flights')?.setData(collection(props.flightsOn ? props.aircraft : [], (a, i) => ({ i, heading: a.heading ?? 0, ground: a.onGround, altitude: a.altitude ?? 0, callsign: a.callsign })));
  }, [map, props.aircraft, props.flightsOn]);
  useEffect(() => {
    const r = props.recon;
    void map?.getSource<GeoJSONSource>('recon')?.setData(collection(r && r.lat !== null && r.lng !== null ? [{ lat: r.lat, lng: r.lng, ip: r.ip }] : [], (h) => ({ ip: h.ip })));
  }, [map, props.recon]);

  useEffect(() => {
    if (!map) return;
    for (const [key, ids] of Object.entries(LAYER_GROUPS)) for (const id of ids) map.setLayoutProperty(id, 'visibility', layers[key as LayerKey] ? 'visible' : 'none');
  }, [map, layers]);

  // The newest picture of each weather satellite. One without a known time stays off.
  useEffect(() => {
    if (!map || !props.imagery) return;
    for (const { id, key, tiles, source, opacity } of CLOUD_LAYERS) {
      const time = props.imagery[key];
      const old = map.getSource<RasterTileSource>(id);
      if (!time) {
        if (map.getLayer(id)) map.removeLayer(id);
        if (old) map.removeSource(id);
      } else if (old) {
        if (old.tiles[0] !== tiles(time)) old.setTiles([tiles(time)]);
      } else {
        map.addSource(id, { type: 'raster', ...source, tiles: [tiles(time)] });
        map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': opacity } }, map.getLayer('radar') ? 'radar' : 'country-hit');
      }
    }
  }, [map, props.imagery]);

  useEffect(() => {
    if (!map) return;
    const shown = new Set(BASEMAP_LAYERS[basemap]);
    for (const id of new Set(Object.values(BASEMAP_LAYERS).flat())) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', shown.has(id) ? 'visible' : 'none');
  }, [map, basemap, props.imagery]);

  useEffect(() => {
    if (map) for (const id of LABEL_LAYERS) map.setLayoutProperty(id, 'text-field', nameIn(lang));
  }, [map, lang]);

  useEffect(() => { map?.setTerrain(terrain ? { source: 'terrain', exaggeration: 1.4 } : null); if (terrain && map && map.getPitch() < 30) map.easeTo({ pitch: 60, duration: 800 }); }, [map, terrain]);

  useEffect(() => {
    if (!map || !radar) return;
    const abort = new AbortController();
    fetch('https://api.rainviewer.com/public/weather-maps.json', { signal: abort.signal }).then((r) => r.json()).then((d) => {
      const frame = d.radar.past.at(-1);
      if (abort.signal.aborted || !frame) return;
      map.addSource('radar', { type: 'raster', tiles: [`${d.host}${frame.path}/256/{z}/{x}/{y}/2/1_1.png`], tileSize: 256, maxzoom: 7, attribution: '<a href="https://www.rainviewer.com" target="_blank" rel="noopener">RainViewer</a>' });
      map.addLayer({ id: 'radar', type: 'raster', source: 'radar', paint: { 'raster-opacity': 0.7 } }, 'country-hit');
    }).catch(() => { if (!abort.signal.aborted) setRadar(false); });
    return () => {
      abort.abort();
      if (map.getLayer('radar')) map.removeLayer('radar');
      if (map.getSource('radar')) map.removeSource('radar');
    };
  }, [map, radar]);

  useEffect(() => {
    if (!map) return;
    map.setFilter('country-selected', ['==', ['get', 'code'], props.selected ?? '']);
    if (props.focus) {
      map.fire('stopturning' as never);
      map.flyTo({ center: [props.focus.lng, props.focus.lat], zoom: props.focus.zoom, pitch: 45, duration: 3200 });
      return;
    }
    const country = props.countries.find((c) => c.code === props.selected);
    if (!country) return;
    map.fire('stopturning' as never);
    let live = true;
    fetch('/world.json').then((r) => r.json()).then((d) => {
      if (live) map.flyTo({ center: [country.lng, country.lat], zoom: countryZoom(d.features.find((f: any) => f.properties.code === country.code)), pitch: 0, duration: 2200 });
    }).catch(() => {});
    return () => { live = false; };
  }, [map, props.focus, props.selected, props.countries]);

  const clearScene = () => {
    sceneJob.current?.abort();
    if (map?.getLayer('scene')) map.removeLayer('scene');
    if (map?.getSource('scene')) map.removeSource('scene');
    if (scene !== null && typeof scene === 'object') URL.revokeObjectURL(scene.url);
    setScene(null);
  };

  const showScene = async () => {
    if (!map) return;
    clearScene();
    setScene('loading');
    map.fire('stopturning' as never);
    const job = (sceneJob.current = new AbortController());
    const { lng, lat } = map.getCenter();
    if (map.getZoom() < 10) map.flyTo({ center: [lng, lat], zoom: 11, duration: 1800 });
    const zoom = Math.max(map.getZoom(), 10.5);
    const metres = (78_271 * Math.cos((lat * Math.PI) / 180) / 2 ** zoom) * Math.max(host.current!.clientWidth, host.current!.clientHeight);
    try {
      const found = await newestScene(lng, lat, metres, job.signal);
      if (job.signal.aborted) return;
      if (!found) return setScene('none');
      map.addSource('scene', { type: 'image', url: found.url, coordinates: found.corners });
      map.addLayer({ id: 'scene', type: 'raster', source: 'scene', paint: { 'raster-fade-duration': 0 } }, 'country-hit');
      setScene(found);
    } catch {
      if (!job.signal.aborted) setScene('failed');
    }
  };

  const clock = (iso: string | null) => iso && new Date(iso).toLocaleTimeString(lang, { hour: '2-digit', minute: '2-digit' });
  const day = new Date(`${dailyDate()}T00:00Z`).toLocaleDateString(lang, { day: 'numeric', month: 'long', timeZone: 'UTC' });

  return (
    <>
      <div ref={host} className="map" data-ready={map !== null} />
      {!map && <p className="stage__note">{t.loading}</p>}
      <div className="controls" role="group" aria-label={t.layers}>
        <div className="switch" role="group" aria-label={t.imagery}>
          {BASEMAPS.map((b) => <button key={b} type="button" aria-pressed={basemap === b} onClick={() => setBasemap(b)}>{t.basemap[b]}</button>)}
        </div>
        <div className="toggles">
          {(Object.keys(LAYER_GROUPS) as LayerKey[]).map((key) => (
            <label key={key} data-layer={key}><input type="checkbox" checked={layers[key]} onChange={(e) => setLayers({ ...layers, [key]: e.target.checked })} />{t.layer[key]}</label>
          ))}
          <label data-layer="flights"><input type="checkbox" checked={props.flightsOn} onChange={(e) => props.onToggleFlights(e.target.checked)} />{t.layer.flights}</label>
          <label data-layer="radar"><input type="checkbox" checked={radar} onChange={(e) => setRadar(e.target.checked)} />{t.radar}</label>
          <label data-layer="terrain"><input type="checkbox" checked={terrain} onChange={(e) => setTerrain(e.target.checked)} />{t.terrain}</label>
          <button type="button" className="toggles__panels" onClick={props.onTogglePanels}>{props.panels ? t.hidePanels : t.showPanels}</button>
        </div>
      </div>
      <div className="scene">
        <button type="button" onClick={showScene} disabled={!map || scene === 'loading'}>{scene === 'loading' ? t.sceneLoading : t.sceneButton}</button>
        {scene !== null && scene !== 'loading' && (
          <p role="status">
            {scene === 'none' ? t.sceneNone : scene === 'failed' ? t.sceneFailed : t.sceneInfo(new Date(scene.takenAt).toLocaleString(lang, { dateStyle: 'long', timeStyle: 'short' }), scene.cloud)}
            <button type="button" onClick={clearScene}>{t.close}</button>
          </p>
        )}
        {scene === null && basemap !== 'satellite' && <p>{basemap === 'daily' ? t.dailyInfo(day) : basemap === 'night' ? t.nightInfo : t.liveInfo(clock(props.imagery?.meteosat ?? null), clock(props.imagery?.goesEast ?? props.imagery?.goesWest ?? null), clock(props.imagery?.clouds ?? null))}</p>}
      </div>
    </>
  );
}
