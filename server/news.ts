import type { DatabaseSync } from 'node:sqlite';
import { parseTerms, searchable, searchKey } from '../shared/text.ts';
import { categorize, findCountries, fold } from './classify.ts';
import type { Feed } from './feeds.ts';
import { asList, cleanText, fetchText, parseXml, safeUrl } from './http.ts';
import { CATEGORIES, type Category, type NewsPage, type OutletKind, type Report, type Story, type StoryPoint } from './types.ts';

const HOUR = 3600_000;
export const KEEP_MS = 7 * 24 * HOUR;
/** Reports this far apart are treated as separate stories. */
const GROUP_MS = 36 * HOUR;

export interface Article {
  title: string; summary: string; url: string; outlet: string; kind: OutletKind; lang: string; category: Category;
  countries: string[]; published: number; lat: number | null; lng: number | null; place: string | null;
}

function linkOf(item: any): string {
  const links = asList<any>(item.link);
  const alternate = links.find((l) => typeof l === 'object' && l['@href'] && (l['@rel'] ?? 'alternate') === 'alternate');
  return alternate ? cleanText(alternate['@href']) : cleanText(links[0]);
}

const shorten = (text: string) => (text.length > 280 ? `${text.slice(0, 279).replace(/\s+\S*$/, '')}…` : text);

/** Parses RSS 2.0, RSS 1.0 (RDF), and Atom. */
export function parseFeed(text: string, feed: Feed, now = Date.now()): Article[] {
  const doc = parseXml(text);
  const items = asList<any>(doc.rss?.channel?.item ?? doc['rdf:RDF']?.item ?? doc.feed?.entry);
  const out: Article[] = [];
  for (const item of items) {
    const title = cleanText(item.title);
    const url = safeUrl(linkOf(item));
    const time = Date.parse(cleanText(item.pubDate ?? item['dc:date'] ?? item.published ?? item.updated));
    // Undated items are dropped: a story of unknown age cannot be shown as current.
    if (!title || !url || Number.isNaN(time) || now - time > KEEP_MS || time - now > HOUR) continue;
    const summary = shorten(cleanText(item.description ?? item.summary));
    const countries = findCountries(title, summary, feed.lang);
    if (countries.length === 0 && feed.country) countries.push(feed.country);
    out.push({
      title, summary, url, outlet: feed.outlet, kind: feed.kind, lang: feed.lang, published: Math.min(time, now),
      category: feed.category ?? categorize(title, summary), countries, lat: null, lng: null, place: null,
    });
  }
  return out;
}

export const loadFeed = async (feed: Feed) => parseFeed(await fetchText(feed.url), feed);

const STOP = new Set('about after against also amid before being could first from have into more near over says said than that their them they this through under were what when where which while will with would news live update updates video watch olarak icin daha gibi kadar sonra uzere yeni dedi haber para como sobre dans pour avec eine nach dass'.split(' '));

export function keywords(title: string): string[] {
  const words = fold(title).match(/[\p{L}\p{N}]+/gu) ?? [];
  return [...new Set(words.filter((w) => w.length > 3 && !STOP.has(w)).map((w) => w.slice(0, 6)))];
}

export interface NewsQuery { country?: string; category?: Category; lang?: string; kind?: OutletKind; q?: string; hours: number; sort: 'newest' | 'reported'; limit: number; offset: number }

interface Group { lang: string; published: number; size: number; outlets: Set<string> }
type Row = Record<string, any>;

const asReport = (r: Row): Report => ({ outlet: r.outlet, kind: r.kind, title: r.title, url: r.url, publishedAt: new Date(r.published).toISOString() });

/** Stores articles and groups reports of the same story as they arrive. */
export class NewsStore {
  private readonly db: DatabaseSync;
  private readonly groups = new Map<number, Group>();
  /** Keyword to story IDs, for finding candidates without scanning everything. */
  private readonly index = new Map<string, Set<number>>();

