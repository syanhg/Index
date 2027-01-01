// Searching the text of every page.
import { compile } from './hangul.js';

const textOf = (page) => (typeof page === 'string' ? page : page[0]);
const LATIN = /[a-z]/i;

/** Initial consonants only make sense for titles; here they are just a syllable being typed. */
export function contentPatterns(query) {
  const words = query.normalize('NFC').replace(/[ㄱ-ㅣ]+(?=\s|$)/g, '').split(/\s+/).filter(Boolean);
  if (!words.some((w) => w.length > 1)) return [];
  return words.map((word) => {
    const re = new RegExp(compile(word)[0].source, 'giu');
    re.wordStart = LATIN.test(word[0]); // "rk" should not match "work"
    return re;
  });
}

function* matches(text, re) {
  re.lastIndex = 0;
  for (let m; (m = re.exec(text));) {
    if (!re.wordStart || !LATIN.test(text[m.index - 1] ?? '')) yield [m.index, m.index + m[0].length];
  }
}
const firstMatch = (text, re) => matches(text, re).next().value;

function excerpt(text, patterns, at) {
  let from = Math.max(0, at - 28);
  if (from > 0) from = Math.min(at, text.indexOf(' ', from) + 1 || from);
  let to = Math.min(text.length, at + 110);
  if (to < text.length) to = Math.max(at + 40, text.lastIndexOf(' ', to));
  const part = text.slice(from, to);
  return { text: `${from > 0 ? '… ' : ''}${part}${to < text.length ? ' …' : ''}`, shift: from > 0 ? 2 : 0, marks: patterns.flatMap((re) => [...matches(part, re)]) };
}

/** Documents with pages containing every word, those with the most pages first. */
export function searchPages(pages, query) {
  const patterns = contentPatterns(query);
  if (!patterns.length) return [];
  const found = [];
  pages.forEach((list, index) => {
    const hits = [];
    list.forEach((page, i) => {
      const text = textOf(page);
      const first = patterns.map((re) => firstMatch(text, re));
      if (first.every(Boolean)) hits.push({ page: i + 1, text, at: Math.min(...first.map((m) => m[0])) });
    });
    if (hits.length) found.push({ index, hits });
  });
  const describe = ({ page, text, at }) => {
    const e = excerpt(text, patterns, at);
    return { page, text: e.text, marks: e.marks.map(([a, b]) => [a + e.shift, b + e.shift]) };
  };
  return found
    .sort((a, b) => b.hits.length - a.hits.length || a.index - b.index)
    .map(({ index, hits }) => ({ index, hits: hits.map((h) => () => describe(h)), pages: hits.map((h) => h.page) }));
}

/** The words as they are actually written on a page, for highlighting there. */
export function wordsOn(page, query) {
  if (typeof page !== 'string') return [];
  return [...new Set(contentPatterns(query).flatMap((re) => [...matches(page, re)].map(([a, b]) => page.slice(a, b))))];
}
