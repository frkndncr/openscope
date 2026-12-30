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

export interface ShodanService {
  port: number;
  transport: string;
  product: string | null;
  version: string | null;
  cpe: string[];
  banner: string;
}

/** One public host as Shodan last saw it. */
export interface ShodanHost {
  ip: string;
  resolvedFrom: string | null;
  org: string | null;
  isp: string | null;
  os: string | null;
  asn: string | null;
  city: string | null;
  country: string | null;
  countryCode: string | null;
  lat: number | null;
  lng: number | null;
  hostnames: string[];
  domains: string[];
  tags: string[];
  vulns: string[];
  lastUpdate: string | null;
  ports: number[];
  services: ShodanService[];
}

export interface ExposureFacet { value: string; count: number }

/** Country-wide counts of exposed services, from Shodan's free count endpoint. */
export interface Exposure {
  country: string;
  total: number;
  ports: ExposureFacet[];
  products: ExposureFacet[];
  orgs: ExposureFacet[];
  vulns: ExposureFacet[];
}

export interface Box { west: number; south: number; east: number; north: number }

/** One aircraft currently in the air (or just landed), from OpenSky or ADS-B. */
export interface Aircraft {
  id: string;
  callsign: string | null;
  lat: number;
  lng: number;
  heading: number;
  altitude: number | null;
  velocity: number | null;
  country: string | null;
  onGround: boolean;
  source: string;
}
