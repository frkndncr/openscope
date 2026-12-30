// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { categorize, findCountries } from './classify.ts';
import type { Feed } from './feeds.ts';
import { openDb } from './db.ts';
import { checked, readDefaultTime } from './imagery.ts';
import { batchNames, domainCountry, parseGkg, readPlaces } from './gdelt.ts';
import { isPlaceholder, sniff } from './media.ts';
import { NewsStore, parseFeed, type NewsQuery } from './news.ts';
import { expose } from '../src/map/sentinel.ts';
import { parseAdsb, parseOpenSky } from './flights.ts';
import { normalizeHost, parseExposure } from './shodan.ts';
import { project, unproject, utm } from '../shared/geo.ts';

const feed: Feed = { id: 'x', outlet: 'X', kind: 'public', lang: 'en', homepage: 'https://x.test', url: 'https://x.test/rss' };
const now = Date.parse('2026-12-27T12:00:00Z');
const rss = (items: string) => `<?xml version="1.0"?><rss version="2.0"><channel>${items}</channel></rss>`;
const item = (title: string, link: string, date = 'Sun, 27 Dec 2026 11:00:00 GMT', desc = '') =>
  `<item><title>${title}</title><link>${link}</link><description>${desc}</description><pubDate>${date}</pubDate></item>`;

describe('country detection', () => {
  it.each([
    ['Sudan declares Ethiopia an aggressor', 'en', ['SD', 'ET']],
    ['South Sudan talks resume', 'en', ['SS']],
    ['Nigeria floods worsen', 'en', ['NG']],
    ['They told us to leave', 'en', []],
    ['US sends envoy', 'en', ['US']],
    ["İran'dan açıklama", 'tr', ['IR']],
    ['Çin ve ABD anlaştı', 'tr', ['CN', 'US']],
    ['Mali destek paketi', 'tr', []],
  ] as const)('%s', (title, lang, expected) => {
    expect(findCountries(title, '', lang).sort()).toEqual([...expected].sort());
  });

  it('uses the summary only when the headline names no country', () => {
    expect(findCountries('Leaders meet', 'Talks in Paris', 'en')).toEqual(['FR']);
    expect(findCountries('Japan votes', 'Talks in Paris', 'en')).toEqual(['JP']);
  });
});

describe('categories', () => {
  it.each([
    ['Missile strike hits air force base', 'military'],
    ['Former spy charged with espionage', 'intelligence'],
    ['Ransomware gang hits ports', 'cyber'],
    ['Ebola outbreak spreads', 'health'],
    ['Magnitude 7 earthquake strikes', 'disaster'],
    ['Cumhurbaşkanı seçim tarihini açıkladı', 'politics'],
    ['Sağlık Bakanlığı salgın uyarısı yaptı', 'health'],
    ['Lost dog finds a home', 'general'],
    ["Niğde'de bıçaklı saldırı: baba öldü", 'general'],
    ['Artificial intelligence startup opens office', 'general'],
  ])('%s', (title, expected) => expect(categorize(title, '')).toBe(expected));
});

describe('feed parsing', () => {
  it('strips markup and decodes entities', () => {
    const [story] = parseFeed(rss(item('A &amp;amp; B', 'https://x.test/1', undefined, '&lt;p&gt;Hi &lt;b&gt;there&lt;/b&gt;&lt;/p&gt;')), feed, now);
    expect(story).toMatchObject({ title: 'A & B', summary: 'Hi there' });
  });

  it('drops old, undated, future, and unsafe items', () => {
    const items = [
      item('old', 'https://x.test/1', 'Sun, 20 Dec 2026 11:00:00 GMT'), item('undated', 'https://x.test/2', ''),
      item('future', 'https://x.test/3', 'Mon, 28 Dec 2026 11:00:00 GMT'), item('unsafe', 'javascript:alert(1)'),
    ];
    expect(parseFeed(rss(items.join('')), feed, now)).toEqual([]);
  });

  it('reads Atom', () => {
    const atom = '<feed><entry><title>T</title><link rel="alternate" href="https://x.test/a"/><updated>2026-12-27T11:00:00Z</updated></entry></feed>';
    expect(parseFeed(atom, feed, now)[0]?.url).toBe('https://x.test/a');
  });
});

