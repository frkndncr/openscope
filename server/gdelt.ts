import { inflateRawSync } from 'node:zlib';
import { categorize, categorizeStrict, fold, isNoise } from './classify.ts';
import fips from './data/fips.json' with { type: 'json' };
import { cleanText, fetchBytes, safeUrl } from './http.ts';
import type { Article } from './news.ts';
import { outletKind } from './outlets.ts';
import type { Category } from './types.ts';

/**
 * The GDELT Project indexes news sites worldwide and publishes a file every 15
 * minutes: one for English, one for 65 other languages. https://www.gdeltproject.org
 */
const BASE = 'http://data.gdeltproject.org/gdeltv2/';
const STEP = 15 * 60_000;

/** Batch names for the last `count` quarter hours, newest first. */
export function batchNames(now: number, count: number): string[] {
  const latest = Math.floor(now / STEP) * STEP;
  return Array.from({ length: count }, (_, i) => new Date(latest - i * STEP).toISOString().replace(/\D/g, '').slice(0, 14))
    .flatMap((stamp) => [`${stamp}.gkg.csv.zip`, `${stamp}.translation.gkg.csv.zip`]);
}

/** Reads the only file in a ZIP archive. */
export function unzipSingle(zip: Buffer): Buffer {
  const end = zip.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  if (end < 0) throw new Error('Not a ZIP file');
  const entry = zip.readUInt32LE(end + 16);
  const method = zip.readUInt16LE(entry + 10);
  const size = zip.readUInt32LE(entry + 20);
  const header = zip.readUInt32LE(entry + 42);
  const start = header + 30 + zip.readUInt16LE(header + 26) + zip.readUInt16LE(header + 28);
  const data = zip.subarray(start, start + size);
  return method === 0 ? data : inflateRawSync(data, { maxOutputLength: 150_000_000 });
}

/** GDELT theme codes that point at a category, strongest signals first. */
const THEMES: [Category, RegExp, number][] = [
  ['intelligence', /ESPIONAGE|_SPY$|_SPIES$|INTELLIGENCE_(OFFICER|AGENT|CHIEF)|DOUBLE_AGENT/, 4],
  ['cyber', /^CYBER_ATTACK|CYBER_CRIME|CYBER_SECURITY/, 4],
  ['disaster', /^NATURAL_DISASTER/, 2],
  ['health', /^HEALTH_PANDEMIC|^TAX_DISEASE_|DISEASE_OUTBREAK|^HEALTH_VACCINATION/, 2],
  ['military', /^ARMEDCONFLICT|^MILITARY|^TAX_MILITARY|^TERROR|^REBELLION|^CEASEFIRE|^WMD|MISSILE|DRONES?$/, 2],
  ['politics', /^ELECTION|^LEGISLATION|^PROTEST|^SANCTIONS|^CORRUPTION|DIPLOMACY|^TAX_FNCACT_(PRESIDENT|PRIME_MINISTER|FOREIGN_MINISTER|AMBASSADOR)$/, 1.5],
  ['economy', /^ECON_(INFLATION|CENTRALBANK|INTEREST_RATE|TRADE|STOCKMARKET|BANKRUPTCY|DEBT|TAXATION|CURRENCY)/, 1.5],
];

function themeCategory(field: string, threshold: number): Category | null {
  const scores = new Map<Category, number>();
  for (const hit of field.split(';')) {
    const [theme = '', offset = '0'] = hit.split(',');
    // Early mentions say more about the subject than ones deep in the text.
    const weight = Number(offset) < 400 ? 2 : 1;
    for (const [category, pattern, value] of THEMES) if (pattern.test(theme)) scores.set(category, (scores.get(category) ?? 0) + value * weight);
  }
  const [top] = [...scores].sort((a, b) => b[1] - a[1]);
  return top && top[1] >= threshold ? top[0] : null;
}

interface Place { countries: string[]; lat: number | null; lng: number | null; name: string | null }

