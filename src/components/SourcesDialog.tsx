import { useEffect, useRef } from 'react';
import type { SourceStatus } from '../../server/types.ts';
import { useI18n } from '../i18n';

export function SourcesDialog({ sources, onClose }: { sources: SourceStatus[]; onClose: () => void }) {
  const { t, ago } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);
  return (
    <dialog ref={dialog} className="viewer viewer--sources" aria-labelledby="sources-title" onClose={onClose}>
      <div className="viewer__body">
        <header>
          <div><h2 id="sources-title">{t.sources}</h2><p>{t.sourcesIntro}</p></div>
          <button type="button" onClick={() => dialog.current?.close()}>{t.close}</button>
        </header>
        {(['cameras', 'events', 'news'] as const).map((group) => (
          <section key={group}>
            <h3>{t.groups[group]}</h3>
            <ul className="sources">
              {sources.filter((s) => s.group === group).map((s) => (
                <li key={s.id} data-ok={s.ok}>
                  <a href={s.homepage} target="_blank" rel="noopener noreferrer">{s.name}</a>
                  <span>{t.items(s.items)}</span>
                  <span>{s.ok === null ? t.waiting : s.ok ? `${t.updated} ${ago(s.updatedAt!)}` : t.offline}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </dialog>
  );
}
