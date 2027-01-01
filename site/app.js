import { ask } from './ask.js';
import { fromQwerty, search } from './hangul.js';
import { downloadUrl, escapeHtml, fileUrl, isImage, listHtml, pagesHtml, quickHtml, railHtml, rowHtml, viewable } from './list.js';
import { searchPages, wordsOn } from './pages.js';
import { clearRecent, isFavorite, onChange, remember, saved, toggleFavorite } from './saved.js';

const $ = (id) => document.getElementById(id);
const list = $('list'), bar = $('bar'), input = $('q'), rail = $('rail'), results = $('results');
const SITE = document.title;

let { docs, pages: pagesFile } = JSON.parse($('data').textContent);
let rows = [];      // in display order
let active = -1;    // row picked with the keyboard
let current = null; // the open document

const docOf = (row) => docs[row.dataset.i];

// ── Rendering the list ─────────────────────────────────────

function collectRows() {
  rows = [...results.querySelectorAll('.row')];
  markFavorites();
  markCurrent();
}

// ── Favorites and recent ───────────────────────────────────

const quick = $('quick');

function renderQuick() {
  quick.innerHTML = quickHtml(docs, saved);
  quick.hidden = !!input.value.trim();
  markCurrent();
}

function markFavorites() {
  for (const row of rows) row.nextElementSibling?.setAttribute('aria-pressed', isFavorite(docOf(row).path));
  $('favorite').setAttribute('aria-pressed', !!current && isFavorite(current.path));
}

function star(doc) {
  const before = quick.offsetHeight;
  toggleFavorite(doc.path);
  markFavorites();
  renderQuick();
  list.scrollTop += list.scrollTop > bar.offsetTop ? quick.offsetHeight - before : 0; // keep the list still under the pointer
}

results.addEventListener('click', (e) => {
  if (e.target.matches('.star')) star(docOf(e.target.previousElementSibling));
  else if (e.target.matches('.spark')) askGemini(docOf(e.target.parentElement.firstElementChild));
});

function askGemini(doc) {
  ask({ title: doc.title, name: doc.path.split('/').pop(), ext: doc.ext, url: address(doc) }, async () => {
    if (!pages) await loadPages();
    return pages?.[docs.indexOf(doc)];
  });
}
$('ask-open').addEventListener('click', () => current && askGemini(current));
$('favorite').addEventListener('click', () => current && star(current));
quick.addEventListener('click', (e) => {
  if (e.target.id !== 'clear-recent') return;
  clearRecent();
  renderQuick();
});
onChange(() => { markFavorites(); renderQuick(); });


function markCurrent() {
  for (const row of rows) {
    const same = row.classList.contains('page') ? row.getAttribute('href') === location.hash : docOf(row) === current;
    row.toggleAttribute('aria-current', same);
  }
  for (const link of $('quick').querySelectorAll('a')) link.toggleAttribute('aria-current', docOf(link) === current);
}

// The text of all pages (about 0.5 MB) is fetched quietly after the list is on screen.
let pages = null;
let loading = null;
const loadPages = () => (loading ??= fetch(pagesFile)
  .then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
  .then((list) => { pages = list; if (input.value.trim()) render(); })
  .catch((error) => { console.error(error); loading = null; }));

let inside = []; // documents with matching pages
let searched = '';

function renderSearch(query) {
  let found = search(docs, query);
  inside = pages ? searchPages(pages, query) : [];
  if (found.corrected && inside.length) found = { hits: [], query }; // a real English word, not a forgotten 한/영 key
  else if (!found.hits.length && !inside.length && pages && /[a-z]/i.test(query)) {
    const korean = fromQwerty(query);
    inside = searchPages(pages, korean);
    if (inside.length) found = { hits: [], query: korean, corrected: true };
  } else if (found.corrected && pages) inside = searchPages(pages, found.query);
  searched = found.query;
  const total = inside.reduce((n, d) => n + d.hits.length, 0);
  const parts = [];
  if (found.hits.length) parts.push(`제목 ${found.hits.length}개`);
  if (total) parts.push(`본문 ${total}쪽`);
  if (!pages) parts.push('본문 찾는 중…');
  $('status').textContent = `${found.corrected ? `‘${found.query}’ 검색: ` : ''}${parts.join(' · ') || '결과 없음'}`;
  if (!pages) loadPages();
  const position = new Map(docs.map((doc, i) => [doc, i]));
  const titles = found.hits.map((h) => rowHtml(h.doc, position.get(h.doc), h.marks)).join('');
  const label = (text) => (titles && inside.length ? `<h2 class="kind">${text}</h2>` : '');
  results.innerHTML = titles || inside.length
    ? `${titles ? `${label('제목')}<ul class="hits">${titles}</ul>` : ''}${label('본문')}${inside.map((d) => pagesHtml(docs[d.index], d, searched)).join('')}`
    : pages ? `<div class="empty"><strong>‘${escapeHtml(query)}’ 결과가 없습니다</strong>다른 낱말이나 초성으로 찾아보세요.</div>` : '';
}

