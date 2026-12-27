import countries from './data/countries.json' with { type: 'json' };
import type { Category, Country, Lang } from './types.ts';

export const COUNTRIES = countries as Country[];

/** Lowercases, strips accents, and folds Turkish dotted/dotless i, so both languages match one way. */
export function fold(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').replace(/[’‘`]/g, "'");
}

/** Demonyms, capitals, regions, and institutions, already folded. */
const ALIASES: Record<string, string> = {
  AE: 'uae|emirates|emirati|dubai|abu dhabi|bae', AF: 'afghan|afghans|kabul|taliban', AL: 'albanian', AM: 'armenian|yerevan|erivan', AR: 'argentine|argentinian|buenos aires',
  AT: 'austrian|vienna|viyana', AU: 'australian|australians|canberra|sydney|melbourne', AZ: 'azerbaijani|baku', BA: 'bosnian|sarajevo|bosnia|bosna', BD: 'bangladeshi|dhaka', BE: 'belgian', BG: 'bulgarian',
  BR: 'brazilian|brasilia|lula', BY: 'belarusian|minsk|lukashenko', CA: 'canadian|canadians|ottawa|toronto', CD: 'dr congo|drc|congo|kinshasa|congolese', CF: 'central african republic', CH: 'swiss', CL: 'chilean',
  CN: 'chinese|beijing|pekin|shanghai|xi jinping', CO: 'colombian|bogota', CU: 'cuban|havana', CY: 'cypriot|nicosia', CZ: 'czech|prague|czechia', DE: 'german|germans|berlin|alman', DK: 'danish|copenhagen',
  EG: 'egyptian|cairo|kahire', ES: 'spanish|madrid|barcelona|catalan', ET: 'ethiopian|addis ababa|tigray', FI: 'finnish|helsinki', FR: 'french|paris|macron|fransiz',
  GB: 'uk|britain|british|england|scotland|wales|london|londra|ingiltere|ingiliz|downing street|northern ireland', GE: 'georgian|tbilisi', GR: 'greek|athens|yunan|atina', HK: 'hong kong', HT: 'haitian|port-au-prince', HU: 'hungarian|budapest|orban',
  ID: 'indonesian|jakarta', IE: 'irish|dublin', IL: "israeli|israelis|tel aviv|idf|knesset|netanyahu|mossad", IN: 'indian|new delhi|delhi|mumbai|modi', IQ: 'iraqi|baghdad|bagdat', IR: 'iranian|iranians|tehran|tahran|irgc|hormuz|hurmuz|khamenei', IS: 'icelandic|reykjavik',
  IT: 'italian|rome|milan|meloni|italyan', JO: 'jordanian|amman', JP: 'japanese|tokyo|japon', KE: 'kenyan|nairobi', KH: 'cambodian', KP: 'north korea|north korean|pyongyang|kim jong un|kuzey kore', KR: 'south korea|south korean|seoul|guney kore',
  KZ: 'kazakh|astana', LB: 'lebanese|beirut|hezbollah|hizbullah|beyrut', LK: 'sri lankan', LY: 'libyan|tripoli|benghazi', MA: 'moroccan', MD: 'moldovan|transnistria', MM: 'burma|rohingya', MX: 'mexican|mexico city', MY: 'malaysian',
  NG: 'nigerian|abuja|lagos|boko haram', NL: 'dutch|netherlands|amsterdam|the hague|hollanda', NO: 'norwegian|oslo', NP: 'nepali|kathmandu', NZ: 'new zealander|auckland|wellington', PE: 'peruvian', PH: 'filipino|manila', PK: 'pakistani|islamabad|karachi',
  PL: 'polish|warsaw|varsova', PS: 'palestinian|palestinians|gaza|west bank|hamas|gazze|filistin|bati seria', PT: 'portuguese|lisbon', QA: 'qatari|doha', RO: 'romanian|bucharest', RS: 'serbian|belgrade', RU: 'russian|russians|moscow|kremlin|putin|moskova|kremlin|rus',
  SA: 'saudi|riyadh|saudis|suudi', SD: 'sudanese|khartoum|darfur|hartum', SE: 'swedish|stockholm', SO: 'somali|mogadishu|al-shabaab', SS: 'south sudanese', SY: 'syrian|syrians|damascus|aleppo|suriyeli|sam', TH: 'thai|bangkok', TN: 'tunisian',
  TR: 'turkey|turkish|turkiye|ankara|istanbul|erdogan|izmir', TW: 'taiwanese|taipei', UA: 'ukrainian|ukrainians|kyiv|kiev|zelensky|zelenskyy|zelenskiy|kharkiv|odesa|donetsk', UG: 'ugandan',
  US: 'u.s.|usa|american|americans|washington|white house|pentagon|trump|congress|california|texas|florida|new york|nato us|abd|amerikan|beyaz saray', VE: 'venezuelan|caracas|maduro', VN: 'vietnamese|hanoi', XK: 'kosovar|pristina', YE: 'yemeni|sanaa|houthi|houthis|husi|husiler', ZA: 'south african|johannesburg|cape town', ZW: 'zimbabwean|harare',
};

