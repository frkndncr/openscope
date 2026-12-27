/** Shapes shared by the API and the web client. */

export const CATEGORIES = ['politics', 'military', 'intelligence', 'cyber', 'health', 'disaster', 'economy', 'general'] as const;
export type Category = (typeof CATEGORIES)[number];

/** Who pays for the outlet. Shown next to every story so readers can weigh it. */
export const OUTLET_KINDS = ['independent', 'public', 'state', 'official', 'unrated'] as const;
export type OutletKind = (typeof OUTLET_KINDS)[number];
/** Interface languages. Stories can be in any language. */
export type Lang = 'en' | 'tr';

export interface Report {
  outlet: string;
  kind: OutletKind;
  title: string;
  url: string;
  publishedAt: string;
}

export interface Story extends Report {
  id: string;
  summary: string;
  /** BCP 47 code. */
  lang: string;
  category: Category;
  /** ISO 3166-1 alpha-2 codes. */
  countries: string[];
  /** City the story is about, when known. */
  place: string | null;
  outletCount: number;
  /** Up to 25 reports of the same story by other outlets, one per outlet. */
  others: Report[];
}

export interface NewsPage { total: number; counts: Record<Category, number>; stories: Story[] }

export interface StoryPoint {
  id: string;
  title: string;
  url: string;
  outlet: string;
  category: Category;
  place: string | null;
  outlets: number;
  publishedAt: string;
  lat: number;
  lng: number;
}

/** Official travel advice for one country. */
export interface Advisory { level: number; text: string; url: string; updatedAt: string }

export interface Camera {
  id: string;
  name: string;
  area: string | null;
  country: string;
  lat: number;
  lng: number;
  network: string;
  hasImage: boolean;
  /** A short recorded clip, fetched through this server. */
  hasVideo: boolean;
  /** Live HLS video that the browser plays straight from the operator. */
  streamUrl: string | null;
}

export interface WorldEvent {
  id: string;
  title: string;
  kind: string;
  lat: number;
  lng: number;
  at: string;
  url: string;
  source: string;
}

export interface Country {
  code: string;
  name: string;
  lat: number;
  lng: number;
}

export interface SourceStatus {
  id: string;
  name: string;
  group: 'news' | 'cameras' | 'events';
  homepage: string;
  ok: boolean | null;
  items: number;
  /** Last successful fetch. */
  updatedAt: string | null;
  error: string | null;
}

/** When each weather satellite's newest picture was taken, or null when unknown. */
export interface Imagery { meteosat: string | null; clouds: string | null; goesEast: string | null; goesWest: string | null }
