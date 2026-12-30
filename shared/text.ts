/** Lowercases, strips accents, and folds Turkish dotless i, so both languages match one way. */
export function fold(text: string): string {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/ı/g, 'i').replace(/[’‘`]/g, "'");
}

const GAPS = /[^\p{L}\p{N}]+/gu;

/** Folded text with every run of punctuation made one space, padded so each word starts after a space. */
export const searchable = (text: string): string => ` ${fold(text).replace(GAPS, ' ').trim()} `;

/** A folded term as stored text is searched: from the start of a word. */
export const searchKey = (term: string): string => ` ${fold(term).replace(GAPS, ' ').trim()}`;

const WORDISH = /[\p{L}\p{N}]/u;

export interface Terms { include: string[]; exclude: string[] }

/**
 * Reads a search: every bare word must appear, "a quoted phrase" must appear as
 * written, and a leading minus leaves a word or phrase out. Terms come back folded.
 */
export function parseTerms(raw: string): Terms {
  const include: string[] = [];
  const exclude: string[] = [];
  for (const m of fold(raw).matchAll(/(-?)"([^"]*)"|(-?)([^\s"]+)/g)) {
    const minus = (m[1] ?? m[3]) === '-';
    const term = (m[2] ?? m[4] ?? '').trim();
    if (!term || term === '-') continue;
    (minus ? exclude : include).push(term);
  }
  return { include: [...new Set(include)].slice(0, 8), exclude: [...new Set(exclude)].slice(0, 8) };
}

export interface Segment { text: string; hit: boolean }

/** Splits text into plain and matched runs, matching folded terms against folded text. */
export function highlight(text: string, terms: string[]): Segment[] {
  const wanted = terms.filter(Boolean);
  if (wanted.length === 0 || !text) return [{ text, hit: false }];
  let folded = '';
  const origin: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const f = fold(text[i]!);
    for (let j = 0; j < f.length; j++) {
      folded += f[j];
      origin.push(i);
    }
  }
  const marks = new Uint8Array(text.length);
  for (const term of wanted) {
    for (let at = folded.indexOf(term); at >= 0; at = folded.indexOf(term, at + 1)) {
      // Words match from their start, as the server searches.
      if (at > 0 && WORDISH.test(folded[at - 1]!)) continue;
      for (let k = origin[at]!; k <= origin[at + term.length - 1]!; k++) marks[k] = 1;
    }
  }
  const out: Segment[] = [];
  for (let i = 0; i < text.length; i++) {
    const hit = marks[i] === 1;
    const last = out.at(-1);
    if (last && last.hit === hit) last.text += text[i];
    else out.push({ text: text[i]!, hit });
  }
  return out;
}
