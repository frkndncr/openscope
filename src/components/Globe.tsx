import GlobeGL, { type GlobeInstance } from 'globe.gl';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BufferGeometry, CanvasTexture, Float32BufferAttribute, MeshPhongMaterial, Points, PointsMaterial } from 'three';
import type { Camera, Country, Story, WorldEvent } from '../../server/types.ts';
import { useI18n } from '../i18n';
import { cellFor, clusterCameras, type CameraCluster } from '../lib';

export interface Layers { cameras: boolean; hazards: boolean; news: boolean }
export interface Focus { lat: number; lng: number; altitude: number }

interface Props {
  countries: Country[];
  stories: Story[];
  cameras: Camera[];
  events: WorldEvent[];
  layers: Layers;
  selected: string | null;
  focus: Focus | null;
  onSelectCountry: (code: string) => void;
  onOpenCamera: (camera: Camera) => void;
}

type Point = { kind: 'cameras'; lat: number; lng: number; cluster: CameraCluster } | { kind: 'event'; lat: number; lng: number; event: WorldEvent };
type Shape = { properties: { code: string | null; name: string } };

/** Clusters are invisible click targets; the lights above them are drawn separately. */
const HIT_AREA = 'rgba(255,207,112,0)';
const HAZARD = '#ff7a3d';
const HOME: Focus = { lat: 38, lng: 28, altitude: 2.1 };

/** Labels are inserted as HTML by the globe library, so build them as text nodes. */
function label(title: string, detail: string): HTMLElement {
  const box = document.createElement('div');
  box.className = 'globe-label';
  const strong = document.createElement('strong');
  strong.textContent = title;
  const span = document.createElement('span');
  span.textContent = detail;
  box.append(strong, span);
  return box;
}

/** A soft round light, drawn once and shared by every camera. */
function lampTexture(): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d')!;
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  glow.addColorStop(0, 'rgba(255,246,220,1)');
  glow.addColorStop(0.22, 'rgba(255,207,112,0.95)');
  glow.addColorStop(0.5, 'rgba(255,176,60,0.28)');
  glow.addColorStop(1, 'rgba(255,160,40,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

/** Pixels: small from orbit so networks keep their shape, larger up close. */
const lampSize = (cell: number) => devicePixelRatio * (cell >= 2 ? 5 : cell >= 0.8 ? 6 : cell >= 0.25 ? 9 : cell > 0 ? 14 : 20);

/** Land gets lighter with more stories, on a log scale. */
function landColor(count: number, max: number): string {
  const t = count === 0 ? 0 : 0.2 + (0.8 * Math.log1p(count)) / Math.log1p(max);
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t);
  return `rgb(${mix(30, 98)},${mix(68, 148)},${mix(82, 158)})`;
}

