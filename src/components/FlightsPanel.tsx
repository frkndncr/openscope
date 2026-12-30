import { useMemo } from 'react';
import type { Aircraft } from '../../server/types.ts';
import { useI18n } from '../i18n';

const FT = 3.28084;
const KT = 1.94384;

/** Aviation units: flight level above 18,000 ft, feet below it, and knots. */
const altitude = (m: number | null) => {
  if (m === null) return '—';
  const ft = m * FT;
  return ft >= 18_000 ? `FL${String(Math.round(ft / 100)).padStart(3, '0')}` : `${Math.round(ft / 10) * 10} ft`;
};
const speed = (ms: number | null) => (ms === null ? '—' : `${Math.round(ms * KT)} kt`);
const heading = (deg: number) => `${String(Math.round(((deg % 360) + 360) % 360)).padStart(3, '0')}°`;

interface Props { aircraft: Aircraft[] | null; enabled: boolean; zoomedIn: boolean; onToggle: (on: boolean) => void; onFocus: (a: Aircraft) => void }

export function FlightsPanel({ aircraft, enabled, zoomedIn, onToggle, onFocus }: Props) {
  const { t } = useI18n();
  // Cruising traffic first: it is what a regional picture is about.
  const list = useMemo(() => [...(aircraft ?? [])].sort((a, b) => Number(a.onGround) - Number(b.onGround) || (b.altitude ?? -1) - (a.altitude ?? -1)), [aircraft]);

  return (
    <div className="tool">
      <div className="tool__bar">
        <label className="toggle"><input type="checkbox" checked={enabled} onChange={(e) => onToggle(e.target.checked)} />{t.flightsLayer}</label>
        {enabled && zoomedIn && aircraft && <span role="status">{t.flightsCount(list.length)}</span>}
      </div>
      <div className="panel__scroll">
        {!enabled && <p className="tool__note">{t.flightsOff}</p>}
        {enabled && !zoomedIn && <p className="tool__note">{t.flightsZoom}</p>}
        {enabled && zoomedIn && aircraft && list.length === 0 && <p className="empty">{t.flightsNone}</p>}
        {enabled && zoomedIn && list.length > 0 && (
          <table className="flights">
            <thead>
              <tr><th scope="col">{t.flightsTitle}</th><th scope="col">{t.altitude}</th><th scope="col">{t.speed}</th><th scope="col">{t.heading}</th></tr>
            </thead>
            <tbody>
              {list.slice(0, 300).map((a) => (
                <tr key={a.id} data-ground={a.onGround}>
                  <th scope="row">
                    <button type="button" onClick={() => onFocus(a)}>
                      <span className="mono">{a.callsign ?? a.id.toUpperCase()}</span>
                      {a.country && <small>{a.country}</small>}
                    </button>
                  </th>
                  <td className="mono">{a.onGround ? t.onGround : altitude(a.altitude)}</td>
                  <td className="mono">{speed(a.velocity)}</td>
                  <td className="mono">{heading(a.heading)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {enabled && zoomedIn && <p className="tool__source">{t.flightSource}</p>}
      </div>
    </div>
  );
}
