// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { categorize, findCountries } from './classify.ts';
import type { Feed } from './feeds.ts';
import { sniff } from './media.ts';
import { groupStories, parseFeed } from './news.ts';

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

describe('grouping', () => {
  const at = (outlet: string, title: string, n: number) => parseFeed(rss(item(title, `https://x.test/${n}`)), { ...feed, outlet }, now)[0]!;

  it('groups the same story and counts each outlet once', () => {
    const grouped = groupStories([
      at('A', 'Student movement declares victory in Serbia election', 1),
      at('B', 'Serbia student movement declares election victory', 2),
      at('B', 'Student movement declares election victory in Serbia, again', 3),
      at('C', 'Ebola cases rise in Congo', 4),
    ]);
    expect(grouped).toHaveLength(2);
    expect(grouped.find((g) => g.title.includes('Serbia') || g.title.includes('Student'))?.others).toHaveLength(1);
  });
});

it('identifies media by content', () => {
  expect(sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
  expect(sniff(Buffer.from('<html><script>'))).toBeNull();
});