/** Words that are common nouns in one language but country names in the other. */
const AMBIGUOUS: Record<Lang, Set<string>> = { tr: new Set(['mali', 'cin', 'sam', 'rus']), en: new Set(['sam', 'rus', 'bae', 'abd']) };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function buildMatcher(lang: Lang) {
  const names = new Map<string, string>();
  const display = new Intl.DisplayNames([lang], { type: 'region' });
  for (const { code, name } of COUNTRIES) {
    for (const label of [name, display.of(code) ?? name]) {
      const key = fold(label);
      if (!AMBIGUOUS[lang].has(key)) names.set(key, code);
    }
  }
  for (const [code, list] of Object.entries(ALIASES)) {
    for (const key of list.split('|')) if (!AMBIGUOUS[lang].has(key)) names.set(key, code);
  }
  if (lang === 'tr') names.set('cin', 'CN');
  // Longest first, so "south sudan" wins over "sudan".
  const keys = [...names.keys()].sort((a, b) => b.length - a.length).map(escape);
  return { names, pattern: new RegExp(`(?<![\\p{L}\\p{N}])(?:${keys.join('|')})(?![\\p{L}\\p{N}])`, 'gu') };
}

const matchers = { en: buildMatcher('en'), tr: buildMatcher('tr') };

function countriesIn(text: string, lang: Lang): string[] {
  const { names, pattern } = matchers[lang];
  const found = new Set([...fold(text).matchAll(pattern)].map((m) => names.get(m[0])!));
  // "US" only counts in capitals; lowercase it is a pronoun.
  if (/(?<![\p{L}\p{N}])US(?![\p{L}\p{N}])/u.test(text)) found.add('US');
  return [...found];
}

/** Countries named in the headline, or in the summary when the headline names none. */
export function findCountries(title: string, summary: string, lang: Lang): string[] {
  const inTitle = countriesIn(title, lang);
  return (inTitle.length > 0 ? inTitle : countriesIn(summary, lang)).slice(0, 4);
}