/** Countries by number of mentions, plus the most mentioned city in the leading one. */
export function readPlaces(field: string, title = ''): Place {
  const counts = new Map<string, number>();
  const cities = new Map<string, { n: number; code: string; lat: number; lng: number; name: string }>();
  for (const mention of field.split(';')) {
    const [type, name = '', cc = '', , , lat = '', lng = ''] = mention.split('#');
    const code = (fips as Record<string, string>)[cc];
    if (!code) continue;
    counts.set(code, (counts.get(code) ?? 0) + 1);
    if ((type === '3' || type === '4') && lat && lng) {
      const city = cities.get(name) ?? { n: 0, code, lat: Number(lat), lng: Number(lng), name: name.split(',')[0]! };
      city.n += 1;
      cities.set(name, city);
    }
  }
  const ranked = [...counts].sort((a, b) => b[1] - a[1]);
  const top = ranked[0]?.[1] ?? 0;
  const countries = ranked.filter(([, n]) => n >= Math.max(1, top * 0.4)).slice(0, 3).map(([c]) => c);
  // One passing mention is not where a story happened, unless the headline says so.
  const head = fold(title);
  const city = [...cities.values()].filter((c) => c.code === countries[0] && (c.n >= 2 || head.includes(fold(c.name)))).sort((a, b) => b.n - a.n)[0];
  return { countries, lat: city?.lat ?? null, lng: city?.lng ?? null, name: city?.name ?? null };
}

function languageOf(field: string): string {
  const code = /srclc:(\w{3})/.exec(field)?.[1];
  if (!code) return 'en';
  try { return Intl.getCanonicalLocales(code)[0] ?? 'und'; } catch { return 'und'; }
}

/** Country-code domains that are sold worldwide and say nothing about where a site is. */
const OPEN_TLDS = new Set(['io', 'co', 'tv', 'me', 'fm', 'ai', 'ly', 'gg', 'to', 'cc', 'ws', 'nu', 'am', 'eu', 'su']);
const KNOWN = new Set(Object.values(fips as Record<string, string>));

/** The country of a site from its domain, as in hurriyet.com.tr or spiegel.de. */
export function domainCountry(domain: string): string | null {
  const tld = domain.toLowerCase().split('.').at(-1) ?? '';
  if (tld === 'uk') return 'GB';
  if (tld.length !== 2 || OPEN_TLDS.has(tld)) return null;
  const code = tld.toUpperCase();
  return KNOWN.has(code) ? code : null;
}

/** Themes of stories that do not belong on an intelligence desk. */
const OFF_DESK = /^(TAX_FNCACT_(ACTOR|ACTRESS|SINGER|ATHLETE|FOOTBALLER|COACH|RAPPER|MUSICIAN))$/;

/** Tag, category, and archive pages, whose titles are labels rather than headlines. */
const JUNK_TITLE = /^(tags?|category|categories|archives?|topics?|etiket|kategori|search results)\s*[:|]|\w_\w|^page \d/i;

const SITE_SUFFIX = /\s+[|–—-]\s+[^|–—-]{2,40}$/u;

export function parseGkg(text: string, now = Date.now()): Article[] {
  const out: Article[] = [];
  for (const line of text.split('\n')) {
    const f = line.split('\t');
    if (f.length < 27 || f[2] !== '1') continue;
    const domain = f[3]!;
    const url = safeUrl(f[4]!);
    let title = cleanText(/<PAGE_TITLE>(.*?)<\/PAGE_TITLE>/.exec(f[26]!)?.[1]);
    if (!url || !title) continue;
    const short = title.replace(SITE_SUFFIX, '');
    if (short.length >= 25) title = short;
    if (title.length < 20 || title.length > 240 || JUNK_TITLE.test(title)) continue;
    const lang = languageOf(f[25]!);
    if (isNoise(title)) continue;
    const readable = lang === 'en' || lang === 'tr';
    const themes = f[8]!;
    // Headline words first where they can be read, then GDELT's themes; the rest is general news.
    const category = (readable ? categorizeStrict(title) : null) ?? themeCategory(themes, readable ? 8 : 4) ?? (readable ? categorize(title, '') : 'general');
    if (category === 'general' && themes.split(';').some((t) => OFF_DESK.test(t.split(',')[0]!))) continue;
    const place = readPlaces(f[10]!, title);
    if (place.countries.length === 0) {
      const home = domainCountry(domain);
      if (!home) continue;
      place.countries.push(home);
    }
    const d = f[1]!;
    const published = Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +d.slice(8, 10), +d.slice(10, 12));
    out.push({
      title, summary: '', url, outlet: domain, kind: outletKind(domain), lang, category, countries: place.countries,
      published: Math.min(published, now), lat: place.lat, lng: place.lng, place: place.name,
    });
  }
  return out;
}

export async function loadBatch(name: string): Promise<Article[]> {
  const { body } = await fetchBytes(BASE + name, { timeoutMs: 60_000, maxBytes: 40_000_000 });
  return parseGkg(unzipSingle(body).toString('utf8'));
}