describe('news store', () => {
  const at = (outlet: string, title: string, n: number, date?: string) => parseFeed(rss(item(title, `https://x.test/${n}`, date)), { ...feed, outlet }, now)[0]!;
  const query: NewsQuery = { hours: 24, sort: 'reported', limit: 10, offset: 0 };
  const articles = [
    at('A', 'Student movement declares victory in Serbia election', 1),
    at('B', 'Serbia student movement declares election victory', 2),
    at('B', 'Student movement declares election victory in Serbia, again', 3),
    at('C', 'Ebola cases rise in Congo', 4),
  ];

  it('groups the same story, counts each outlet once, and ignores repeats', () => {
    const store = new NewsStore(openDb(':memory:'), now);
    expect(store.add(articles)).toBe(4);
    expect(store.add(articles)).toBe(0);
    const { total, counts, stories } = store.search(query, now);
    expect(total).toBe(2);
    expect(counts).toMatchObject({ politics: 1, health: 1 });
    expect(stories[0]).toMatchObject({ outletCount: 2, countries: ['RS'] });
    expect(stories[0]!.others.map((o) => o.outlet)).toEqual(['B']);
  });

  it('filters by country, subject, and text', () => {
    const store = new NewsStore(openDb(':memory:'), now);
    store.add(articles);
    const titles = (q: Partial<NewsQuery>) => store.search({ ...query, ...q }, now).stories.map((s) => s.title);
    expect(titles({ country: 'CD' })).toEqual(['Ebola cases rise in Congo']);
    expect(titles({ category: 'politics' })).toHaveLength(1);
    expect(titles({ q: 'EBOLA congo' })).toHaveLength(1);
    expect(titles({ q: "'; DROP TABLE stories" })).toEqual([]);
  });

  it('keeps grouping after a restart, and forgets old stories', () => {
    const db = openDb(':memory:');
    new NewsStore(db, now).add(articles.slice(0, 1));
    const store = new NewsStore(db, now);
    store.add(articles.slice(1, 2));
    expect(store.search(query, now).total).toBe(1);
    store.prune(now + 8 * 24 * 3600_000);
    expect(store.size()).toBe(0);
  });
});

describe('GDELT', () => {
  const place = '4#Kyiv, Kyyiv, Misto, Ukraine#UP#UP12##50.4333#30.5167#-1044367#90';
  const line = (title: string, themes = '') => {
    const f = Array<string>(27).fill('');
    Object.assign(f, { 1: '20261227110000', 2: '1', 3: 'example.com', 4: 'https://example.com/a', 8: themes, 10: `${place};${place}`, 26: `<PAGE_TITLE>${title}</PAGE_TITLE>` });
    return f.join('\t');
  };

  it('lists quarter-hour batches', () => {
    expect(batchNames(Date.parse('2026-12-27T00:07:00Z'), 2)).toEqual([
      '20261227000000.gkg.csv.zip', '20261227000000.translation.gkg.csv.zip', '20261226234500.gkg.csv.zip', '20261226234500.translation.gkg.csv.zip',
    ]);
  });

  it('places a story in the city it is about', () => {
    expect(parseGkg(line('Missile strike hits power station overnight | Example'), now)).toMatchObject([
      { title: 'Missile strike hits power station overnight', category: 'military', countries: ['UA'], place: 'Kyiv', lat: 50.4333, lang: 'en', published: Date.parse('2026-12-27T11:00:00Z') },
    ]);
  });

  it('drops sport, showbiz, and broken rows', () => {
    expect(parseGkg([line('Striker scores twice as the team wins again'), line('War film tops the box office this weekend'), 'x\ty'].join('\n'), now)).toEqual([]);
  });

  it('does not place a story in a city mentioned once', () => {
    expect(readPlaces(place, 'Talks resume')).toMatchObject({ countries: ['UA'], lat: null });
    expect(readPlaces(place, 'Talks resume in Kyiv')).toMatchObject({ name: 'Kyiv' });
  });
});

describe('live satellite pictures', () => {
  it('reads the newest time and refuses stale ones', () => {
    const recent = new Date(Math.floor(Date.now() / 600_000) * 600_000 - 1800_000).toISOString().replace('.000Z', 'Z');
    expect(readDefaultTime(`<Dimension name="elevation" default="0"/><Dimension name="time" default="${recent}" units="ISO8601">`)).toBe(recent);
    expect(readDefaultTime('<x/>')).toBeNull();
    expect(checked('2026-12-20T00:00:00Z', now)).toBeNull();
  });
});

describe('map projection', () => {
  it.each([[41.01, 28.98, 32635], [-33.87, 151.21, 32756]])('round-trips %f, %f', (lat, lng, epsg) => {
    const zone = utm(epsg);
    const [backLng, backLat] = unproject(...project(lng, lat, zone), zone);
    expect(backLng).toBeCloseTo(lng, 5);
    expect(backLat).toBeCloseTo(lat, 5);
  });
});

