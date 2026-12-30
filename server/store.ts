import { loadAdvisories } from './advisories.ts';
import { NETWORKS, type CameraRecord } from './cameras/networks.ts';
import { openDb } from './db.ts';
import { EVENT_SOURCES } from './events.ts';
import { FEEDS } from './feeds.ts';
import { batchNames, loadBatch } from './gdelt.ts';
import { HttpError } from './http.ts';
import { loadFeed, NewsStore } from './news.ts';
import { loadImagery } from './imagery.ts';
import type { Advisory, Imagery, SourceStatus, WorldEvent } from './types.ts';

const MINUTE = 60_000;
const db = openDb(process.env.VITEST ? ':memory:' : undefined);
export const news = new NewsStore(db);

const statuses: SourceStatus[] = [];
let events = new Map<string, WorldEvent[]>();
let catalogs = new Map<string, CameraRecord[]>();
let cameraIndex = new Map<string, CameraRecord>();
let cameraJson = '[]';
export let advisories: Record<string, Advisory> = {};
export let imagery: Imagery = { meteosat: null, clouds: null, goesEast: null, goesWest: null };

function track(group: SourceStatus['group'], src: { id: string; name: string; homepage: string }): SourceStatus {
  const status: SourceStatus = { id: src.id, name: src.name, group, homepage: src.homepage, ok: null, items: 0, updatedAt: null, error: null };
  statuses.push(status);
  return status;
}

/** Runs a job now (or after `delay`) and then on a timer. A failure keeps the old data and retries sooner. */
async function every(status: SourceStatus, refreshMs: number, job: () => Promise<number>, delay = 0): Promise<void> {
  const run = async () => {
    try {
      const items = await job();
      Object.assign(status, { ok: true, items, updatedAt: new Date().toISOString(), error: null });
    } catch (error) {
      Object.assign(status, { ok: false, error: error instanceof Error ? error.message : String(error) });
    }
    setTimeout(run, status.ok ? refreshMs : Math.min(refreshMs, 5 * MINUTE)).unref();
  };
  if (delay > 0) setTimeout(run, delay).unref();
  else await run();
}

function reindex() {
  cameraIndex = new Map([...catalogs.values()].flat().map((c) => [c.id, c]));
  cameraJson = JSON.stringify([...cameraIndex.values()].map(({ imageUrl: _i, videoUrl: _v, ...camera }) => camera));
}

const hasBatch = db.prepare('SELECT 1 FROM batches WHERE name = ?');
const addBatch = db.prepare('INSERT OR IGNORE INTO batches (name, at) VALUES (?, ?)');

/** Loads the GDELT batches not stored yet, newest first, back `count` quarter hours. */
async function catchUp(count: number): Promise<number> {
  let failure: unknown = null;
  let done = 0;
  for (const name of batchNames(Date.now(), count)) {
    // The key names the parser version, so batches read by a stricter parser are read again.
    const key = `v2/${name}`;
    if (hasBatch.get(key)) { done += 1; continue; }
    try {
      news.add(await loadBatch(name));
      addBatch.run(key, Date.now());
      done += 1;
    } catch (error) {
      // The newest file is often a few minutes late, and some are never published.
      if (!(error instanceof HttpError && error.message === 'HTTP 404')) failure = error;
    }
  }
  if (done === 0) throw failure ?? new Error('No recent file available');
  return news.size();
}

const saveCatalog = db.prepare('INSERT OR REPLACE INTO catalogs (network, at, cameras) VALUES (?, ?, ?)');

export async function start(): Promise<void> {
  const jobs: Promise<void>[] = [];
  const saved = new Map((db.prepare('SELECT * FROM catalogs').all() as Record<string, any>[]).map((r) => [r.network as string, r]));

  for (const n of NETWORKS) {
    const status = track('cameras', n);
    const old = saved.get(n.id);
    let delay = 0;
    if (old) {
      const list = JSON.parse(old.cameras) as CameraRecord[];
      catalogs.set(n.id, list);
      Object.assign(status, { ok: true, items: list.length, updatedAt: new Date(old.at).toISOString() });
      delay = Math.max(0, old.at + n.refreshMs - Date.now());
    }
    jobs.push(every(status, n.refreshMs, async () => {
      const list = await n.load();
      if (list.length === 0) throw new Error('The camera list came back empty');
      catalogs.set(n.id, list);
      saveCatalog.run(n.id, Date.now(), JSON.stringify(list));
      reindex();
      return list.length;
    }, delay));
  }
  reindex();

  for (const f of FEEDS) {
    jobs.push(every(track('news', { ...f, name: f.outlet }), 4 * MINUTE, async () => { const list = await loadFeed(f); news.add(list); return list.length; }));
  }
  for (const s of EVENT_SOURCES) {
    jobs.push(every(track('events', s), 10 * MINUTE, async () => { const list = await s.load(); events.set(s.id, list); return list.length; }));
  }
  jobs.push(every(track('news', { id: 'us-advisories', name: 'US State Department travel advisories', homepage: 'https://travel.state.gov' }), 60 * MINUTE, async () => {
    advisories = await loadAdvisories();
    return Object.keys(advisories).length;
  }));

  jobs.push(every(track('events', { id: 'imagery', name: 'EUMETSAT and NASA live satellite pictures', homepage: 'https://view.eumetsat.int' }), 5 * MINUTE, async () => {
    imagery = await loadImagery();
    return Object.values(imagery).filter(Boolean).length;
  }));

  const gdelt = track('news', { id: 'gdelt', name: 'GDELT Project (world press)', homepage: 'https://www.gdeltproject.org' });
  await Promise.all(jobs);
  setInterval(() => news.prune(), 60 * MINUTE).unref();
  news.prune();
  // First the last hour, so the map fills quickly, then the rest of the day.
  await every(gdelt, 5 * MINUTE, () => catchUp(4));
  const back = async () => { await catchUp(96); };
  back().catch((error) => console.warn('GDELT backfill:', error));
}

export const getCamera = (id: string) => cameraIndex.get(id);
export const getHosts = (network: string) => NETWORKS.find((n) => n.id === network)?.hosts ?? [];
export const getCameraJson = () => cameraJson;
export const getEvents = () => [...events.values()].flat();
export const getStatus = () => statuses;
