import { search } from './hangul.js';
import { downloadUrl, escapeHtml, fileUrl, isImage, listHtml, railHtml, rowHtml, viewable } from './list.js';

const $ = (id) => document.getElementById(id);
const list = $('list'), bar = $('bar'), input = $('q'), rail = $('rail'), results = $('results');
const SITE = document.title;

let docs = JSON.parse($('data').textContent);
let rows = [];      // in display order
let active = -1;    // row picked with the keyboard
let current = null; // the open document

const docOf = (row) => docs[row.dataset.i];

// ── Rendering the list ─────────────────────────────────────

function collectRows() {
  rows = [...results.querySelectorAll('.row')];
  markCurrent();
}

function markCurrent() {
  for (const row of rows) row.toggleAttribute('aria-current', docOf(row) === current);
}

function renderSearch(query) {
  const found = search(docs, query);
  $('status').textContent = found.corrected
    ? `‘${found.query}’ 검색 결과 ${found.hits.length}개`
    : `${found.hits.length}개 찾음`;
  const position = new Map(docs.map((doc, i) => [doc, i]));
  results.innerHTML = found.hits.length
    ? `<ul class="hits">${found.hits.map((h) => rowHtml(h.doc, position.get(h.doc), h.marks)).join('')}</ul>`
    : `<div class="empty"><strong>‘${escapeHtml(query)}’ 문서가 없습니다</strong>제목 일부나 초성, 폴더 이름으로 찾아보세요.</div>`;
}

function render() {
  const query = input.value.trim();
  rail.hidden = !!query;
  $('found').hidden = !query;
  jumped = null;
  if (query) renderSearch(query);
  else results.innerHTML = listHtml(docs);
  collectRows();
  setActive(query && rows.length ? 0 : -1);
  list.scrollTop = Math.min(list.scrollTop, bar.offsetTop);
  spy();
}

function setActive(i) {
  rows[active]?.classList.remove('active');
  active = i;
  rows[active]?.classList.add('active');
  clearTimeout(warmUp);
  if (i >= 0) warmUp = setTimeout(prepare, 250, rows[i]);
}

function showAll() {
  input.value = '';
  render();
  rows.find((row) => docOf(row) === current)?.scrollIntoView({ block: 'nearest' });
}

$('show-all').addEventListener('click', showAll);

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
results.addEventListener('pointerover', (e) => {
  const row = e.target.closest('.row');
  clearTimeout(warmUp);
  if (row && e.pointerType === 'mouse') warmUp = setTimeout(prepare, 70, row);
});
results.addEventListener('pointerdown', (e) => {
  const row = e.target.closest('.row');
  if (row && e.pointerType === 'mouse') prepare(row);
});

async function route() {
  let path = '';
  try { path = decodeURIComponent(location.hash.replace(/^#\/?/, '')).normalize('NFC'); } catch { /* malformed link */ }
  const doc = docs.find((d) => d.path === path && viewable(d)) ?? null;
  if (path && !doc) history.replaceState(null, '', location.pathname + location.search);
  if (doc === current) return;

  const previous = current;
  current = doc;
  document.body.classList.toggle('reading', !!doc);
  document.title = doc ? `${doc.title} · ${SITE}` : SITE;
  $('viewer').hidden = !doc;
  markCurrent();
  const shown = rows.find((row) => docOf(row) === (doc ?? previous));
  shown?.scrollIntoView({ block: 'nearest' });

  if (doc) {
    $('doc-title').textContent = doc.title;
    $('open-raw').href = $('download').href = downloadUrl(doc);
    $('download').download = doc.path.split('/').pop();
    $('scroller').focus({ preventScroll: true });
    const { open } = await loadViewer();
    if (current === doc) open(address(doc), { image: isImage(doc) });
  } else {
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

input.addEventListener('input', render);

function openActive() {
  rows[active]?.click();
}

input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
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

collectRows();
route();
if (!current && matchMedia('(hover: hover)').matches) input.focus();

const whenIdle = window.requestIdleCallback ?? setTimeout;
whenIdle(async () => {
  loadViewer();
  document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: 'vendor/pretendard/pretendard.css' }));

  // The page itself may be a few minutes old; pick up documents added since.
  const latest = await fetch('index.json', { cache: 'no-cache' }).then((r) => r.ok && r.text()).catch(() => null);
  if (!latest || latest === $('data').textContent) return;
  const open = current?.path;
  docs = JSON.parse(latest);
  current = docs.find((doc) => doc.path === open) ?? null;
  $('count').textContent = `문서 ${docs.length}개`;
  rail.innerHTML = railHtml(docs);
  const top = list.scrollTop;
  render();
  list.scrollTop = top;
});
