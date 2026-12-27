import { NETWORKS, type CameraRecord } from './cameras.ts';
import { EVENT_SOURCES } from './events.ts';
import { FEEDS } from './feeds.ts';
import { groupStories, loadFeed } from './news.ts';
import type { SourceStatus, Story, WorldEvent } from './types.ts';

interface Slot<T> {
  status: SourceStatus;
  /** Last good result. A failed refresh leaves it in place. */
  items: T[];
  load: () => Promise<T[]>;
  refreshMs: number;
}

function slot<T>(group: SourceStatus['group'], src: { id: string; name: string; homepage: string }, refreshMs: number, load: () => Promise<T[]>): Slot<T> {
  return { status: { id: src.id, name: src.name, group, homepage: src.homepage, ok: null, items: 0, updatedAt: null, error: null }, items: [], load, refreshMs };
}

const news = FEEDS.map((feed) => slot<Story>('news', { ...feed, name: feed.outlet }, 4 * 60_000, () => loadFeed(feed)));
const cameras = NETWORKS.map((n) => slot<CameraRecord>('cameras', n, n.refreshMs, n.load));
const events = EVENT_SOURCES.map((s) => slot<WorldEvent>('events', s, 10 * 60_000, s.load));

let stories: Story[] = [];
let cameraIndex = new Map<string, CameraRecord>();

async function refresh<T>(s: Slot<T>, onChange: () => void): Promise<void> {
  try {
    s.items = await s.load();
    Object.assign(s.status, { ok: true, items: s.items.length, updatedAt: new Date().toISOString(), error: null });
    onChange();
  } catch (error) {
    Object.assign(s.status, { ok: false, error: error instanceof Error ? error.message : String(error) });
  }
}

/** Loads every source now, then keeps each one on its own timer. */
export async function start(): Promise<void> {
  const regroup = () => { stories = groupStories(news.flatMap((s) => s.items)); };
  const reindex = () => { cameraIndex = new Map(cameras.flatMap((s) => s.items).map((c) => [c.id, c])); };
  const run = <T>(slots: Slot<T>[], onChange: () => void) =>
    slots.map((s) => {
      const loop = async () => {
        await refresh(s, onChange);
        setTimeout(loop, s.status.ok ? s.refreshMs : Math.min(s.refreshMs, 2 * 60_000)).unref();
      };
      return loop();
    });
  await Promise.all([...run(news, regroup), ...run(cameras, reindex), ...run(events, () => {})]);
}

export const getStories = () => stories;
export const getCamera = (id: string) => cameraIndex.get(id);
export const getCameras = () => [...cameraIndex.values()].map(({ imageUrl: _i, videoUrl: _v, ...camera }) => camera);
export const getEvents = () => events.flatMap((s) => s.items);
export const getStatus = () => [...news, ...cameras, ...events].map((s) => s.status);
