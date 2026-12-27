import { useEffect, useState } from 'react';
import type { Camera, Category, Story } from '../server/types.ts';

export const CATEGORY_COLORS: Record<Category, string> = {
  politics: '#8ab8ff', military: '#ff7d66', intelligence: '#cda6ff', cyber: '#56dcc0',
  health: '#ff9ccb', disaster: '#ff9d3d', economy: '#b9d46a', general: '#9db7bd',
};

/** Polls a JSON endpoint and keeps the last good data when a request fails. */
export function usePolling<T>(url: string, intervalMs: number): { data: T | null; failed: boolean } {
  const [state, setState] = useState<{ data: T | null; failed: boolean }>({ data: null, failed: false });
  useEffect(() => {
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      let next = intervalMs;
      try {
        const res = await fetch(url, { signal: abort.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as T;
        // The server answers while it is still filling up, so look again soon.
        if (Array.isArray(data) && data.length === 0) next = 4_000;
        setState({ data, failed: false });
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
  hours: number;
  query: string;
  sort: 'newest' | 'reported';
}

export function filterStories(stories: Story[], f: NewsFilter, now = Date.now()): Story[] {
  const needle = fold(f.query.trim());
  const list = stories.filter((s) =>
    (!f.country || s.countries.includes(f.country)) &&
    (!f.category || s.category === f.category) &&
    now - Date.parse(s.publishedAt) <= f.hours * 3600_000 &&
    (!needle || fold(`${s.title} ${s.summary} ${s.outlet}`).includes(needle)));
  return f.sort === 'reported' ? list.toSorted((a, b) => b.others.length - a.others.length) : list;
}

export function filterCameras(cameras: Camera[], country: string | null, query: string): Camera[] {
  const needle = fold(query.trim());
  return cameras.filter((c) => (!country || c.country === country) && (!needle || fold(`${c.name} ${c.area ?? ''}`).includes(needle)));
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

export interface CameraCluster { key: string; lat: number; lng: number; cameras: Camera[] }

/** Merges cameras that would overlap at the current zoom. */
export function clusterCameras(cameras: Camera[], cell: number): CameraCluster[] {
  if (cell === 0) return cameras.map((c) => ({ key: c.id, lat: c.lat, lng: c.lng, cameras: [c] }));
  const groups = Map.groupBy(cameras, (c) => `${Math.floor(c.lat / cell)}:${Math.floor(c.lng / cell)}`);
  return [...groups].map(([key, list]) => ({
    key: `${cell}/${key}`,
    lat: list.reduce((n, c) => n + c.lat, 0) / list.length,
    lng: list.reduce((n, c) => n + c.lng, 0) / list.length,
    cameras: list,
  }));
}

export const cellFor = (altitude: number) => (altitude > 1.4 ? 2 : altitude > 0.7 ? 0.8 : altitude > 0.3 ? 0.25 : altitude > 0.12 ? 0.06 : 0);