it('identifies media by content', () => {
  expect(sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
  expect(sniff(Buffer.from('<html><script>'))).toBeNull();
});

it('treats one picture from two cameras as an off-air card', () => {
  const card = Buffer.from('card');
  expect(isPlaceholder('a', card)).toBe(false);
  expect(isPlaceholder('a', card)).toBe(false);
  expect(isPlaceholder('b', card)).toBe(true);
});

it('exposes raw satellite bands evenly and leaves gaps transparent', () => {
  const ramp = Array.from({ length: 2300 }, (_, i) => (i === 0 ? 0 : 1000 + i));
  const out = expose([ramp, ramp, ramp]);
  expect(out[3]).toBe(0);
  expect(out[4 * 1 + 3]).toBe(255);
  expect(out[4 * 1200]).toBeGreaterThan(out[4 * 400]!);
  expect(out[4 * 2299]).toBe(255);
});

describe('Shodan intelligence', () => {
  it('normalizes a host record and keeps ports in order', () => {
    const host = normalizeHost({
      ip_str: '1.2.3.4', org: 'ACME', country_name: 'Testland', country_code: 'TL', latitude: 1, longitude: 2,
      ports: [443, 22], hostnames: ['a.test'], vulns: { 'CVE-2021-1': {} },
      data: [{ port: 22, transport: 'tcp', product: 'OpenSSH', version: '8.9', data: 'SSH-2.0\u0000' }, { port: 443, transport: 'tcp', data: 'x' }],
    }, 'a.test');
    expect(host).toMatchObject({ ip: '1.2.3.4', org: 'ACME', countryCode: 'TL', resolvedFrom: 'a.test', ports: [22, 443], vulns: ['CVE-2021-1'] });
    expect(host.services[0]).toMatchObject({ port: 22, product: 'OpenSSH', banner: 'SSH-2.0' });
  });

  it('reads exposure facets as strings with counts', () => {
    const e = parseExposure('TR', { total: 100, facets: { port: [{ value: 443, count: 60 }], product: [{ value: 'nginx', count: 30 }] } });
    expect(e).toMatchObject({ country: 'TR', total: 100 });
    expect(e.ports[0]).toEqual({ value: '443', count: 60 });
    expect(e.vulns).toEqual([]);
  });
});

describe('flights', () => {
  it('reads OpenSky states and drops ones without a position', () => {
    const list = parseOpenSky({ states: [['abc', 'THY1  ', 'Turkey', 0, 0, 29, 41, 1000, false, 200, 90, 0, null, 1100, '', false, 0], ['x', '', null, 0, 0, null, null]] });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'abc', callsign: 'THY1', lat: 41, lng: 29, heading: 90, onGround: false, source: 'OpenSky Network' });
  });

  it('reads ADS-B feet and knots into metres and metres per second', () => {
    const [a] = parseAdsb({ ac: [{ hex: 'def', flight: 'DLH9 ', lat: 40, lon: 28, track: 180, alt_baro: 35000, gs: 450 }] });
    expect(a).toMatchObject({ id: 'def', callsign: 'DLH9', lat: 40, lng: 28, heading: 180 });
    expect(Math.round(a!.altitude!)).toBe(10668);
    expect(Math.round(a!.velocity!)).toBe(231);
  });
});

describe('site country', () => {
  it('reads country domains and skips ones sold worldwide', () => {
    expect(domainCountry('hurriyet.com.tr')).toBe('TR');
    expect(domainCountry('bbc.co.uk')).toBe('GB');
    expect(domainCountry('spiegel.de')).toBe('DE');
    expect(domainCountry('example.io')).toBeNull();
    expect(domainCountry('reuters.com')).toBeNull();
  });
});

describe('keyword search text', () => {
  it('matches terms from the start of a word only', async () => {
    const { searchable, searchKey, highlight } = await import('../shared/text.ts');
    const text = searchable('Kim calls US “tiranic”; İran’ın nükleer programı');
    expect(text.includes(searchKey('iran'))).toBe(true);
    expect(text.includes(searchKey('ranic'))).toBe(false);
    expect(text.includes(searchKey('"nukleer programi"'))).toBe(true);
    expect(highlight('tiranic Iran', ['iran']).filter((s) => s.hit).map((s) => s.text)).toEqual(['Iran']);
  });
});
