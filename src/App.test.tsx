import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { App } from './App';

vi.mock('./map/WorldMap', () => ({ default: () => <div /> }));

const story = (id: string, title: string, category: string, countries: string[]) => ({
  id, title, category, countries, summary: '', url: `https://x.test/${id}`, outlet: 'X', kind: 'state', lang: 'en', publishedAt: new Date().toISOString(), place: null, outletCount: 1, others: [],
});
const DATA: Record<string, unknown> = {
  '/api/news/points': [],
  '/api/advisories': { TR: { level: 2, url: 'https://x.test/tr', updatedAt: '' } },
  '/api/cameras': [{ id: 'tfl-1', name: 'Piccadilly Circus', area: 'London', country: 'GB', lat: 51, lng: 0, network: 'tfl', hasVideo: false, hasImage: true, streamUrl: null }],
  '/api/events': [],
  '/api/imagery': { meteosat: null, clouds: null, goesEast: null, goesWest: null },
  '/api/status': [{ id: 'tfl', name: 'TfL', group: 'cameras', homepage: 'https://tfl.gov.uk', ok: true, items: 1, updatedAt: new Date().toISOString(), error: null }],
  '/api/countries': ['TR', 'GB', 'UA'].map((code) => ({ code, name: code, lat: 0, lng: 0 })),
};

const STORIES = [story('1', 'Troops move', 'military', ['UA']), story('2', 'Vote held', 'politics', ['TR'])];

/** Filters the way the server does. */
function answer(url: string) {
  const { pathname, searchParams } = new URL(url, 'http://x');
  if (pathname !== '/api/news') return DATA[pathname];
  const stories = STORIES.filter((s) => !searchParams.get('category') || s.category === searchParams.get('category'));
  return { total: stories.length, counts: { politics: 1, military: 1 }, stories };
}

beforeEach(() => {
  localStorage.setItem('lang', 'en');
  vi.stubGlobal('fetch', vi.fn(async (url: string) => new Response(JSON.stringify(answer(url)))));
});

it('filters news by subject and shows who funds the outlet', async () => {
  render(<App />);
  expect(await screen.findByText('Troops move')).toBeVisible();
  expect(screen.getAllByText(/\(state-funded\)/)).toHaveLength(2);
  await userEvent.click(screen.getByRole('button', { name: /Military/ }));
  await waitFor(() => expect(screen.queryByText('Vote held')).toBeNull());
  expect(screen.getByText('Troops move')).toBeVisible();
});

it('explains when a country has no open cameras', async () => {
  render(<App />);
  await screen.findByText('Piccadilly Circus');
  await userEvent.selectOptions(screen.getByLabelText('Country'), 'TR');
  expect(screen.getByText(/No public authority in Türkiye|No public authority in Turkey/)).toBeVisible();
  expect(screen.queryByText('Piccadilly Circus')).toBeNull();
  expect(screen.getByText('Increased caution')).toBeVisible();
});

it('switches to Turkish', async () => {
  render(<App />);
  await screen.findByText('Troops move');
  await userEvent.click(within(screen.getByRole('group', { name: 'Language' })).getByText('TR'));
  expect(screen.getByRole('heading', { name: 'Haberler' })).toBeVisible();
});
