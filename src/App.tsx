import { Component, Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Advisory, Aircraft, Camera, Country, Imagery, Lang, NewsPage, ShodanHost, SourceStatus, StoryPoint, WorldEvent } from '../server/types.ts';
import { CameraPanel, CameraViewer } from './components/CameraPanel';
import { FlightsPanel } from './components/FlightsPanel';
import { IntelPanel } from './components/IntelPanel';
import { ToolPanel, type ToolKey } from './components/ToolPanel';
import { NewsPanel } from './components/NewsPanel';
import { SourcesDialog } from './components/SourcesDialog';
import { I18nContext, makeI18n, useI18n } from './i18n';
import { newsParams, useClock, usePolling, useSettled, type NewsFilter } from './lib';
import type { Focus, Viewport } from './map/WorldMap';

const WorldMap = lazy(() => import('./map/WorldMap'));

class MapBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

const savedLang = (): Lang => {
  const saved = localStorage.getItem('lang');
  return saved === 'tr' || saved === 'en' ? saved : navigator.language.startsWith('tr') ? 'tr' : 'en';
};

const PAGE = 40;
const NONE: never[] = [];
type View = 'news' | 'globe' | 'tools';
const FLIGHT_ZOOM = 4.5;

/** Its own component, so the second hand redraws nothing else. */
function UtcClock() {
  const { t } = useI18n();
  const now = new Date(useClock()).toISOString();
  return <time className="clock mono" dateTime={now}>{now.slice(0, 10)} {now.slice(11, 19)} <span>{t.utc}</span></time>;
}

/** The map area to ask for aircraft, rounded so small moves reuse the server's cache. */
function flightBox(view: Viewport | null): string | null {
  if (!view || view.zoom < FLIGHT_ZOOM) return null;
  const round = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(v * 10) / 10));
  const west = round(view.west, -180, 180), east = round(view.east, -180, 180), south = round(view.south, -90, 90), north = round(view.north, -90, 90);
  if (east <= west || north <= south) return null;
  return `west=${west}&south=${south}&east=${east}&north=${north}`;
}

