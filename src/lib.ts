import { useEffect, useState } from 'react';
import type { Camera, Category, OutletKind } from '../server/types.ts';

export const CATEGORY_COLORS: Record<Category, string> = {
  politics: '#8ab8ff', military: '#ff7d66', intelligence: '#cda6ff', cyber: '#56dcc0',
  health: '#ff9ccb', disaster: '#ff9d3d', economy: '#b9d46a', general: '#9db7bd',
};

/** Polls a JSON endpoint and keeps the last good data when a request fails. */
export function usePolling<T>(url: string, intervalMs: number): { data: T | null; failed: boolean } {
  const [state, setState] = useState<{ data: T | null; failed: boolean }>({ data: null, failed: false });
  useEffect(() => {
    const abort = new AbortController();
    let lastText = '';
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      let next = intervalMs;
      try {
        const res = await fetch(url, { signal: abort.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as T;
        // The server answers while it is still filling up, so look again soon.
        if (Array.isArray(data) && data.length === 0) next = 4_000;
                const text = JSON.stringify(data);
        // Keep the old object when nothing changed, so the map does not redraw.
        if (text !== lastText) { lastText = text; setState({ data, failed: false }); } else setState((s) => (s.failed ? { ...s, failed: false } : s));
      } catch {
        if (abort.signal.aborted) return;
        next = 5_000;
        setState((s) => ({ ...s, failed: true }));
      }
      if (!abort.signal.aborted) timer = setTimeout(load, next);
    };
    void load();
    return () => { abort.abort(); clearTimeout(timer); };
  }, [url, intervalMs]);
  return state;
}

/** A counter that ticks on an interval, for reloading pictures and ages. */
export function useTick(ms: number): number {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => { if (!document.hidden) setTick((n) => n + 1); }, ms);
    return () => clearInterval(id);
  }, [ms]);
  return tick;
}

const fold = (s: string) => s.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i');

export interface NewsFilter {
  country: string | null;
  category: Category | null;
  lang: string | null;
  kind: OutletKind | null;
  hours: number;
  query: string;
  sort: 'newest' | 'reported';
}

export function newsParams(f: NewsFilter): URLSearchParams {
  const p = new URLSearchParams({ hours: String(f.hours), sort: f.sort });
  for (const key of ['country', 'category', 'lang', 'kind'] as const) if (f[key]) p.set(key, f[key]);
  if (f.query.trim()) p.set('q', f.query.trim());
  return p;
}

/** The value, once it has stopped changing. */
export function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return settled;
}

export interface CameraFilter { country: string | null; query: string; liveOnly: boolean }

export function filterCameras(cameras: Camera[], f: CameraFilter): Camera[] {
  const words = fold(f.query).split(/\s+/).filter(Boolean);
  return cameras.filter((c) => {
    if (f.country && c.country !== f.country) return false;
    if (f.liveOnly && !c.streamUrl) return false;
    if (words.length === 0) return true;
    const text = fold(`${c.name} ${c.area ?? ''}`);
    return words.every((w) => text.includes(w));
  });
}

/** Cameras inside the view, nearest to its centre first. */
export function camerasInView(cameras: Camera[], v: { west: number; south: number; east: number; north: number; lat: number; lng: number }): Camera[] {
  const squeeze = Math.cos((v.lat * Math.PI) / 180);
  const distance = (c: Camera) => (c.lat - v.lat) ** 2 + ((c.lng - v.lng) * squeeze) ** 2;
  return cameras.filter((c) => c.lat > v.south && c.lat < v.north && c.lng > v.west && c.lng < v.east).sort((a, b) => distance(a) - distance(b));
}

/** Interleaves countries, so the opening wall shows the world rather than one city. */
export function mixByCountry(cameras: Camera[]): Camera[] {
  const groups = Map.groupBy(cameras, (c) => c.country);
  const lists = [...groups.values()];
  const longest = Math.max(0, ...lists.map((l) => l.length));
  const mixed: Camera[] = [];
  for (let i = 0; i < longest; i += 1) for (const list of lists) {
    const camera = list[i];
    if (camera) mixed.push(camera);
  }
  return mixed;
}
