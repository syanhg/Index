// Korean (ㄱㄴㄷ) sorting and search, shared by the build and the browser.

const CHO = [...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'];
const JUNG = ['ㅏ', 'ㅐ', 'ㅑ', 'ㅒ', 'ㅓ', 'ㅔ', 'ㅕ', 'ㅖ', 'ㅗ', 'ㅗㅏ', 'ㅗㅐ', 'ㅗㅣ', 'ㅛ', 'ㅜ', 'ㅜㅓ', 'ㅜㅔ', 'ㅜㅣ', 'ㅠ', 'ㅡ', 'ㅡㅣ', 'ㅣ'];
const JONG = ['', 'ㄱ', 'ㄲ', 'ㄱㅅ', 'ㄴ', 'ㄴㅈ', 'ㄴㅎ', 'ㄷ', 'ㄹ', 'ㄹㄱ', 'ㄹㅁ', 'ㄹㅂ', 'ㄹㅅ', 'ㄹㅌ', 'ㄹㅍ', 'ㄹㅎ', 'ㅁ', 'ㅂ', 'ㅂㅅ', 'ㅅ', 'ㅆ', 'ㅇ', 'ㅈ', 'ㅊ', 'ㅋ', 'ㅌ', 'ㅍ', 'ㅎ'];
// Typing consonants in a row, some keyboards merge two into one character (ㄱㅅ → ㄳ).
const CLUSTERS = { ㄳ: 'ㄱㅅ', ㄵ: 'ㄴㅈ', ㄶ: 'ㄴㅎ', ㄺ: 'ㄹㄱ', ㄻ: 'ㄹㅁ', ㄼ: 'ㄹㅂ', ㄽ: 'ㄹㅅ', ㄾ: 'ㄹㅌ', ㄿ: 'ㄹㅍ', ㅀ: 'ㄹㅎ', ㅄ: 'ㅂㅅ' };
const PLAIN = { ㄲ: 'ㄱ', ㄸ: 'ㄷ', ㅃ: 'ㅂ', ㅆ: 'ㅅ', ㅉ: 'ㅈ' };

const GA = 0xac00;
const isSyllable = (ch) => ch >= '가' && ch <= '힣';
const syllable = (cho, jung, jong = 0) => String.fromCharCode(GA + (cho * 21 + jung) * 28 + jong);

// ── Sorting ────────────────────────────────────────────────

export const GROUPS = [...'ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ', 'A', '#'];

// Tags and symbols in front don't affect the order: "[3]덴톤" files under ㄷ, "(주)한국" under ㅎ.
const sortKey = (title) => title
  .replace(/^(?:\s*(?:\[[^\]]*\]|\([^)]*\)))+(?=.*[\p{L}\p{N}])/u, '')
  .replace(/^[^\p{L}\p{N}]+/u, '') || title;

export function groupOf(title) {
  const ch = sortKey(title)[0] ?? '';
  const cho = isSyllable(ch) ? CHO[Math.floor((ch.charCodeAt(0) - GA) / 588)] : ch;
  const group = PLAIN[cho] ?? cho;
  if (GROUPS.includes(group) && group !== 'A') return group;
  return /\p{Script=Latin}/u.test(ch) ? 'A' : '#';
}

const collator = new Intl.Collator('ko', { numeric: true });

export function compareTitles(a, b) {
  return GROUPS.indexOf(groupOf(a)) - GROUPS.indexOf(groupOf(b))
    || collator.compare(sortKey(a), sortKey(b))
    || collator.compare(a, b);
}

// ── Search ────────────────────────────────────────────────

const escape = (s) => s.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');

const startingWith = (cho) => {
  const i = CHO.indexOf(cho);
  return `[${cho}${syllable(i, 0)}-${syllable(i, 20, 27)}]`;
};

// The last character may still be mid-typing: "계야"→계약, "고"→과, "갓"→가스, "갑"→값
function unfinished(ch) {
  const code = ch.charCodeAt(0) - GA;
  const jong = code % 28;
  const jung = Math.floor(code / 28) % 21;
  const cho = Math.floor(code / 588);
  if (!jong) {
    const lastJung = JUNG.findLastIndex((v) => v.startsWith(JUNG[jung]));
    return `[${ch}-${syllable(cho, lastJung, 27)}]`;
  }
  const coda = JONG[jong];
  const grown = JONG.flatMap((v, i) => (v.startsWith(coda) ? [syllable(cho, jung, i)] : []));
  const before = syllable(cho, jung, JONG.indexOf(coda.slice(0, -1)));
  return `(?:[${grown.join('')}]|${before}${startingWith(coda.at(-1))})`;
}

function tokenPattern(token) {
  const chars = [...token];
  return chars.map((ch, i) => {
    if (CHO.includes(ch)) return startingWith(ch);
    if (isSyllable(ch) && i === chars.length - 1) return unfinished(ch);
    return escape(ch);
  }).join('[\\s\\p{P}]*'); // ignore spaces and punctuation in the title
}

export const compile = (query) => query
  .normalize('NFC')
  .replace(/[ㄳㄵㄶㄺㄻㄼㄽㄾㄿㅀㅄ]/g, (c) => CLUSTERS[c])
  .split(/\s+/).filter(Boolean)
  .map((token) => new RegExp(tokenPattern(token), 'iu'));

function score(doc, patterns) {
  let total = 0;
  const marks = [];
  for (const re of patterns) {
    const m = re.exec(doc.title);
    if (m) {
      marks.push([m.index, m.index + m[0].length]);
      total += m.index === 0 ? 0 : /[\s\p{P}]/u.test(doc.title[m.index - 1]) ? 1 : 2;
    } else if (re.test(doc.dir)) {
      total += 3;
    } else {
      return null;
    }
  }
  return { doc, marks, total };
}

const run = (docs, query) => {
  const patterns = compile(query);
  return docs.map((doc) => score(doc, patterns)).filter(Boolean).sort((a, b) => a.total - b.total);
};

/** Docs whose title or folder has every word. Earlier matches rank higher, ties stay in ㄱㄴㄷ order. */
export function search(docs, query) {
  const hits = run(docs, query);
  if (hits.length || !/[a-z]/i.test(query)) return { hits, query };
  const korean = fromQwerty(query);
  const retry = run(docs, korean);
  return retry.length ? { hits: retry, query: korean, corrected: true } : { hits, query };
}

// Korean typed with the keyboard still in English: "rPdir" → "계약"
const KEYS = Object.fromEntries([...'rRseEfaqQtTdwWczxvgkoiOjpuPhynbml'].map((k, i) => [k, 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎㅏㅐㅑㅒㅓㅔㅕㅖㅗㅛㅜㅠㅡㅣ'[i]]));
const longestFirst = (list) => list.filter(Boolean).sort((a, b) => b.length - a.length).join('|');
const COMPOSE = new RegExp(`([ㄱ-ㅎ])(${longestFirst([...JUNG])})(?:(${longestFirst([...JONG])})(?![ㅏ-ㅣ]))?`, 'g');

export const fromQwerty = (text) => text
  .replace(/[a-z]/gi, (k) => KEYS[k] ?? KEYS[k.toLowerCase()])
  .replace(COMPOSE, (_, cho, jung, jong = '') => syllable(CHO.indexOf(cho), JUNG.indexOf(jung), JONG.indexOf(jong)));
