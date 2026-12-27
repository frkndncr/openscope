import { createHash } from 'node:crypto';
import { categorize, findCountries, fold } from './classify.ts';
import type { Feed } from './feeds.ts';
import { asList, cleanText, fetchText, parseXml, safeUrl } from './http.ts';
import type { Report, Story } from './types.ts';

const MAX_AGE_MS = 72 * 3600_000;
const STOP = new Set('about after against also amid before being could first from have into more near over says said than that their them they this through under were what when where which while will with would your olarak icin daha gibi kadar sonra uzere yeni dedi'.split(' '));

function linkOf(item: any): string {
  const links = asList<any>(item.link);
  const alternate = links.find((l) => typeof l === 'object' && l['@href'] && (l['@rel'] ?? 'alternate') === 'alternate');
  return alternate ? cleanText(alternate['@href']) : cleanText(links[0]);
}

/** Parses RSS 2.0, RSS 1.0 (RDF), and Atom. */
export function parseFeed(text: string, feed: Feed, now = Date.now()): Story[] {
  const doc = parseXml(text);
  const items = asList<any>(doc.rss?.channel?.item ?? doc['rdf:RDF']?.item ?? doc.feed?.entry);
  const stories: Story[] = [];
  for (const item of items) {
    const title = cleanText(item.title);
    const url = safeUrl(linkOf(item));
    const time = Date.parse(cleanText(item.pubDate ?? item['dc:date'] ?? item.published ?? item.updated));
    // Undated items are dropped: a story of unknown age cannot be shown as current.
    if (!title || !url || Number.isNaN(time) || now - time > MAX_AGE_MS || time - now > 3600_000) continue;
    const full = cleanText(item.description ?? item.summary);
    const summary = full.length > 280 ? `${full.slice(0, 279).replace(/\s+\S*$/, '')}…` : full;
    const countries = findCountries(title, summary, feed.lang);
    if (countries.length === 0 && feed.country) countries.push(feed.country);
    stories.push({
      id: createHash('sha1').update(url).digest('hex').slice(0, 12),
      title, summary, url,
      outlet: feed.outlet,
      kind: feed.kind,
      lang: feed.lang,
      publishedAt: new Date(Math.min(time, now)).toISOString(),
      category: feed.category ?? categorize(title, summary),
      countries,
      others: [],
    });
  }
  return stories;
}

export const loadFeed = async (feed: Feed) => parseFeed(await fetchText(feed.url), feed);

function keywords(story: Story): Set<string> {
  const words = fold(story.title).match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(words.filter((w) => w.length > 3 && !STOP.has(w)).map((w) => w.slice(0, 6)));
}

/**
 * Groups reports of the same story. Each candidate is compared with the newest
 * report of a group only, so loosely related stories do not chain together.
 */
export function groupStories(stories: Story[]): Story[] {
  const sorted = [...new Map(stories.map((s) => [s.id, s])).values()].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  const groups: { lead: Story; words: Set<string> }[] = [];
  for (const story of sorted) {
    const words = keywords(story);
    const match = groups.find(({ lead, words: other }) => {
      if (lead.lang !== story.lang) return false;
      let shared = 0;
      for (const w of words) if (other.has(w)) shared += 1;
      return shared >= 3 && shared / Math.min(words.size, other.size) >= 0.55;
    });
    if (!match) {
      groups.push({ lead: { ...story, others: [] }, words });
      continue;
    }
    const { lead } = match;
    if (lead.outlet !== story.outlet && !lead.others.some((o) => o.outlet === story.outlet)) {
      const { outlet, kind, title, url, publishedAt }: Report = story;
      lead.others.push({ outlet, kind, title, url, publishedAt });
    }
  }
  return groups.map((g) => g.lead);
}
