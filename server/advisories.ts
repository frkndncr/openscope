import { COUNTRIES, fold } from './classify.ts';
import { asList, cleanText, fetchText, parseXml, safeUrl } from './http.ts';
import type { Advisory } from './types.ts';

const names = new Map(COUNTRIES.flatMap((c) => [[fold(c.name), c.code] as const]));
const EXTRA: Record<string, string> = { burma: 'MM', "cote d'ivoire": 'CI', 'north korea': 'KP', 'south korea': 'KR', russia: 'RU', laos: 'LA', 'the gambia': 'GM', 'the bahamas': 'BS', 'the kyrgyz republic': 'KG', turkey: 'TR', turkiye: 'TR', "israel, the west bank and gaza": 'IL', 'mainland china': 'CN', 'democratic republic of the congo': 'CD', 'republic of the congo': 'CG', czechia: 'CZ', eswatini: 'SZ', macau: 'MO', 'timor-leste': 'TL' };

/** US State Department travel advisories, keyed by country. */
export function parseAdvisories(text: string): Record<string, Advisory> {
  const out: Record<string, Advisory> = {};
  for (const item of asList<any>(parseXml(text).rss?.channel?.item)) {
    const match = /^(.*?)\s*-\s*Level (\d):?\s*(.*)$/.exec(cleanText(item.title));
    const url = safeUrl(cleanText(item.link));
    const time = Date.parse(cleanText(item.pubDate));
    if (!match || !url) continue;
    const name = fold(match[1]!).replace(/ travel advisory$/, '');
    const code = EXTRA[name] ?? names.get(name);
    if (code) out[code] = { level: Number(match[2]), text: match[3]!, url, updatedAt: new Date(Number.isNaN(time) ? 0 : time).toISOString() };
  }
  return out;
}

export const loadAdvisories = async () => parseAdvisories(await fetchText('https://travel.state.gov/_res/rss/TAsTWs.xml'));