export function App() {
  const [lang, setLang] = useState<Lang>(savedLang);
  const i18n = useMemo(() => makeI18n(lang), [lang]);
  const { t, countryName } = i18n;
  useEffect(() => { document.documentElement.lang = lang; localStorage.setItem('lang', lang); }, [lang]);

  const [filter, setFilter] = useState<NewsFilter>({ country: null, category: null, lang: null, kind: null, hours: 24, query: '', sort: 'newest' });
  const [limit, setLimit] = useState(PAGE);
  const [camera, setCamera] = useState<Camera | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [showSources, setShowSources] = useState(false);
  const [panels, setPanels] = useState(true);
  const [view, setView] = useState<View>('globe');
  const [tool, setTool] = useState<ToolKey>('cameras');
  const [flightsOn, setFlightsOn] = useState(true);
  const [recon, setRecon] = useState<ShodanHost | null>(null);

  const query = useSettled(filter.query, 300);
  const params = newsParams({ ...filter, query });
  const news = usePolling<NewsPage>(`/api/news?${params}&limit=${limit}`, 60_000);
  const points = usePolling<StoryPoint[]>(`/api/news/points?${params}`, 2 * 60_000);
  const cameras = usePolling<Camera[]>('/api/cameras', 10 * 60_000);
  const events = usePolling<WorldEvent[]>('/api/events', 5 * 60_000);
  const imagery = usePolling<Imagery>('/api/imagery', 2 * 60_000);
  const status = usePolling<SourceStatus[]>('/api/status', 30_000);
  const countries = usePolling<Country[]>('/api/countries', 24 * 3600_000);
  const advisories = usePolling<Record<string, Advisory>>('/api/advisories', 3600_000);
  const config = usePolling<{ shodan: boolean }>('/api/config', 3600_000);
  const box = flightsOn ? flightBox(viewport) : null;
  const flights = usePolling<Aircraft[]>(box && `/api/flights?${box}`, 15_000);
  const aircraft = box ? (flights.data ?? NONE) : NONE;

  const patch = (p: Partial<NewsFilter>) => { setLimit(PAGE); setFilter((f) => ({ ...f, ...p })); };
  const pickCountry = (code: string | null) => { setFocus(null); setViewport(null); patch({ country: code }); };

  const sortedCountries = useMemo(
    () => (countries.data ?? []).map((c) => ({ code: c.code, label: countryName(c.code) })).sort((a, b) => a.label.localeCompare(b.label, lang)),
    [countries.data, countryName, lang],
  );
  const sources = status.data ?? [];
  const up = sources.filter((s) => s.ok).length;
  const locate = (lat: number, lng: number, zoom: number) => { setView('globe'); setFocus({ lat, lng, zoom }); };
  const fmt = (n: number) => n.toLocaleString(lang);
  const telemetry: [string, number | null][] = [
    [t.telemetry.stories, news.data?.total ?? null],
    [t.telemetry.cameras, cameras.data?.length ?? null],
    [t.telemetry.aircraft, box ? aircraft.length : null],
    [t.telemetry.hazards, events.data?.length ?? null],
  ];

  return (
    <I18nContext.Provider value={i18n}>
      <div className="app" data-view={view} data-panels={panels}>
        <header className="bar">
          <h1><img src="/icon.svg" alt="" width="26" height="26" />OpenScope</h1>
          <select aria-label={t.country} value={filter.country ?? ''} onChange={(e) => pickCountry(e.target.value || null)}>
            <option value="">{t.allCountries}</option>
            {sortedCountries.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
          </select>
          <dl className="telemetry">
            {telemetry.map(([label, value]) => <div key={label}><dt>{label}</dt><dd className="mono">{value === null ? '–' : fmt(value)}</dd></div>)}
          </dl>
          <UtcClock />
          <button type="button" className="bar__status" data-ok={sources.length > 0 && up === sources.length} onClick={() => setShowSources(true)}>
            {sources.length ? t.sourcesUp(up, sources.length) : t.sources}
          </button>
          <div className="switch" role="group" aria-label={t.language}>
            {(['tr', 'en'] as const).map((l) => <button key={l} type="button" aria-pressed={lang === l} onClick={() => setLang(l)}>{l.toUpperCase()}</button>)}
          </div>
        </header>
        {news.failed && <p className="alert" role="alert">{t.loadError}</p>}

        <main>
          <div className="stage">
            <MapBoundary fallback={<p className="stage__note">{t.noWebgl}</p>}>
              <Suspense fallback={<p className="stage__note">{t.loading}</p>}>
                <WorldMap countries={countries.data ?? NONE} points={points.data ?? NONE} cameras={cameras.data ?? NONE} events={events.data ?? NONE} imagery={imagery.data}
                  aircraft={aircraft} flightsOn={flightsOn} onToggleFlights={setFlightsOn} recon={recon}
                  selected={filter.country} focus={focus} panels={panels} onTogglePanels={() => setPanels(!panels)}
                  onSelectCountry={pickCountry} onOpenCamera={setCamera} onMove={setViewport} />
              </Suspense>
            </MapBoundary>
          </div>
          <div className="side side--news">
            <NewsPanel page={news.data} filter={filter} limit={limit} advisory={filter.country ? advisories.data?.[filter.country] : undefined}
              onFilter={patch} onCountry={pickCountry} onMore={() => setLimit(limit + PAGE)} />
          </div>
          <div className="side side--tools">
            <ToolPanel active={tool} onSelect={setTool}
              counts={{ cameras: cameras.data ? fmt(cameras.data.length) : undefined, flights: box ? fmt(aircraft.length) : undefined }}>
              {tool === 'cameras' && <CameraPanel cameras={cameras.data} country={filter.country} view={viewport} onOpen={setCamera} onCountry={pickCountry} />}
              {tool === 'intel' && <IntelPanel enabled={config.data?.shodan ?? null} country={filter.country}
                onHost={setRecon} onLocate={(h) => { setRecon(h); if (h.lat !== null && h.lng !== null) locate(h.lat, h.lng, 11); }} />}
              {tool === 'flights' && <FlightsPanel aircraft={box ? aircraft : null} enabled={flightsOn} zoomedIn={(viewport?.zoom ?? 0) >= FLIGHT_ZOOM}
                onToggle={setFlightsOn} onFocus={(a) => locate(a.lat, a.lng, 10)} />}
            </ToolPanel>
          </div>
        </main>

        <nav className="tabs">
          <button type="button" aria-pressed={view === 'news'} onClick={() => setView('news')}>{t.news}</button>
          <button type="button" aria-pressed={view === 'globe'} onClick={() => setView('globe')}>{t.globe}</button>
          {(['cameras', 'intel', 'flights'] as const).map((k) => (
            <button key={k} type="button" aria-pressed={view === 'tools' && tool === k} onClick={() => { setTool(k); setView('tools'); }}>{t.tool[k]}</button>
          ))}
        </nav>

        {camera && (
          <CameraViewer key={camera.id} camera={camera} network={sources.find((s) => s.group === 'cameras' && s.id === camera.network)} onClose={() => setCamera(null)}
            onLocate={(c) => { setCamera(null); locate(c.lat, c.lng, 16); }} />
        )}
        {showSources && <SourcesDialog sources={sources} onClose={() => setShowSources(false)} />}
      </div>
    </I18nContext.Provider>
  );
}