function render() {
  const query = input.value.trim();
  rail.hidden = !!query;
  $('found').hidden = !query;
  quick.hidden = !!query;
  jumped = null;
  if (query) renderSearch(query);
  else results.innerHTML = listHtml(docs);
  collectRows();
  setActive(query && rows.length ? 0 : -1);
  list.scrollTop = Math.min(list.scrollTop, bar.offsetTop);
  spy();
}

function point(i) {
  rows[active]?.classList.remove('active');
  active = i;
  rows[active]?.classList.add('active');
}

function setActive(i) {
  point(i);
  clearTimeout(warmUp);
  if (i >= 0) warmUp = setTimeout(prepare, 250, rows[i]);
}

function showAll() {
  input.value = '';
  render();
  rows.find((row) => docOf(row) === current)?.scrollIntoView({ block: 'nearest' });
}

$('show-all').addEventListener('click', showAll);

results.addEventListener('click', (e) => {
  if (!e.target.matches('.more')) return;
  const section = e.target.closest('.inside');
  const index = Number(section.dataset.i);
  const shown = section.querySelectorAll('.row').length;
  section.outerHTML = pagesHtml(docs[index], inside.find((d) => d.index === index), searched, true);
  const picked = rows[active];
  collectRows();
  active = rows.findIndex((row) => row.getAttribute('href') === picked?.getAttribute('href'));
  results.querySelectorAll(`.inside[data-i="${index}"] .row`)[shown]?.focus({ preventScroll: true });
});

// ── ㄱㄴㄷ shortcuts ──────────────────────────────────────

let jumped = null; // Letter just pressed: stays marked even when the list is too short to scroll it to the top.

// In columns the whole list is on screen, so a letter is pointed out rather than scrolled to.
const left = (row) => Math.round(row.getBoundingClientRect().left);
const inColumns = () => rows.length > 1 && left(rows[0]) !== left(rows[rows.length - 1]);

function jump(letter) {
  jumped = letter;
  const section = results.querySelector(`[data-letter="${letter}"]`);
  section?.scrollIntoView({ block: inColumns() ? 'nearest' : 'start' });
  spy();
}

function spy() {
  if (rail.hidden) return;
  const edge = bar.getBoundingClientRect().bottom + 1;
  let letter = jumped;
  if (!letter && list.scrollTop > 0 && !inColumns()) {
    for (const s of results.querySelectorAll('.letter')) {
      if (s.getBoundingClientRect().top <= edge) letter = s.dataset.letter;
    }
  }
  for (const b of rail.children) b.toggleAttribute('aria-current', b.textContent === letter);
  for (const s of results.querySelectorAll('.letter')) s.classList.toggle('here', s.dataset.letter === jumped);
}

rail.addEventListener('click', (e) => {
  const button = e.target.closest('button:enabled');
  if (button) jump(button.textContent);
});
// Follow a finger dragged across the letters.
rail.addEventListener('pointermove', (e) => {
  if (!e.buttons) return;
  const button = document.elementFromPoint(e.clientX, rail.getBoundingClientRect().top + 20)?.closest('#rail button:enabled');
  if (button && button.textContent !== jumped) jump(button.textContent);
});
list.addEventListener('scroll', spy, { passive: true });
for (const type of ['wheel', 'touchmove', 'keydown']) {
  list.addEventListener(type, (e) => { if (!rail.contains(e.target)) jumped = null; }, { passive: true });
}

// ── Opening and closing ─────────────────────────────────────────

let viewer;
const loadViewer = () => (viewer ??= import('./viewer.js'));
const address = (doc) => new URL(fileUrl(doc), document.baseURI).href;

// Start fetching a document as soon as it looks like it will be opened.
let warmUp;
async function prepare(row) {
  const doc = docOf(row);
  if (doc === current || doc.ext !== 'pdf' || navigator.connection?.saveData) return;
  (await loadViewer()).prepare(address(doc));
}
list.addEventListener('pointerover', (e) => {
  const row = e.target.closest('a[data-i]');
  clearTimeout(warmUp);
  if (row && e.pointerType === 'mouse') warmUp = setTimeout(prepare, 70, row);
});
list.addEventListener('pointerdown', (e) => {
  const row = e.target.closest('a[data-i]');
  if (row && e.pointerType === 'mouse') prepare(row);
});

