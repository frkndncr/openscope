import { createContext, useContext } from 'react';
import type { Category, Lang, OutletKind } from '../server/types.ts';

const en = {
  allCountries: 'All countries',
  country: 'Country',
  search: 'Search',
  searchHint: 'Search news and cameras',
  language: 'Language',
  sources: 'Sources',
  sourcesUp: (up: number, all: number) => `${up} of ${all} sources online`,
  news: 'News',
  cameras: 'Cameras',
  globe: 'Globe',
  subject: 'Subject',
  all: 'All',
  period: 'Period',
  hours: (n: number) => (n === 1 ? 'Last hour' : `Last ${n} hours`),
  sort: 'Sort',
  newest: 'Newest first',
  mostReported: 'Most reported first',
  outlets: (n: number) => `${n} outlets`,
  oneOutlet: 'Only one outlet so far',
  alsoIn: 'Also reported by',
  noNews: 'No stories match. Widen the period or pick another country or subject.',
  stories: (n: number) => (n === 1 ? '1 story' : `${n} stories`),
  cameraCount: (n: number) => (n === 1 ? '1 camera' : `${n.toLocaleString('en')} cameras`),
  noCameras: (c: string) => `No public authority in ${c} publishes an open camera feed that OpenScope can read yet.`,
  noCameraMatch: 'No cameras match your search.',
  showCovered: 'Countries with cameras',
  showMore: 'Show more',
  noPicture: 'No picture right now',
  close: 'Close',
  still: 'Still',
  clip: 'Clip',
  onGlobe: 'Show on globe',
  updates: 'The picture reloads every 15 seconds. The operator decides how often it changes.',
  operator: 'Operator',
  layers: 'Map layers',
  hazards: 'Hazards',
  newsVolume: 'News volume',
  loading: 'Loading…',
  loadError: 'Could not reach the OpenScope server. Retrying automatically.',
  noWebgl: 'The 3D globe needs WebGL, which this browser has turned off. News and cameras still work.',
  sourcesIntro: 'Every item comes straight from one of these publishers. OpenScope groups reports of the same story but does not fact-check them.',
  updated: 'Updated',
  offline: 'Not responding',
  waiting: 'Waiting',
  items: (n: number) => (n === 1 ? '1 item' : `${n.toLocaleString('en')} items`),
  groups: { news: 'News', cameras: 'Camera networks', events: 'Hazards' },
  category: { politics: 'Politics', military: 'Military', intelligence: 'Intelligence', cyber: 'Cyber', health: 'Health', disaster: 'Disaster', economy: 'Economy', general: 'General' } as Record<Category, string>,
  kind: { independent: 'independent', public: 'public broadcaster', state: 'state-funded', official: 'official body' } as Record<OutletKind, string>,
};

const tr: typeof en = {
  allCountries: 'Tüm ülkeler',
  country: 'Ülke',
  search: 'Ara',
  searchHint: 'Haber ve kamera ara',
  language: 'Dil',
  sources: 'Kaynaklar',
  sourcesUp: (up, all) => `${all} kaynağın ${up} tanesi çalışıyor`,
  news: 'Haberler',
  cameras: 'Kameralar',
  globe: 'Dünya',
  subject: 'Konu',
  all: 'Tümü',
  period: 'Zaman',
  hours: (n) => (n === 1 ? 'Son 1 saat' : `Son ${n} saat`),
  sort: 'Sıralama',
  newest: 'Önce en yeni',
  mostReported: 'Önce en çok yazılan',
  outlets: (n) => `${n} yayın`,
  oneOutlet: 'Şimdilik tek yayın',
  alsoIn: 'Bunu yazan diğer yayınlar',
  noNews: 'Eşleşen haber yok. Zaman aralığını genişlet veya başka ülke ya da konu seç.',
  stories: (n) => `${n} haber`,
  cameraCount: (n) => `${n.toLocaleString('tr')} kamera`,
  noCameras: (c) => `${c} için OpenScope'un okuyabildiği, resmi kurumca yayımlanan açık bir kamera ağı henüz yok.`,
  noCameraMatch: 'Aramana uyan kamera yok.',
  showCovered: 'Kamerası olan ülkeler',
  showMore: 'Daha fazla göster',
  noPicture: 'Şu an görüntü yok',
  close: 'Kapat',
  still: 'Fotoğraf',
  clip: 'Video',
  onGlobe: 'Dünyada göster',
  updates: 'Görüntü 15 saniyede bir yeniden yüklenir. Ne sıklıkta değiştiğini işleten kurum belirler.',
  operator: 'İşleten',
  layers: 'Harita katmanları',
  hazards: 'Afetler',
  newsVolume: 'Haber yoğunluğu',
  loading: 'Yükleniyor…',
  loadError: 'OpenScope sunucusuna ulaşılamadı. Otomatik olarak yeniden denenecek.',
  noWebgl: '3D dünya için WebGL gerekiyor, bu tarayıcıda kapalı. Haberler ve kameralar çalışmaya devam eder.',
  sourcesIntro: 'Her içerik doğrudan bu yayıncılardan gelir. OpenScope aynı olayın haberlerini gruplar ama doğruluğunu denetlemez.',
  updated: 'Güncellendi',
  offline: 'Yanıt vermiyor',
  waiting: 'Bekleniyor',
  items: (n) => `${n.toLocaleString('tr')} kayıt`,
  groups: { news: 'Haber', cameras: 'Kamera ağları', events: 'Afetler' },
  category: { politics: 'Siyaset', military: 'Askeri', intelligence: 'İstihbarat', cyber: 'Siber', health: 'Sağlık', disaster: 'Afet', economy: 'Ekonomi', general: 'Genel' },
  kind: { independent: 'bağımsız', public: 'kamu yayıncısı', state: 'devlet destekli', official: 'resmi kurum' },
};

const strings = { en, tr };

export function makeI18n(lang: Lang) {
  const regions = new Intl.DisplayNames([lang], { type: 'region' });
  const relative = new Intl.RelativeTimeFormat(lang, { numeric: 'always', style: 'short' });
  return {
    lang,
    t: strings[lang],
    countryName: (code: string) => regions.of(code) ?? code,
    ago: (iso: string, now = Date.now()) => {
      const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
      if (minutes < 60) return relative.format(-minutes, 'minute');
      if (minutes < 48 * 60) return relative.format(-Math.round(minutes / 60), 'hour');
      return relative.format(-Math.round(minutes / 1440), 'day');
    },
  };
}

export const I18nContext = createContext(makeI18n('en'));
export const useI18n = () => useContext(I18nContext);
