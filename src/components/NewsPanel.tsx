import { useEffect, useMemo, useRef } from 'react';
import { CATEGORIES, OUTLET_KINDS, type Advisory, type NewsPage, type Story } from '../../server/types.ts';
import { highlight, parseTerms } from '../../shared/text.ts';
import { useI18n } from '../i18n';
import { CATEGORY_COLORS, useTick, type NewsFilter } from '../lib';

const color = (c: keyof typeof CATEGORY_COLORS) => ({ '--cat': CATEGORY_COLORS[c] }) as React.CSSProperties;
const LANGUAGES = ['tr', 'en', 'ar', 'de', 'es', 'fa', 'fr', 'he', 'hi', 'it', 'pt', 'ru', 'uk', 'zh'];

/** Text with the searched words marked. Folding makes "iran" find "İran". */
function Marked({ text, terms }: { text: string; terms: string[] }) {
  return <>{highlight(text, terms).map((s, i) => (s.hit ? <mark key={i}>{s.text}</mark> : s.text))}</>;
}

function StoryItem({ story, terms, onCountry }: { story: Story; terms: string[]; onCountry: (code: string) => void }) {
  const { t, ago, countryName, lang } = useI18n();
  const kindNote = (kind: Story['kind']) => (kind === 'unrated' ? '' : ` (${t.kind[kind]})`);
  return (
    <li className="story" style={color(story.category)}>
      <p className="story__meta">
        <span className="story__cat">{t.category[story.category]}</span>
        <time dateTime={story.publishedAt} title={new Date(story.publishedAt).toLocaleString(lang)}>{ago(story.publishedAt)}</time>
      </p>
      <h3 lang={story.lang} dir="auto">
        <a href={story.url} target="_blank" rel="noopener noreferrer"><Marked text={story.title} terms={terms} /></a>
      </h3>
      {story.summary && <p className="story__summary" lang={story.lang} dir="auto"><Marked text={story.summary} terms={terms} /></p>}
      <p className="story__source">
        <strong>{story.outlet}</strong>{kindNote(story.kind)}
        {story.countries.map((c) => <button key={c} type="button" className="chip" onClick={() => onCountry(c)}>{countryName(c)}</button>)}
      </p>
      {story.others.length > 0 && (
        <details className="story__others">
          <summary>{t.outlets(story.outletCount)}</summary>
          <p>{t.alsoIn}</p>
          <ul>
            {story.others.map((o) => (
              <li key={o.url}>
                <a href={o.url} target="_blank" rel="noopener noreferrer" lang={story.lang} dir="auto"><Marked text={o.title} terms={terms} /></a>
                <span>{o.outlet}{kindNote(o.kind)}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

interface Props {
  page: NewsPage | null;
  filter: NewsFilter;
  limit: number;
  advisory: Advisory | undefined;
  onFilter: (patch: Partial<NewsFilter>) => void;
  onCountry: (code: string) => void;
  onMore: () => void;
}

export function NewsPanel({ page, filter, limit, advisory, onFilter, onCountry, onMore }: Props) {
  const { t, lang, countryName } = useI18n();
  useTick(60_000);
  const scroll = useRef<HTMLDivElement>(null);
  useEffect(() => { scroll.current?.scrollTo?.(0, 0); }, [filter]);
  const names = new Intl.DisplayNames([lang], { type: 'language' });
  const all = page ? Object.values(page.counts).reduce((a, b) => a + b, 0) : 0;
  const terms = useMemo(() => parseTerms(filter.query).include, [filter.query]);
  const searching = filter.query.trim() !== '';

  return (
    <section className="panel" aria-labelledby="news-title">
      <header className="panel__head">
        <h2 id="news-title">{filter.country ? countryName(filter.country) : t.news}</h2>
        <span role="status">{page ? (searching ? t.matches(page.total) : t.stories(page.total)) : t.loading}</span>
      </header>
      <div className="search" role="search">
        <label className="field">
          <svg className="field__icon" viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="4.6" /><path d="M10.4 10.4 14 14" /></svg>
          <span className="sr-only">{t.newsSearch}</span>
          <input type="search" value={filter.query} placeholder={t.newsSearchHint} spellCheck={false} autoComplete="off"
            onChange={(e) => onFilter({ query: e.target.value })} />
          {searching && <button type="button" className="field__clear" onClick={() => onFilter({ query: '' })}>{t.clear}</button>}
        </label>
        <details className="search__help">
          <summary>{t.searchSyntax}</summary>
          <p>{t.searchHelp}</p>
          <ul>{t.searchExamples.map((x) => <li key={x}><button type="button" className="chip mono" onClick={() => onFilter({ query: x })}>{x}</button></li>)}</ul>
        </details>
      </div>
      {advisory && (
        <a className="advisory" data-level={advisory.level} href={advisory.url} target="_blank" rel="noopener noreferrer">
          <strong>{t.advisory(advisory.level)}</strong> {t.advisoryBy}
        </a>
      )}
      <div className="cats" role="group" aria-label={t.subject}>
        <button type="button" aria-pressed={filter.category === null} onClick={() => onFilter({ category: null })}>{t.all} <span>{all.toLocaleString(lang)}</span></button>
        {CATEGORIES.map((c) => (
          <button key={c} type="button" aria-pressed={filter.category === c} style={color(c)} onClick={() => onFilter({ category: filter.category === c ? null : c })}>
            <i aria-hidden="true" />{t.category[c]} <span>{(page?.counts[c] ?? 0).toLocaleString(lang)}</span>
          </button>
        ))}
      </div>
      <div className="selects">
        <select aria-label={t.period} value={filter.hours} onChange={(e) => onFilter({ hours: Number(e.target.value) })}>
          {[1, 6, 24, 72, 168].map((h) => <option key={h} value={h}>{t.hours(h)}</option>)}
        </select>
        <select aria-label={t.sort} value={filter.sort} onChange={(e) => onFilter({ sort: e.target.value as NewsFilter['sort'] })}>
          <option value="newest">{t.newest}</option>
          <option value="reported">{t.mostReported}</option>
        </select>
        <select aria-label={t.storyLanguage} value={filter.lang ?? ''} onChange={(e) => onFilter({ lang: e.target.value || null })}>
          <option value="">{t.anyLanguage}</option>
          {LANGUAGES.map((l) => <option key={l} value={l}>{names.of(l)}</option>)}
        </select>
        <select aria-label={t.sourceType} value={filter.kind ?? ''} onChange={(e) => onFilter({ kind: (e.target.value || null) as NewsFilter['kind'] })}>
          <option value="">{t.anySource}</option>
          {OUTLET_KINDS.map((k) => <option key={k} value={k}>{t.kind[k]}</option>)}
        </select>
      </div>
      <div ref={scroll} className="panel__scroll" tabIndex={-1}>
        {page?.total === 0 && <p className="empty">{t.noNews}</p>}
        <ul className="stories">{page?.stories.map((s) => <StoryItem key={s.id} story={s} terms={terms} onCountry={onCountry} />)}</ul>
        {page && page.total > limit && limit < 200 && <button type="button" className="more" onClick={onMore}>{t.showMore}</button>}
      </div>
    </section>
  );
}