/** Folded word stems. A trailing $ means whole word only. */
const STEMS: Record<Exclude<Category, 'general'>, string> = {
  military:
    'military|army$|navy$|naval|air force|troops|soldier|missile|airstrike|air strike|strike kills|strikes on|drone|warship|warplane|fighter jet|artillery|ceasefire|frontline|front line|offensive$|bombard|bombing|shelling|invasion|nato$|weapon|munition|tank$|tanks$|submarine|defence minist|defense minist|militant|rebels|houthi|hezbollah|hamas$|war$|asker|ordu|fuze|iha$|siha$|saldiri|savas|ateskes|donanma|muhimmat|bombardiman|teror',
  intelligence:
    'intelligence$|intelligence agenc|spy$|spies$|spying|espionage|cia$|mi6$|mi5$|fsb$|gru$|mossad|covert|surveillance|counterintelligence|osint|classified|double agent|sabotage|istihbarat|casus|ajan$|mit$ |gizli belge|sabotaj',
  cyber: 'cyber|hacker|hacked|hacking|malware|ransomware|phishing|data breach|vulnerabilit|zero-day|botnet|ddos|siber|fidye yazilim|veri sizinti',
  health:
    'health|disease|outbreak|virus|vaccin|epidemic|pandemic|hospital|ebola|cholera|measles|mpox|influenza|flu$|malaria|cancer|medicine|doctors|saglik|hasta|muayene|salgin|asi$|virusu|kanser',
  disaster:
    'earthquake|quake|tsunami|flood|hurricane|typhoon|cyclone|wildfire|volcan|eruption|landslide|tornado|storm$|heatwave|drought|avalanche|deprem|sel$|kasirga|firtina|yangin|heyelan|cig$|volkan|kuraklik',
  economy:
    'economy|economic|inflation|interest rate|central bank|stock market|stocks|tariff|trade deal|trade war|gdp$|oil price|recession|currency|budget|bankrupt|ekonomi|enflasyon|faiz|merkez bankasi|borsa|gumruk vergi|petrol fiyat|dolar$|butce',
  politics:
    'election|president|prime minister|parliament|minister|government|senate|congress|vote$|votes$|voters|referendum|sanction|diplomat|summit|treaty|coup$|opposition|protest|court|embassy|foreign policy|legislation|secim|cumhurbaskan|basbakan|meclis|bakan|hukumet|yaptirim|diplomasi|zirve|muhalefet|darbe|mahkeme|buyukelci',
};

const stemPatterns = Object.entries(STEMS).map(([category, stems]) => {
  const parts = stems.split('|').map((s) => {
    const stem = s.trim();
    return stem.endsWith('$') ? `${escape(stem.slice(0, -1))}(?![\\p{L}\\p{N}])` : escape(stem);
  });
  return [category as Category, new RegExp(`(?<![\\p{L}\\p{N}])(?:${parts.join('|')})`, 'gu')] as const;
});

/** Category from the headline alone, or null when nothing matches. */
export function categorizeStrict(title: string): Category | null {
  const category = categorize(title, '');
  return category === 'general' ? null : category;
}

/** Phrases that contain a category word but mean something else. Already folded. */
const MISLEADING = /artificial intelligence|yapay zeka|emotional intelligence|heart attack|kalp krizi|(?:bicakli|silahli|kopek|cinsel|satirli|sopali) saldiri\w*|star wars|price war|cold war era|trade war|word war/gu;

/** Entertainment, sport, and lifestyle, which world-press feeds are full of. */
const NOISE = /\b(?:film|films|movie|movies|soap star|sitcom|netflix|box office|celebrity|actor|actress|album|playlist|quiz|recipe|horoscope|zodiac|quarterback|touchdown|nfl|nba|nhl|mlb|premier league|champions league|striker|goalkeeper|head coach|season finale|episode|trailer|gift guide|best deals|video game|xbox|playstation|dizi|dizisi|filmi|burc|magazin|super lig|badminton|cricket|rugby|tennis|basketball|volleyball|world cup|championship|grand prix|futbol|galatasaray|fenerbahce|besiktas|trabzonspor|survivor)\b/u;

/** Court summonses and tender notices that Turkish papers are paid to print. */
const NOTICE = /^t\.? ?c\.? |\b(?:icra dairesi|(?:hukuk|ceza|kadastro|is) mahkemesi)$/;

export const isNoise = (title: string) => NOISE.test(fold(title)) || NOTICE.test(fold(title).trim());

/** Highest-scoring category: a headline hit counts three times a summary hit. */
export function categorize(title: string, summary: string, fallback: Category = 'general'): Category {
  const head = fold(title).replace(MISLEADING, ' ');
  const body = fold(summary).replace(MISLEADING, ' ');
  let best = fallback;
  let bestScore = 0;
  for (const [category, pattern] of stemPatterns) {
    const score = 3 * new Set(head.match(pattern)).size + new Set(body.match(pattern)).size;
    if (score > bestScore) [best, bestScore] = [category, score];
  }
  return best;
}
