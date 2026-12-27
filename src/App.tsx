import { Component, Suspense, lazy, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Camera, Country, Lang, SourceStatus, Story, WorldEvent } from '../server/types.ts';
import { CameraPanel, CameraViewer } from './components/CameraPanel';
import type { Focus, Layers } from './components/Globe';
import { NewsPanel } from './components/NewsPanel';
import { SourcesDialog } from './components/SourcesDialog';
import { I18nContext, makeI18n } from './i18n';
import { usePolling, type NewsFilter } from './lib';

const Globe = lazy(() => import('./components/Globe'));

class GlobeBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  override render() { return this.state.failed ? this.props.fallback : this.props.children; }
}

const savedLang = (): Lang => {
  const saved = localStorage.getItem('lang');
  return saved === 'tr' || saved === 'en' ? saved : navigator.language.startsWith('tr') ? 'tr' : 'en';
};

type View = 'news' | 'globe' | 'cameras';

export function App() {
  const [lang, setLang] = useState<Lang>(savedLang);
  const i18n = useMemo(() => makeI18n(lang), [lang]);
  const { t, countryName } = i18n;
  useEffect(() => { document.documentElement.lang = lang; localStorage.setItem('lang', lang); }, [lang]);

  const news = usePolling<Story[]>('/api/news', 60_000);
  const cameras = usePolling<Camera[]>('/api/cameras', 10 * 60_000);
  const events = usePolling<WorldEvent[]>('/api/events', 5 * 60_000);
  const status = usePolling<SourceStatus[]>('/api/status', 30_000);
  const countries = usePolling<Country[]>('/api/countries', 24 * 3600_000);

  const [filter, setFilter] = useState<NewsFilter>({ country: null, category: null, hours: 24, query: '', sort: 'newest' });
  const [layers, setLayers] = useState<Layers>({ cameras: true, hazards: true, news: true });
  const [camera, setCamera] = useState<Camera | null>(null);
  const [focus, setFocus] = useState<Focus | null>(null);
  const [showSources, setShowSources] = useState(false);
  const [view, setView] = useState<View>('globe');

  const patch = (p: Partial<NewsFilter>) => setFilter((f) => ({ ...f, ...p }));
  const pickCountry = (code: string | null) => { setFocus(null); patch({ country: code }); };

  const sortedCountries = useMemo(
    () => (countries.data ?? []).map((c) => ({ code: c.code, label: countryName(c.code) })).sort((a, b) => a.label.localeCompare(b.label, lang)),
    [countries.data, countryName, lang],
  );
  const sources = status.data ?? [];
  const up = sources.filter((s) => s.ok).length;

  return (
    <I18nContext.Provider value={i18n}>
      <div className="app" data-view={view}>
        <header className="bar">
          <h1><img src="/icon.svg" alt="" width="26" height="26" />OpenScope</h1>
          <select aria-label={t.country} value={filter.country ?? ''} onChange={(e) => pickCountry(e.target.value || null)}>
            <option value="">{t.allCountries}</option>
            {sortedCountries.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
          </select>
          <input type="search" aria-label={t.search} placeholder={t.searchHint} value={filter.query} onChange={(e) => patch({ query: e.target.value })} />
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
            <GlobeBoundary fallback={<p className="stage__note">{t.noWebgl}</p>}>
              <Suspense fallback={<p className="stage__note">{t.loading}</p>}>
                <Globe countries={countries.data ?? []} stories={news.data ?? []} cameras={cameras.data ?? []} events={events.data ?? []}
                  layers={layers} selected={filter.country} focus={focus} onSelectCountry={pickCountry} onOpenCamera={setCamera} />
              </Suspense>
            </GlobeBoundary>
            <fieldset className="layers">
              <legend className="sr-only">{t.layers}</legend>
              {([['cameras', t.cameras], ['hazards', t.hazards], ['news', t.newsVolume]] as const).map(([key, text]) => (
                <label key={key} data-layer={key}>
                  <input type="checkbox" checked={layers[key]} onChange={(e) => setLayers({ ...layers, [key]: e.target.checked })} />{text}
                </label>
              ))}
            </fieldset>
          </div>
          <div className="side side--news"><NewsPanel stories={news.data} filter={filter} onFilter={patch} onCountry={pickCountry} /></div>
          <div className="side side--cameras"><CameraPanel cameras={cameras.data} country={filter.country} query={filter.query} onOpen={setCamera} onCountry={pickCountry} /></div>
        </main>

        <nav className="tabs">
          {(['news', 'globe', 'cameras'] as const).map((v) => <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>{t[v]}</button>)}
        </nav>

        {camera && (
          <CameraViewer key={camera.id} camera={camera} network={sources.find((s) => s.group === 'cameras' && s.id === camera.network)} onClose={() => setCamera(null)}
            onLocate={(c) => { setCamera(null); setView('globe'); setFocus({ lat: c.lat, lng: c.lng, altitude: 0.06 }); }} />
        )}
        {showSources && <SourcesDialog sources={sources} onClose={() => setShowSources(false)} />}
      </div>
    </I18nContext.Provider>
  );
}
