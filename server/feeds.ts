import type { Category, Lang, OutletKind } from './types.ts';

export interface Feed {
  id: string;
  outlet: string;
  kind: OutletKind;
  lang: Lang;
  url: string;
  homepage: string;
  /** Used for specialist feeds, where the subject is known up front. */
  category?: Category;
  /** Assumed for domestic-news feeds when a story names no country. */
  country?: string;
}

const f = (id: string, outlet: string, kind: OutletKind, lang: Lang, homepage: string, url: string, category?: Category, country?: string): Feed => ({
  id, outlet, kind, lang, homepage, url, ...(category && { category }), ...(country && { country }),
});

/** To add an outlet, add a line. The feed must be published by the outlet itself. */
export const FEEDS: Feed[] = [
  f('bbc', 'BBC', 'public', 'en', 'https://www.bbc.co.uk/news', 'https://feeds.bbci.co.uk/news/world/rss.xml'),
  f('bbc-health', 'BBC', 'public', 'en', 'https://www.bbc.co.uk/news/health', 'https://feeds.bbci.co.uk/news/health/rss.xml', 'health'),
  f('bbc-business', 'BBC', 'public', 'en', 'https://www.bbc.co.uk/news/business', 'https://feeds.bbci.co.uk/news/business/rss.xml', 'economy'),
  f('guardian', 'The Guardian', 'independent', 'en', 'https://www.theguardian.com/world', 'https://www.theguardian.com/world/rss'),
  f('npr', 'NPR', 'public', 'en', 'https://www.npr.org', 'https://feeds.npr.org/1004/rss.xml'),
  f('dw', 'Deutsche Welle', 'public', 'en', 'https://www.dw.com', 'https://rss.dw.com/rdf/rss-en-world'),
  f('france24', 'France 24', 'public', 'en', 'https://www.france24.com', 'https://www.france24.com/en/rss'),
  f('aljazeera', 'Al Jazeera', 'state', 'en', 'https://www.aljazeera.com', 'https://www.aljazeera.com/xml/rss/all.xml'),
  f('aa', 'Anadolu Agency', 'state', 'en', 'https://www.aa.com.tr/en', 'https://www.aa.com.tr/en/rss/default?cat=world'),
  f('kyiv', 'Kyiv Independent', 'independent', 'en', 'https://kyivindependent.com', 'https://kyivindependent.com/news-archive/rss/'),
  f('scmp', 'South China Morning Post', 'independent', 'en', 'https://www.scmp.com', 'https://www.scmp.com/rss/91/feed'),
  f('hindu', 'The Hindu', 'independent', 'en', 'https://www.thehindu.com', 'https://www.thehindu.com/news/international/feeder/default.rss'),
  f('cbc', 'CBC', 'public', 'en', 'https://www.cbc.ca/news/world', 'https://www.cbc.ca/webfeed/rss/rss-world'),
  f('africanews', 'Africanews', 'independent', 'en', 'https://www.africanews.com', 'https://www.africanews.com/feed/rss'),
  f('mercopress', 'MercoPress', 'independent', 'en', 'https://en.mercopress.com', 'https://en.mercopress.com/rss/'),
  f('un', 'UN News', 'official', 'en', 'https://news.un.org', 'https://news.un.org/feed/subscribe/en/news/all/rss.xml'),
  f('trt', 'TRT Haber', 'state', 'tr', 'https://www.trthaber.com', 'https://www.trthaber.com/dunya_articles.rss'),
  f('trt-gundem', 'TRT Haber', 'state', 'tr', 'https://www.trthaber.com', 'https://www.trthaber.com/gundem_articles.rss', undefined, 'TR'),
  f('bbc-tr', 'BBC Türkçe', 'public', 'tr', 'https://www.bbc.com/turkce', 'https://feeds.bbci.co.uk/turkce/rss.xml'),
  f('dw-tr', 'DW Türkçe', 'public', 'tr', 'https://www.dw.com/tr', 'https://rss.dw.com/rdf/rss-tur-all'),
  f('defensenews', 'Defense News', 'independent', 'en', 'https://www.defensenews.com', 'https://www.defensenews.com/arc/outboundfeeds/rss/?outputType=xml', 'military'),
  f('twz', 'The War Zone', 'independent', 'en', 'https://www.twz.com', 'https://www.twz.com/feed', 'military'),
  f('usni', 'USNI News', 'independent', 'en', 'https://news.usni.org', 'https://news.usni.org/feed', 'military'),
  f('bellingcat', 'Bellingcat', 'independent', 'en', 'https://www.bellingcat.com', 'https://www.bellingcat.com/feed/', 'intelligence'),
  f('cisa', 'CISA', 'official', 'en', 'https://www.cisa.gov', 'https://www.cisa.gov/cybersecurity-advisories/all.xml', 'cyber'),
  f('hackernews', 'The Hacker News', 'independent', 'en', 'https://thehackernews.com', 'https://feeds.feedburner.com/TheHackersNews', 'cyber'),
  f('who', 'WHO', 'official', 'en', 'https://www.who.int', 'https://www.who.int/rss-feeds/news-english.xml', 'health'),
];
