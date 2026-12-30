import { promises as dns } from 'node:dns';
import { isIPv4 } from 'node:net';
import { asList } from './http.ts';
import type { Exposure, ExposureFacet, ShodanHost, ShodanService } from './types.ts';

/**
 * Shodan host intelligence and exposed-service statistics. The API key stays on
 * the server; the browser only ever talks to this process. The free plan allows
 * host lookups and the count endpoint (facets), but not full search results.
 */
const KEY = process.env.SHODAN_API_KEY ?? '';
const BASE = 'https://api.shodan.io';

export const shodanReady = (): boolean => KEY.length > 0;

/** A bad address or domain from the user, answered with 400 rather than 502. */
export class ShodanInput extends Error {}

const str = (v: unknown): string | null => (v === null || v === undefined || v === '' ? null : String(v));
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

const hostCache = new Map<string, { at: number; value: ShodanHost | null }>();
const exposureCache = new Map<string, { at: number; value: Exposure }>();

/** Public unicast IPv4 only: private, loopback, link-local, CGNAT, and multicast are refused. */
function isPublicIpv4(ip: string): boolean {
  if (!isIPv4(ip)) return false;
  const [a, b] = ip.split('.').map(Number) as [number, number, number, number];
  if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
  if (a === 169 && b === 254) return false;
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 100 && b >= 64 && b <= 127) return false;
  return true;
}

async function toIp(target: string): Promise<{ ip: string; from: string | null }> {
  const t = target.trim();
  if (!t) throw new ShodanInput('Enter an IPv4 address or a domain name.');
  if (isIPv4(t)) return { ip: t, from: null };
  if (!/^(?=.{1,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,}$/i.test(t)) throw new ShodanInput('Enter an IPv4 address or a domain name.');
  const [ip] = await dns.resolve4(t).catch(() => {
    throw new ShodanInput(`Could not resolve ${t}.`);
  });
  if (!ip) throw new ShodanInput(`Could not resolve ${t}.`);
  return { ip, from: t };
}

/** Turns one Shodan host record into the fields the dashboard shows. */
export function normalizeHost(d: any, from: string | null = null): ShodanHost {
  const services: ShodanService[] = asList<any>(d.data)
    .map((s) => ({
      port: Number(s.port),
      transport: String(s.transport ?? 'tcp'),
      product: str(s.product),
      version: str(s.version),
      cpe: asList<string>(s.cpe23 ?? s.cpe).map(String).slice(0, 8),
      banner: String(s.data ?? '').replace(/\u0000/g, '').trim().slice(0, 600),
    }))
    .sort((x, y) => x.port - y.port);
  const vulns = Array.isArray(d.vulns) ? d.vulns.map(String) : d.vulns ? Object.keys(d.vulns) : [];
  return {
    ip: String(d.ip_str ?? ''),
    resolvedFrom: from,
    org: str(d.org), isp: str(d.isp), os: str(d.os), asn: str(d.asn),
    city: str(d.city), country: str(d.country_name), countryCode: str(d.country_code),
    lat: num(d.latitude), lng: num(d.longitude),
    hostnames: asList<string>(d.hostnames).map(String).slice(0, 24),
    domains: asList<string>(d.domains).map(String).slice(0, 24),
    tags: asList<string>(d.tags).map(String).slice(0, 24),
    vulns: vulns.slice(0, 60),
    lastUpdate: str(d.last_update),
    ports: asList<number>(d.ports).map(Number).sort((x, y) => x - y),
    services: services.slice(0, 60),
  };
}

export async function hostLookup(target: string): Promise<ShodanHost | null> {
  const { ip, from } = await toIp(target);
  if (!isPublicIpv4(ip)) throw new ShodanInput('That is a private or reserved address; Shodan only indexes public hosts.');
  const hit = hostCache.get(ip);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.value && { ...hit.value, resolvedFrom: from ?? hit.value.resolvedFrom };

  const res = await fetch(`${BASE}/shodan/host/${ip}?key=${KEY}`, { signal: AbortSignal.timeout(20_000) });
  if (res.status === 404) {
    hostCache.set(ip, { at: Date.now(), value: null });
    return null;
  }
  if (res.status === 401) throw new Error('Shodan rejected the API key.');
  if (!res.ok) throw new Error(`Shodan returned HTTP ${res.status}.`);
  const value = normalizeHost(await res.json(), from);
  hostCache.set(ip, { at: Date.now(), value });
  if (hostCache.size > 500) hostCache.delete(hostCache.keys().next().value!);
  return value;
}

export function parseExposure(country: string, d: any): Exposure {
  const facet = (name: string): ExposureFacet[] =>
    asList<any>(d.facets?.[name]).map((f) => ({ value: String(f.value), count: Number(f.count) }));
  return { country, total: Number(d.total ?? 0), ports: facet('port'), products: facet('product'), orgs: facet('org'), vulns: facet('vuln') };
}

/** How many public hosts Shodan sees in a country, broken down by port, product, org, and known vulnerability. Free, no query credits. */
export async function exposure(country: string): Promise<Exposure> {
  const cc = country.toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) throw new ShodanInput('Pick a country first.');
  const hit = exposureCache.get(cc);
  if (hit && Date.now() - hit.at < 60 * 60_000) return hit.value;

  const facets = encodeURIComponent('port:12,product:10,org:8,vuln:8');
  const res = await fetch(`${BASE}/shodan/host/count?key=${KEY}&query=country:${cc}&facets=${facets}`, { signal: AbortSignal.timeout(20_000) });
  if (res.status === 401) throw new Error('Shodan rejected the API key.');
  if (!res.ok) throw new Error(`Shodan returned HTTP ${res.status}.`);
  const value = parseExposure(cc, await res.json());
  exposureCache.set(cc, { at: Date.now(), value });
  return value;
}