  constructor(db: DatabaseSync, now = Date.now()) {
    this.db = db;
    // Rows stored before word-start search get their search text rebuilt once.
    db.function('searchable', { deterministic: true }, (text) => searchable(String(text)));
    db.exec("UPDATE stories SET folded = searchable(folded) WHERE substr(folded, 1, 1) <> ' '");
    for (const r of db.prepare('SELECT id, title, lang, published FROM stories WHERE published > ?').all(now - GROUP_MS) as Row[]) this.remember(r.id, r.title, r.lang, r.published, []);
    for (const r of db.prepare('SELECT story, outlet FROM reports').all() as Row[]) this.groups.get(r.story)?.outlets.add(r.outlet);
  }

  private remember(id: number, title: string, lang: string, published: number, outlets: string[]) {
    const words = keywords(title);
    this.groups.set(id, { lang, published, size: words.length, outlets: new Set(outlets) });
    for (const w of words) {
      let ids = this.index.get(w);
      if (!ids) this.index.set(w, (ids = new Set()));
      ids.add(id);
    }
  }

  private findGroup(a: Article): number | null {
    const words = keywords(a.title);
    const shared = new Map<number, number>();
    for (const w of words) for (const id of this.index.get(w) ?? []) shared.set(id, (shared.get(id) ?? 0) + 1);
    let best: number | null = null;
    let bestScore = 0;
    for (const [id, n] of shared) {
      if (n < 3) continue;
      const g = this.groups.get(id)!;
      if (g.lang !== a.lang || Math.abs(g.published - a.published) > GROUP_MS) continue;
      const score = n / Math.min(words.length, g.size);
      if (score >= 0.6 && score > bestScore) [best, bestScore] = [id, score];
    }
    return best;
  }