async function route() {
  let path = '';
  const [file, options] = location.hash.replace(/^#\/?/, '').split('?');
  try { path = decodeURIComponent(file).normalize('NFC'); } catch { /* malformed link */ }
  const target = new URLSearchParams(options);
  const page = Number(target.get('p')) || 0;
  const query = target.get('q') ?? '';
  const doc = docs.find((d) => d.path === path && viewable(d)) ?? null;
  if (path && !doc) history.replaceState(null, '', location.pathname + location.search);
  const place = async () => {
    if (!page) return null;
    if (query && !pages) await loadPages();
    return { page, query, words: query && pages ? wordsOn(pages[docs.indexOf(doc)]?.[page - 1] ?? '', query) : [] };
  };
  if (doc === current) {
    markCurrent();
    if (doc) point(rows.findIndex((row) => row.hasAttribute('aria-current')));
    if (doc && page) {
      const [{ goTo }, spot] = await Promise.all([loadViewer(), place()]);
      if (current === doc) goTo(spot);
    }
    return;
  }

  const previous = current;
  current = doc;
  document.body.classList.toggle('reading', !!doc);
  document.title = doc ? `${doc.title} · ${SITE}` : SITE;
  $('viewer').hidden = !doc;
  markCurrent();
  const shown = rows.find((row) => row.hasAttribute('aria-current')) ?? rows.find((row) => docOf(row) === (doc ?? previous));
  if (doc && shown) point(rows.indexOf(shown));
  shown?.scrollIntoView({ block: 'nearest' });

  if (doc) {
    $('doc-title').textContent = doc.title;
    remember(doc.path); // shown once the document is closed, so links don't move while browsing
    markFavorites();
    $('open-raw').href = $('download').href = downloadUrl(doc);
    $('download').download = doc.path.split('/').pop();
    $('scroller').focus({ preventScroll: true });
    const [{ open }, spot] = await Promise.all([loadViewer(), place()]);
    if (current === doc) open(address(doc), { image: isImage(doc), spot });
  } else {
    renderQuick();
    (await loadViewer()).close();
    if (!current) shown?.focus({ preventScroll: true });
  }
}

function closeDoc() {
  history.pushState(null, '', location.pathname + location.search);
  route();
}

$('close').addEventListener('click', closeDoc);
addEventListener('hashchange', route);

// ── Keyboard ──────────────────────────────────────────────

// Searching every page takes a moment on slow phones, so wait for a short pause in typing.
let waiting = 0;
input.addEventListener('input', () => {
  clearTimeout(waiting);
  waiting = setTimeout(settle, pages && input.value.trim() ? 80 : 0);
});
function settle() {
  if (!waiting) return;
  clearTimeout(waiting);
  waiting = 0;
  render();
}

function openActive() {
  settle();
  rows[active]?.click();
}

input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    settle();
    if (e.isComposing || !rows.length) return; // while composing Korean the same key arrives twice
    const next = active + (e.key === 'ArrowDown' ? 1 : -1);
    setActive(Math.max(0, Math.min(rows.length - 1, next)));
    rows[active].scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter') {
    if (e.isComposing) input.addEventListener('compositionend', openActive, { once: true });
    else openActive();
  }
});

addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  const typing = e.target.matches?.('input');
  const command = e.ctrlKey || e.metaKey;
  if ((e.key === '/' && !typing && !command) || (command && e.key.toLowerCase() === 'k')) {
    e.preventDefault();
    input.focus();
    input.select();
  } else if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented) {
    if (current) closeDoc();
    else if (input.value) showAll();
  }
});

// ── Start ──────────────────────────────────────────────────

renderQuick();
collectRows();
route();
if (!current && matchMedia('(hover: hover)').matches) input.focus();

const whenIdle = window.requestIdleCallback ?? setTimeout;
whenIdle(async () => {
  loadViewer();
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'vendor/pretendard/pretendard.css' }));

  // The page itself may be a few minutes old; pick up documents added since.
  const latest = await fetch('index.json', { cache: 'no-cache' }).then((r) => r.ok && r.text()).catch(() => null);
  if (!latest || latest === $('data').textContent) {
    if (!navigator.connection?.saveData) loadPages();
    return;
  }
  const open = current?.path;
  ({ docs, pages: pagesFile } = JSON.parse(latest));
  pages = loading = null;
  current = docs.find((doc) => doc.path === open) ?? null;
  $('count').textContent = `문서 ${docs.length}개`;
  rail.innerHTML = railHtml(docs);
  const top = list.scrollTop;
  renderQuick();
  render();
  list.scrollTop = top;
  loadPages();
});
