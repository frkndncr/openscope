import { useMemo, useState } from 'react';
import { CATEGORIES, type Story } from '../../server/types.ts';
import { useI18n } from '../i18n';
import { CATEGORY_COLORS, filterStories, useTick, type NewsFilter } from '../lib';

const PAGE = 40;

function StoryItem({ story, onCountry }: { story: Story; onCountry: (code: string) => void }) {
  const { t, ago, countryName, lang } = useI18n();
  return (
    <li className="story" style={{ '--cat': CATEGORY_COLORS[story.category] } as React.CSSProperties}>
      <p className="story__meta">
        <span className="story__cat">{t.category[story.category]}</span>
        <time dateTime={story.publishedAt} title={new Date(story.publishedAt).toLocaleString(lang)}>{ago(story.publishedAt)}</time>
      </p>
      <h3 lang={story.lang}>
        <a href={story.url} target="_blank" rel="noopener noreferrer">{story.title}</a>
      </h3>
      {story.summary && <p className="story__summary" lang={story.lang}>{story.summary}</p>}
      <p className="story__source">
        <strong>{story.outlet}</strong> ({t.kind[story.kind]})
        {story.countries.map((c) => (
          <button key={c} type="button" className="chip" onClick={() => onCountry(c)}>{countryName(c)}</button>
        ))}
      </p>
      {story.others.length > 0 && (
        <details className="story__others">
          <summary>{t.outlets(story.others.length + 1)}</summary>
          <p>{t.alsoIn}</p>
          <ul>
            {story.others.map((o) => (
              <li key={o.url}>
                <a href={o.url} target="_blank" rel="noopener noreferrer" lang={story.lang}>{o.title}</a>
                <span>{o.outlet} ({t.kind[o.kind]})</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

interface Props {
  stories: Story[] | null;
  filter: NewsFilter;
  onFilter: (patch: Partial<NewsFilter>) => void;
  onCountry: (code: string) => void;
}

export function NewsPanel({ stories, filter, onFilter, onCountry }: Props) {
  const { t } = useI18n();
  const tick = useTick(60_000);
  const [limit, setLimit] = useState(PAGE);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- tick re-applies the age filter
  const visible = useMemo(() => filterStories(stories ?? [], filter), [stories, filter, tick]);
  const inScope = useMemo(() => filterStories(stories ?? [], { ...filter, category: null }), [stories, filter, tick]);
  const count = (c: string) => inScope.filter((s) => s.category === c).length;

  return (
    <section className="panel" aria-labelledby="news-title">
      <header className="panel__head">
        <h2 id="news-title">{t.news}</h2>
        <span role="status">{stories?.length ? t.stories(visible.length) : t.loading}</span>
      </header>
      <div className="cats" role="group" aria-label={t.subject}>
        <button type="button" aria-pressed={filter.category === null} onClick={() => onFilter({ category: null })}>{t.all}</button>
        {CATEGORIES.map((c) => (
          <button key={c} type="button" aria-pressed={filter.category === c} style={{ '--cat': CATEGORY_COLORS[c] } as React.CSSProperties}
            onClick={() => onFilter({ category: filter.category === c ? null : c })}>
            <i aria-hidden="true" />{t.category[c]} <span>{count(c)}</span>
          </button>
        ))}
      </div>
      <div className="selects">
        <select aria-label={t.period} value={filter.hours} onChange={(e) => onFilter({ hours: Number(e.target.value) })}>
          {[1, 6, 24, 72].map((h) => <option key={h} value={h}>{t.hours(h)}</option>)}
        </select>
        <select aria-label={t.sort} value={filter.sort} onChange={(e) => onFilter({ sort: e.target.value as NewsFilter['sort'] })}>
          <option value="newest">{t.newest}</option>
          <option value="reported">{t.mostReported}</option>
        </select>
      </div>
      <div className="panel__scroll" tabIndex={-1}>
        {stories !== null && stories.length > 0 && visible.length === 0 && <p className="empty">{t.noNews}</p>}
        <ul className="stories">
          {visible.slice(0, limit).map((s) => <StoryItem key={s.id} story={s} onCountry={onCountry} />)}
        </ul>
        {visible.length > limit && <button type="button" className="more" onClick={() => setLimit(limit + PAGE)}>{t.showMore}</button>}
      </div>
    </section>
  );
}