  add(articles: Article[]): number {
    const seen = this.db.prepare('SELECT 1 FROM reports WHERE url = ?');
    const addStory = this.db.prepare('INSERT INTO stories (title, summary, url, outlet, kind, lang, category, countries, published, lat, lng, place, folded) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
    const addCountry = this.db.prepare('INSERT OR IGNORE INTO story_countries (country, story) VALUES (?, ?)');
    const addReport = this.db.prepare('INSERT INTO reports (url, story, outlet, kind, title, published) VALUES (?,?,?,?,?,?)');
    const count = this.db.prepare('UPDATE stories SET outlets = ?, lat = coalesce(lat, ?), lng = coalesce(lng, ?), place = coalesce(place, ?) WHERE id = ?');
    // Chosen outlets have summaries and known ownership, so they lead a group.
    const promote = this.db.prepare("UPDATE stories SET title = ?, summary = ?, url = ?, outlet = ?, kind = ?, folded = ? WHERE id = ? AND summary = ''");
    const missing = this.db.prepare("UPDATE stories SET countries = ? WHERE id = ? AND countries = ''");
    const fillCountries = (id: number, codes: string[]) => { if (missing.run(codes.join(), id).changes) for (const c of codes) addCountry.run(c, id); };
    let added = 0;
    this.db.exec('BEGIN');
    try {
      for (const a of articles) {
        if (seen.get(a.url)) continue;
        added += 1;
        const folded = searchable(`${a.title} ${a.summary} ${a.outlet} ${a.place ?? ''}`);
        let id = this.findGroup(a);
        if (id === null) {
          id = Number(addStory.run(a.title, a.summary, a.url, a.outlet, a.kind, a.lang, a.category, a.countries.join(), a.published, a.lat, a.lng, a.place, folded).lastInsertRowid);
          for (const c of a.countries) addCountry.run(c, id);
          this.remember(id, a.title, a.lang, a.published, [a.outlet]);
        } else {
          const group = this.groups.get(id)!;
          group.outlets.add(a.outlet);
          count.run(group.outlets.size, a.lat, a.lng, a.place, id);
          if (a.countries.length > 0) fillCountries(id, a.countries);
          if (a.summary) promote.run(a.title, a.summary, a.url, a.outlet, a.kind, folded, id);
        }
        addReport.run(a.url, id, a.outlet, a.kind, a.title, a.published);
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return added;
  }

  prune(now = Date.now()) {
    this.db.prepare('DELETE FROM stories WHERE published < ?').run(now - KEEP_MS);
    // Uncategorised stories one outlet carried are the bulk of the world press; three days of them is plenty.
    this.db.prepare("DELETE FROM stories WHERE published < ? AND category = 'general' AND outlets = 1").run(now - 3 * 24 * HOUR);
    this.db.prepare('DELETE FROM batches WHERE at < ?').run(now - KEEP_MS);
    for (const [id, g] of this.groups) if (g.published < now - GROUP_MS) this.groups.delete(id);
    for (const [w, ids] of this.index) {
      for (const id of ids) if (!this.groups.has(id)) ids.delete(id);
      if (ids.size === 0) this.index.delete(w);
    }
  }

  private where(q: NewsQuery, now: number, skipCategory = false): { sql: string; args: (string | number)[] } {
    const parts = ['s.published > ?'];
    const args: (string | number)[] = [now - q.hours * HOUR];
    if (q.country) { parts.push('s.id IN (SELECT story FROM story_countries WHERE country = ?)'); args.push(q.country); }
    if (q.category && !skipCategory) { parts.push('s.category = ?'); args.push(q.category); }
    if (q.lang) { parts.push('s.lang = ?'); args.push(q.lang); }
    if (q.kind) { parts.push('s.kind = ?'); args.push(q.kind); }
    const { include, exclude } = parseTerms(q.q ?? '');
    for (const term of include.map(searchKey)) if (term.trim()) { parts.push('instr(s.folded, ?) > 0'); args.push(term); }
    for (const term of exclude.map(searchKey)) if (term.trim()) { parts.push('instr(s.folded, ?) = 0'); args.push(term); }
    return { sql: parts.join(' AND '), args };
  }

  search(q: NewsQuery, now = Date.now()): NewsPage {
    const all = this.where(q, now, true);
    const counts = Object.fromEntries(CATEGORIES.map((c) => [c, 0])) as Record<Category, number>;
    for (const r of this.db.prepare(`SELECT category, count(*) n FROM stories s WHERE ${all.sql} GROUP BY category`).all(...all.args) as Row[]) counts[r.category as Category] = r.n;
    const total = q.category ? counts[q.category] : Object.values(counts).reduce((a, b) => a + b, 0);
    const { sql, args } = this.where(q, now);
    const order = q.sort === 'reported' ? 's.outlets DESC, s.published DESC' : 's.published DESC, s.outlets DESC';
    const rows = this.db.prepare(`SELECT * FROM stories s WHERE ${sql} ORDER BY ${order} LIMIT ? OFFSET ?`).all(...args, q.limit, q.offset) as Row[];
    return { total, counts, stories: rows.map((r) => this.toStory(r)) };
  }

  private toStory(r: Row): Story {
    const others = r.outlets > 1
      ? (this.db.prepare('SELECT outlet, kind, title, url, min(published) published FROM reports WHERE story = ? AND outlet <> ? GROUP BY outlet ORDER BY published LIMIT 25').all(r.id, r.outlet) as Row[]).map(asReport)
      : [];
    return { ...asReport(r), id: String(r.id), summary: r.summary, lang: r.lang, category: r.category, countries: r.countries ? r.countries.split(',') : [], place: r.place, outletCount: r.outlets, others };
  }

  /** Stories with a known city, most reported first. */
  points(q: NewsQuery, now = Date.now()): StoryPoint[] {
    const { sql, args } = this.where(q, now);
    return (this.db.prepare(`SELECT id, title, url, outlet, category, place, outlets, published, lat, lng FROM stories s WHERE ${sql} AND lat IS NOT NULL ORDER BY s.outlets DESC, s.published DESC LIMIT 4000`).all(...args) as Row[])
      .map((r) => ({ id: String(r.id), title: r.title, url: r.url, outlet: r.outlet, category: r.category, place: r.place, outlets: r.outlets, publishedAt: new Date(r.published).toISOString(), lat: r.lat, lng: r.lng }));
  }

  byCountry(hours: number, now = Date.now()): Record<string, number> {
    const rows = this.db.prepare('SELECT country, count(*) n FROM story_countries JOIN stories s ON s.id = story WHERE s.published > ? GROUP BY country').all(now - hours * HOUR) as Row[];
    return Object.fromEntries(rows.map((r) => [r.country, r.n]));
  }

  size(): number {
    return (this.db.prepare('SELECT count(*) n FROM reports').get() as Row).n;
  }
}