export default function Globe(props: Props) {
  const { countries, stories, cameras, events, layers, selected, focus } = props;
  const i18n = useI18n();
  const host = useRef<HTMLDivElement>(null);
  const globe = useRef<GlobeInstance | null>(null);
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [view, setView] = useState({ cell: cellFor(HOME.altitude), lat: HOME.lat, lng: HOME.lng });
  const lamps = useRef<PointsMaterial | null>(null);
  const latest = useRef({ ...props, i18n, cell: view.cell });
  latest.current = { ...props, i18n, cell: view.cell };

  useEffect(() => {
    const el = host.current!;
    const g = new GlobeGL(el, { animateIn: false });
    globe.current = g;
    g.backgroundColor('rgba(0,0,0,0)')
      .globeMaterial(new MeshPhongMaterial({ color: '#0f2f3b', emissive: '#0a212a', shininess: 8 }))
      .atmosphereColor('#7fc4cf')
      .atmosphereAltitude(0.14)
      .pointOfView(HOME)
      .onZoom(({ lat, lng, altitude }) => {
        const cell = cellFor(altitude);
        // Snap the centre, so panning re-clusters in steps rather than every frame.
        const step = cell === 0 ? 0.5 : 5;
        const next = { cell, lat: Math.round(lat / step) * step, lng: Math.round(lng / step) * step };
        setView((v) => (v.cell === next.cell && (cell > 0.8 || (v.lat === next.lat && v.lng === next.lng)) ? v : next));
      });
    g.controls().autoRotate = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    g.controls().autoRotateSpeed = 0.25;
    g.controls().minDistance = 103;
    const stop = () => { g.controls().autoRotate = false; };
    el.addEventListener('pointerdown', stop);
    el.addEventListener('wheel', stop, { passive: true });
    const resize = new ResizeObserver(() => g.width(el.clientWidth).height(el.clientHeight));
    resize.observe(el);
    const abort = new AbortController();
    fetch('/world.json', { signal: abort.signal }).then((r) => r.json()).then((d) => setShapes(d.features)).catch(() => {});
    return () => {
      abort.abort();
      resize.disconnect();
      el.removeEventListener('pointerdown', stop);
      el.removeEventListener('wheel', stop);
      g._destructor();
      el.replaceChildren();
      globe.current = null;
    };
  }, []);

  // Every camera is its own light, so dense cities burn brighter by themselves.
  useEffect(() => {
    const g = globe.current;
    if (!g || !layers.cameras || cameras.length === 0) return;
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(cameras.flatMap((c) => {
      const { x, y, z } = g.getCoords(c.lat, c.lng, 0.014);
      return [x, y, z];
    }), 3));
    const map = lampTexture();
    const material = new PointsMaterial({ map, size: lampSize(latest.current.cell), sizeAttenuation: false, transparent: true, depthWrite: false });
    lamps.current = material;
    const lights = new Points(geometry, material);
    lights.raycast = () => {};
    g.scene().add(lights);
    return () => {
      lamps.current = null;
      g.scene().remove(lights);
      geometry.dispose();
      material.dispose();
      map.dispose();
    };
  }, [cameras, layers.cameras]);

  useEffect(() => {
    if (lamps.current) lamps.current.size = lampSize(view.cell);
  }, [view.cell]);

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of stories) for (const c of s.countries) map.set(c, (map.get(c) ?? 0) + 1);
    return map;
  }, [stories]);

  useEffect(() => {
    const max = Math.max(1, ...counts.values());
    const codeOf = (d: object) => (d as Shape).properties.code;
    globe.current
      ?.polygonsData(shapes)
      .polygonAltitude((d) => (codeOf(d) === selected ? 0.012 : 0.005))
      .polygonCapColor((d) => {
        const code = codeOf(d);
        return code && code === selected ? '#123a47' : landColor((layers.news && code && counts.get(code)) || 0, max);
      })
      .polygonSideColor(() => 'rgba(10,33,42,0.7)')
      .polygonStrokeColor((d) => (codeOf(d) && codeOf(d) === selected ? '#ffcf70' : '#0f2f3b'))
      .polygonsTransitionDuration(300)
      .polygonLabel((d) => {
        const code = codeOf(d);
        const { t, countryName } = latest.current.i18n;
        return label(code ? countryName(code) : (d as Shape).properties.name, t.stories((code && counts.get(code)) || 0)) as never;
      })
      .onPolygonClick((d) => { const code = codeOf(d); if (code) latest.current.onSelectCountry(code); });
  }, [shapes, counts, layers.news, selected]);

  const points = useMemo<Point[]>(() => {
    const out: Point[] = [];
    if (layers.cameras) {
      // Zoomed in, draw only what is around the centre of the view.
      const reach = view.cell === 0 ? 4 : view.cell <= 0.06 ? 12 : view.cell <= 0.25 ? 30 : 180;
      const near = cameras.filter((c) => Math.abs(c.lat - view.lat) < reach && (Math.abs(c.lng - view.lng) * Math.cos((c.lat * Math.PI) / 180)) < reach);
      for (const cluster of clusterCameras(near, view.cell)) out.push({ kind: 'cameras', lat: cluster.lat, lng: cluster.lng, cluster });
    }
    if (layers.hazards) for (const event of events) out.push({ kind: 'event', lat: event.lat, lng: event.lng, event });
    return out;
  }, [cameras, events, layers.cameras, layers.hazards, view]);

  useEffect(() => {
    const g = globe.current;
    if (!g) return;
    const scale = view.cell >= 2 ? 1 : view.cell >= 0.8 ? 0.55 : view.cell >= 0.25 ? 0.22 : view.cell > 0 ? 0.07 : 0.02;
    const as = (d: object) => d as Point;
    g.pointsData(points)
      .pointsTransitionDuration(0)
      .pointResolution(10)
      .pointAltitude((d) => (as(d).kind === 'event' ? 0.014 : 0.013))
      .pointColor((d) => (as(d).kind === 'event' ? HAZARD : HIT_AREA))
      .pointRadius((d) => {
        const p = as(d);
        return scale * (p.kind === 'event' ? 0.55 : 0.28 + 0.12 * Math.log2(p.cluster.cameras.length));
      })
      .pointLabel((d) => {
        const p = as(d);
        const { t, countryName, ago } = latest.current.i18n;
        if (p.kind === 'event') return label(p.event.title, `${p.event.source}, ${ago(p.event.at)}`) as never;
        const [first] = p.cluster.cameras;
        return (p.cluster.cameras.length === 1
          ? label(first!.name, first!.area ?? countryName(first!.country))
          : label(t.cameraCount(p.cluster.cameras.length), first!.area ?? countryName(first!.country))) as never;
      })
      .onPointClick((d) => {
        const p = as(d);
        if (p.kind === 'event') return void window.open(p.event.url, '_blank', 'noopener,noreferrer');
        const altitude = g.pointOfView().altitude;
        if (p.cluster.cameras.length === 1 || view.cell === 0) return latest.current.onOpenCamera(p.cluster.cameras[0]!);
        g.pointOfView({ lat: p.lat, lng: p.lng, altitude: Math.max(0.05, altitude * 0.4) }, 900);
      });
    // Hazards pulse; cameras stay still.
    g.ringsData(layers.hazards ? events : [])
      .ringLat('lat').ringLng('lng').ringAltitude(0.014)
      .ringColor(() => (t: number) => `rgba(255,122,61,${0.8 * (1 - t)})`)
      .ringMaxRadius(3 * scale).ringPropagationSpeed(1.2 * scale)
      .ringRepeatPeriod(matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 2600);
  }, [points, events, layers.hazards, view.cell]);

  useEffect(() => {
    const g = globe.current;
    if (!g) return;
    const target = focus ?? countries.find((c) => c.code === selected);
    if (!target) return;
    g.controls().autoRotate = false;
    g.pointOfView({ lat: target.lat, lng: target.lng, altitude: 'altitude' in target ? target.altitude : 1.1 }, 1100);
  }, [focus, selected, countries]);

  return <div ref={host} className="globe" />;
}
