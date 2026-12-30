import { useEffect, useMemo, useRef, useState } from 'react';
import type { Camera, SourceStatus } from '../../server/types.ts';
import { useI18n } from '../i18n';
import { camerasInView, filterCameras, mixByCountry, useSettled, useTick } from '../lib';
import type { Viewport } from '../map/WorldMap';

const PAGE = 12;

function Picture({ camera, tick, lazy }: { camera: Camera; tick: number; lazy?: boolean }) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [tick, camera.id]);
  return failed || !camera.hasImage
    ? <span className="frame frame--empty">{camera.streamUrl ? t.live : t.noPicture}</span>
    : <img className="frame" src={`/api/cameras/${camera.id}/image?t=${tick}`} alt={camera.name} loading={lazy ? 'lazy' : 'eager'} onError={() => setFailed(true)} />;
}

interface PanelProps {
  cameras: Camera[] | null;
  country: string | null;
  view: Viewport | null;
  onOpen: (camera: Camera) => void;
  onCountry: (code: string) => void;
}

export function CameraPanel({ cameras, country, view, onOpen, onCountry }: PanelProps) {
  const { t, countryName, lang } = useI18n();
  const [search, setSearch] = useState('');
  const query = useSettled(search, 250);
  const tick = useTick(60_000);
  const [limit, setLimit] = useState(PAGE);
  const [liveOnly, setLiveOnly] = useState(false);
  // Close enough to read the map, the wall follows it.
  const area = view && view.zoom >= 5.5 && query.trim() === '' ? view : null;
  const matches = useMemo(() => {
    const list = filterCameras(cameras ?? [], { country: area ? null : country, query, liveOnly });
    return area ? camerasInView(list, area) : mixByCountry(list);
  }, [cameras, country, query, liveOnly, area]);
  useEffect(() => setLimit(PAGE), [country, query, liveOnly, area]);
  const covered = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of cameras ?? []) map.set(c.country, (map.get(c.country) ?? 0) + 1);
    return [...map].sort((a, b) => b[1] - a[1]);
  }, [cameras]);
  const ready = cameras !== null && cameras.length > 0;
  const uncovered = ready && matches.length === 0 && country !== null && !covered.some(([c]) => c === country);

  return (
    <div className="tool">
      <div className="tool__search">
        <label className="field">
          <svg className="field__icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6" /><path d="M10.4 10.4 14 14" /></svg>
          <span className="sr-only">{t.cameraSearch}</span>
          <input type="search" value={search} placeholder={t.cameraSearch} spellCheck={false} autoComplete="off" onChange={(e) => setSearch(e.target.value)} />
          {search && <button type="button" className="field__clear" onClick={() => setSearch('')}>{t.clear}</button>}
        </label>
      </div>
      <div className="tool__bar">
        <label className="toggle toggle--lamp"><input type="checkbox" checked={liveOnly} onChange={(e) => setLiveOnly(e.target.checked)} />{t.liveOnly}</label>
        <span role="status">{ready ? t.cameraCount(matches.length) : t.loading}{area && <em> {t.inView}</em>}</span>
      </div>
      <div className="panel__scroll" tabIndex={-1}>
        {uncovered && <p className="empty">{t.noCameras(countryName(country))}</p>}
        {ready && !uncovered && matches.length === 0 && <p className="empty">{area ? t.noCameraHere : t.noCameraMatch}</p>}
        {(uncovered || (!area && country === null)) && (
          <div className="covered">
            {uncovered && <p>{t.showCovered}</p>}
            {covered.map(([c, n]) => <button key={c} type="button" className="chip" onClick={() => onCountry(c)}>{countryName(c)} <span>{n.toLocaleString(lang)}</span></button>)}
          </div>
        )}
        <ul className="wall">
          {matches.slice(0, limit).map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onOpen(c)}>
                <Picture camera={c} tick={tick} lazy />
                {c.streamUrl && <span className="wall__live">{t.live}</span>}
                <span className="wall__name">{c.name}</span>
                <span className="wall__place">{countryName(c.country)}</span>
              </button>
            </li>
          ))}
        </ul>
        {matches.length > limit && <button type="button" className="more" onClick={() => setLimit(limit + PAGE)}>{t.showMore}</button>}
      </div>
    </div>
  );
}

/** Plays HLS natively where the browser can, and with hls.js elsewhere. */
function LiveVideo({ url, onError }: { url: string; onError: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const fail = useRef(onError);
  fail.current = onError;
  useEffect(() => {
    const el = video.current!;
    let gone = false;
    let destroy = () => {};
    void import('hls.js').then(({ default: Hls }) => {
      if (gone) return;
      if (!Hls.isSupported()) { el.src = url; return; }
      const hls = new Hls({ liveSyncDurationCount: 2 });
      destroy = () => hls.destroy();
      hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) { hls.destroy(); fail.current(); } });
      hls.loadSource(url);
      hls.attachMedia(el);
    }).catch(() => fail.current());
    return () => { gone = true; destroy(); };
  }, [url]);
  return <video ref={video} className="frame" autoPlay muted playsInline controls />;
}

interface ViewerProps { camera: Camera; network: SourceStatus | undefined; onClose: () => void; onLocate: (camera: Camera) => void }

export function CameraViewer({ camera, network, onClose, onLocate }: ViewerProps) {
  const { t, countryName } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  const tick = useTick(15_000);
  const modes = [...(camera.streamUrl ? ['live' as const] : []), ...(camera.hasVideo ? ['clip' as const] : []), ...(camera.hasImage ? ['still' as const] : [])];
  const [mode, setMode] = useState(modes[0]!);
  const fallBack = () => { if (camera.hasImage) setMode('still'); };
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);

  return (
    <dialog ref={dialog} className="viewer" aria-labelledby="viewer-title" onClose={onClose} onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
      <div className="viewer__body">
        <header>
          <div>
            <h2 id="viewer-title">{camera.name}</h2>
            <p>{[camera.area, countryName(camera.country)].filter(Boolean).join(', ')} <span className="coords">{camera.lat.toFixed(4)}, {camera.lng.toFixed(4)}</span></p>
          </div>
          <button type="button" onClick={() => dialog.current?.close()}>{t.close}</button>
        </header>
        {mode === 'live' && <LiveVideo url={camera.streamUrl!} onError={fallBack} />}
        {mode === 'clip' && <video className="frame" src={`/api/cameras/${camera.id}/video`} autoPlay loop muted playsInline controls onError={fallBack} />}
        {mode === 'still' && <Picture camera={camera} tick={tick} />}
        <footer>
          {modes.length > 1 && (
            <div className="switch" role="group">
              {modes.map((m) => <button key={m} type="button" aria-pressed={mode === m} onClick={() => setMode(m)}>{t[m]}</button>)}
            </div>
          )}
          <button type="button" onClick={() => onLocate(camera)}>{t.onGlobe}</button>
          {network && <p>{t.operator}: <a href={network.homepage} target="_blank" rel="noopener noreferrer">{network.name}</a></p>}
          {mode === 'still' && <p>{t.updates}</p>}
          {mode === 'live' && <p>{t.streamNote}</p>}
        </footer>
      </div>
    </dialog>
  );
}
