import { useState, type FormEvent, type ReactNode } from 'react';
import type { Exposure, ExposureFacet, ShodanHost } from '../../server/types.ts';
import { useI18n } from '../i18n';
import { useFetch } from '../lib';

type Lookup =
  | { state: 'idle' }
  | { state: 'loading'; target: string }
  | { state: 'done'; host: ShodanHost }
  | { state: 'none'; target: string }
  | { state: 'error'; message: string };

const CVE = /^CVE-\d{4}-\d{4,}$/i;
const nvd = (id: string) => `https://nvd.nist.gov/vuln/detail/${encodeURIComponent(id.toUpperCase())}`;

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="fact"><dt>{label}</dt><dd>{children}</dd></div>;
}

/** Shodan's times have no zone; they are UTC. */
const seen = (iso: string, lang: string) => {
  const at = Date.parse(`${iso.slice(0, 19)}Z`);
  return Number.isNaN(at) ? iso : new Date(at).toLocaleString(lang, { dateStyle: 'medium', timeStyle: 'short' });
};

function HostCard({ host, onLocate }: { host: ShodanHost; onLocate: () => void }) {
  const { t, lang, countryName } = useI18n();
  const place = [host.city, host.countryCode ? countryName(host.countryCode) : host.country].filter(Boolean).join(', ');
  const names = [...new Set([...host.hostnames, ...host.domains])];
  return (
    <article className="host" aria-labelledby="host-ip">
      <header className="host__head">
        <div>
          <h3 id="host-ip" className="mono">{host.ip}</h3>
          {host.resolvedFrom && <p>{t.resolved(host.resolvedFrom)}</p>}
        </div>
        {host.lat !== null && host.lng !== null && <button type="button" className="btn" onClick={onLocate}>{t.onGlobe}</button>}
      </header>
      <dl className="facts">
        {host.org && <Fact label={t.owner}>{host.org}</Fact>}
        {(host.isp || host.asn) && <Fact label={t.network}>{host.isp}{host.asn && <span className="mono"> {host.asn}</span>}</Fact>}
        {place && <Fact label={t.location}>{place}{host.lat !== null && host.lng !== null && <span className="mono coords"> {host.lat.toFixed(3)}, {host.lng.toFixed(3)}</span>}</Fact>}
        {host.os && <Fact label="OS">{host.os}</Fact>}
        {host.lastUpdate && <Fact label={t.lastSeen}>{seen(host.lastUpdate, lang)}</Fact>}
      </dl>

      {host.vulns.length > 0 && (
        <section className="host__block" aria-label={t.vulns}>
          <h4>{t.vulns} <span>{host.vulns.length.toLocaleString(lang)}</span></h4>
          <ul className="chips">
            {host.vulns.map((v) => (
              <li key={v}>{CVE.test(v)
                ? <a className="chip chip--alert mono" href={nvd(v)} target="_blank" rel="noopener noreferrer">{v.toUpperCase()}</a>
                : <span className="chip chip--alert mono">{v}</span>}</li>
            ))}
          </ul>
        </section>
      )}

      {host.ports.length > 0 && (
        <section className="host__block" aria-label={t.openPorts}>
          <h4>{t.openPorts} <span>{host.ports.length.toLocaleString(lang)}</span></h4>
          <ul className="chips">{host.ports.map((p) => <li key={p}><span className="chip chip--port mono">{p}</span></li>)}</ul>
        </section>
      )}

      {host.services.length > 0 && (
        <section className="host__block" aria-label={t.services}>
          <h4>{t.services}</h4>
          <ul className="services">
            {host.services.map((s, i) => (
              <li key={`${s.port}-${s.transport}-${i}`}>
                <p className="service__line">
                  <span className="mono service__port">{s.port}/{s.transport}</span>
                  <span className="service__product">{[s.product, s.version].filter(Boolean).join(' ') || '—'}</span>
                </p>
                {s.banner && (
                  <details className="service__banner">
                    <summary>{t.showBanner}</summary>
                    <pre>{s.banner}</pre>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {(names.length > 0 || host.tags.length > 0) && (
        <section className="host__block" aria-label={t.hostnames}>
          {names.length > 0 && <><h4>{t.hostnames}</h4><ul className="chips">{names.map((n) => <li key={n}><span className="chip mono">{n}</span></li>)}</ul></>}
          {host.tags.length > 0 && <><h4>{t.tags}</h4><ul className="chips">{host.tags.map((n) => <li key={n}><span className="chip">{n}</span></li>)}</ul></>}
        </section>
      )}
    </article>
  );
}

/**
 * One ranked list, drawn as a bar table: one hue for every bar (the length is the
 * value), the number in its own column in the text colour, and the whole row as
 * the hover target. The list itself is the table view.
 */
function Facets({ title, items, mono, link }: { title: string; items: ExposureFacet[]; mono?: boolean; link?: (v: string) => string | null }) {
  const { lang } = useI18n();
  if (items.length === 0) return null;
  const max = Math.max(...items.map((i) => i.count));
  return (
    <div className="facets">
      <h4>{title}</h4>
      <ol>
        {items.map((item) => {
          const href = link?.(item.value) ?? null;
          const label = href ? <a href={href} target="_blank" rel="noopener noreferrer">{item.value}</a> : item.value;
          return (
            <li key={item.value} title={`${item.value}: ${item.count.toLocaleString(lang)}`}>
              <span className={mono ? 'facet__label mono' : 'facet__label'}>{label}</span>
              <span className="facet__bar" aria-hidden="true"><i style={{ width: `${Math.max(2, (item.count / max) * 100)}%` }} /></span>
              <span className="facet__value">{item.count.toLocaleString(lang)}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function ExposureBlock({ country }: { country: string | null }) {
  const { t, lang, countryName } = useI18n();
  const { data, error, loading } = useFetch<Exposure>(country ? `/api/shodan/exposure?country=${country}` : null);
  if (!country) return <p className="tool__note">{t.exposurePick}</p>;
  if (loading) return <p className="tool__note">{t.exposureLoading}</p>;
  if (error) return <p className="empty empty--alert">{error}</p>;
  if (!data) return null;
  return (
    <section className="exposure" aria-labelledby="exposure-title">
      <h3 id="exposure-title">{t.exposureTitle(countryName(country))}</h3>
      <p className="exposure__total">{t.exposureTotal(data.total.toLocaleString(lang))}</p>
      <Facets title={t.topPorts} items={data.ports} mono />
      <Facets title={t.topProducts} items={data.products} />
      <Facets title={t.topOrgs} items={data.orgs} />
      <Facets title={t.topVulns} items={data.vulns} mono link={(v) => (CVE.test(v) ? nvd(v) : null)} />
    </section>
  );
}

interface Props { enabled: boolean | null; country: string | null; onHost: (host: ShodanHost) => void; onLocate: (host: ShodanHost) => void }

export function IntelPanel({ enabled, country, onHost, onLocate }: Props) {
  const { t } = useI18n();
  const [input, setInput] = useState('');
  const [lookup, setLookup] = useState<Lookup>({ state: 'idle' });
  const [history, setHistory] = useState<string[]>([]);

  const run = async (raw: string) => {
    const target = raw.trim();
    if (!target) return;
    setInput(target);
    setLookup({ state: 'loading', target });
    try {
      const res = await fetch(`/api/shodan/host?q=${encodeURIComponent(target)}`);
      const body = await res.json().catch(() => ({}));
      if (res.status === 404) return setLookup({ state: 'none', target });
      if (!res.ok) return setLookup({ state: 'error', message: typeof body.error === 'string' ? body.error : `HTTP ${res.status}` });
      const host = body as ShodanHost;
      setLookup({ state: 'done', host });
      setHistory((h) => [target, ...h.filter((x) => x !== target)].slice(0, 6));
      onHost(host);
    } catch {
      setLookup({ state: 'error', message: t.loadError });
    }
  };
  const submit = (e: FormEvent) => { e.preventDefault(); void run(input); };

  if (enabled === false) return <div className="tool"><p className="tool__note">{t.intelOff}</p></div>;

  return (
    <div className="tool">
      <form className="recon" role="search" onSubmit={submit}>
        <label className="field">
          <span className="sr-only">{t.intelHint}</span>
          <input className="mono" value={input} placeholder={t.intelHint} spellCheck={false} autoComplete="off" autoCapitalize="off"
            onChange={(e) => setInput(e.target.value)} />
        </label>
        <button type="submit" className="btn btn--primary" disabled={lookup.state === 'loading' || !input.trim()}>
          {lookup.state === 'loading' ? t.lookingUp : t.lookup}
        </button>
      </form>
      {history.length > 0 && (
        <div className="recent">
          <span>{t.recent}</span>
          {history.map((h) => <button key={h} type="button" className="chip mono" onClick={() => void run(h)}>{h}</button>)}
        </div>
      )}
      <div className="panel__scroll">
        {lookup.state === 'idle' && <p className="tool__note">{t.intelIntro}</p>}
        {lookup.state === 'none' && <p className="empty">{t.noHost}</p>}
        {lookup.state === 'error' && <p className="empty empty--alert" role="alert">{lookup.message}</p>}
        {lookup.state === 'done' && <HostCard host={lookup.host} onLocate={() => onLocate(lookup.host)} />}
        <ExposureBlock country={country} />
      </div>
    </div>
  );
}
