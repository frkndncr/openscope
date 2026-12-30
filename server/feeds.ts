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
  f('whitehouse', 'The White House', 'official', 'en', 'https://www.whitehouse.gov/news/', 'https://www.whitehouse.gov/news/feed/', 'politics', 'US'),
  f('dod', 'US Department of Defense', 'official', 'en', 'https://www.defense.gov', 'https://www.defense.gov/DesktopModules/ArticleCS/RSS.ashx?ContentType=1&Site=945&max=10', 'military', 'US'),
  f('ukgov', 'UK Government', 'official', 'en', 'https://www.gov.uk/search/news-and-communications', 'https://www.gov.uk/search/news-and-communications.atom', undefined, 'GB'),
  f('fcdo', 'UK Foreign Office travel advice', 'official', 'en', 'https://www.gov.uk/foreign-travel-advice', 'https://www.gov.uk/foreign-travel-advice.atom'),
  f('kremlin', 'The Kremlin', 'official', 'en', 'http://en.kremlin.ru', 'http://en.kremlin.ru/events/president/news/feed', 'politics', 'RU'),
  f('eu', 'European Commission', 'official', 'en', 'https://ec.europa.eu/commission/presscorner', 'https://ec.europa.eu/commission/presscorner/api/rss?language=en', 'politics'),
  f('icc', 'International Criminal Court', 'official', 'en', 'https://www.icc-cpi.int', 'https://www.icc-cpi.int/rss/news/all', 'politics'),
  f('iaea', 'IAEA', 'official', 'en', 'https://www.iaea.org', 'https://www.iaea.org/feeds/topnews'),
  f('ecdc', 'ECDC', 'official', 'en', 'https://www.ecdc.europa.eu', 'https://www.ecdc.europa.eu/en/taxonomy/term/1310/feed', 'health'),
  f('ncsc', 'UK National Cyber Security Centre', 'official', 'en', 'https://www.ncsc.gov.uk', 'https://www.ncsc.gov.uk/api/1/services/v1/all-rss-feed.xml', 'cyber', 'GB'),
  f('irna', 'IRNA', 'state', 'en', 'https://en.irna.ir', 'https://en.irna.ir/rss', undefined, 'IR'),
  f('euronews', 'Euronews', 'independent', 'en', 'https://www.euronews.com', 'https://www.euronews.com/rss?level=theme&name=news'),
  f('sky', 'Sky News', 'independent', 'en', 'https://news.sky.com', 'https://feeds.skynews.com/feeds/rss/world.xml'),
  f('cna', 'Channel NewsAsia', 'state', 'en', 'https://www.channelnewsasia.com', 'https://www.channelnewsasia.com/rssfeeds/8395986'),
  f('straitstimes', 'The Straits Times', 'independent', 'en', 'https://www.straitstimes.com', 'https://www.straitstimes.com/news/world/rss.xml'),
  f('japantimes', 'The Japan Times', 'independent', 'en', 'https://www.japantimes.co.jp', 'https://www.japantimes.co.jp/feed/'),
  f('moscowtimes', 'The Moscow Times', 'independent', 'en', 'https://www.themoscowtimes.com', 'https://www.themoscowtimes.com/rss/news'),
  f('diplomat', 'The Diplomat', 'independent', 'en', 'https://thediplomat.com', 'https://thediplomat.com/feed/'),
  f('rte', 'RTÉ', 'public', 'en', 'https://www.rte.ie/news', 'https://www.rte.ie/feeds/rss/?index=/news/'),
  f('voa', 'Voice of America', 'state', 'en', 'https://www.voanews.com', 'https://www.voanews.com/api/epiqq'),
  f('hurriyet', 'Hürriyet', 'independent', 'tr', 'https://www.hurriyet.com.tr', 'https://www.hurriyet.com.tr/rss/dunya'),
  f('cumhuriyet', 'Cumhuriyet', 'independent', 'tr', 'https://www.cumhuriyet.com.tr', 'https://www.cumhuriyet.com.tr/rss/son_dakika.xml'),
  f('ntv', 'NTV', 'independent', 'tr', 'https://www.ntv.com.tr', 'https://www.ntv.com.tr/dunya.rss'),
  f('haberturk', 'Habertürk', 'independent', 'tr', 'https://www.haberturk.com', 'https://www.haberturk.com/rss/dunya.xml'),
  f('cnnturk', 'CNN Türk', 'independent', 'tr', 'https://www.cnnturk.com', 'https://www.cnnturk.com/feed/rss/dunya/news'),
  f('euronews-tr', 'Euronews Türkçe', 'independent', 'tr', 'https://tr.euronews.com', 'https://tr.euronews.com/rss?level=theme&name=news'),
];
