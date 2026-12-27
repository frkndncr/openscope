/** Shapes shared by the API and the web client. */

export const CATEGORIES = ['politics', 'military', 'intelligence', 'cyber', 'health', 'disaster', 'economy', 'general'] as const;
export type Category = (typeof CATEGORIES)[number];

/** Who pays for the outlet. Shown next to every story so readers can weigh it. */
export type OutletKind = 'independent' | 'public' | 'state' | 'official';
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
  lang: Lang;
  category: Category;
  /** ISO 3166-1 alpha-2 codes. */
  countries: string[];
  /** Reports of the same story by other outlets, one per outlet. */
  others: Report[];
}

export interface Camera {
  id: string;
  name: string;
  area: string | null;
  country: string;
  lat: number;
  lng: number;
  network: string;
  hasVideo: boolean;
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
