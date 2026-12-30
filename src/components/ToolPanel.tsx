import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import { useI18n } from '../i18n';

export const TOOLS = ['cameras', 'intel', 'flights'] as const;
export type ToolKey = (typeof TOOLS)[number];

interface Props { active: ToolKey; counts: Partial<Record<ToolKey, string>>; onSelect: (tool: ToolKey) => void; children: ReactNode }

/** The right-hand tool panel: one tab per tool, arrow keys move between them. */
export function ToolPanel({ active, counts, onSelect, children }: Props) {
  const { t } = useI18n();
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const move = (e: KeyboardEvent, index: number) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (index + step + TOOLS.length) % TOOLS.length;
    onSelect(TOOLS[next]!);
    tabs.current[next]?.focus();
  };
  return (
    <section className="panel tools">
      <div className="tools__tabs" role="tablist" aria-label={t.tools}>
        {TOOLS.map((tool, i) => (
          <button key={tool} ref={(el) => { tabs.current[i] = el; }} type="button" role="tab" id={`tab-${tool}`} aria-controls="tool-pane"
            aria-selected={active === tool} tabIndex={active === tool ? 0 : -1} data-tool={tool} onClick={() => onSelect(tool)} onKeyDown={(e) => move(e, i)}>
            {t.tool[tool]}{counts[tool] && <span>{counts[tool]}</span>}
          </button>
        ))}
      </div>
      <div className="tools__pane" role="tabpanel" id="tool-pane" aria-labelledby={`tab-${active}`}>{children}</div>
    </section>
  );
}
