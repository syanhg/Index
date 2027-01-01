import { GROUPS, groupOf, search } from './hangul.js';

const $ = (id) => document.getElementById(id);
const list = $('list'), bar = $('bar'), input = $('q'), rail = $('rail'), status = $('status'), results = $('results');

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

const encodePath = (path) => path.split('/').map(encodeURIComponent).join('/');
const IMAGES = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
const viewable = (doc) => doc.ext === 'pdf' || IMAGES.includes(doc.ext);
const fileUrl = (doc) => `docs/${encodePath(doc.path)}`;

let docs = [];
let rows = [];     // in display order
let active = -1;   // row picked with the keyboard
let current = null; // the open document

// ── Rendering the list ─────────────────────────────────────────

function highlight(title, marks) {
  const parts = [];
  let at = 0;
  for (const [from, to] of [...marks].sort((a, b) => a[0] - b[0])) {
    if (to <= at) continue;
    const start = Math.max(from, at);
    parts.push(title.slice(at, start), el('mark', { textContent: title.slice(start, to) }));
    at = to;
  }
  return [...parts, title.slice(at)];
}

function row(doc, marks = []) {
  const title = el('span', { className: 'title' }, ...highlight(doc.title, marks));
  if (doc.version) title.append(el('span', { className: 'version', textContent: doc.version }));
  if (doc.ext && doc.ext !== 'pdf') title.append(el('span', { className: 'ext', textContent: doc.ext }));
  const link = el('a', { className: 'row', href: viewable(doc) ? `#/${encodePath(doc.path)}` : fileUrl(doc) },
    title, el('span', { className: 'meta', textContent: doc.dir }));
  link.doc = doc;
  if (doc === current) link.setAttribute('aria-current', 'true');
  return el('li', {}, link);
}

function renderIndex() {
  results.replaceChildren();
  let letter, items;
  for (const doc of docs) { // already sorted, so each letter is one run
    if (groupOf(doc.title) !== letter) {
      letter = groupOf(doc.title);
      items = el('ul');
      const section = el('section', { className: 'letter' }, el('h2', { textContent: letter }), items);
      section.dataset.letter = letter;
      results.append(section);
    }
    items.append(row(doc));
  }
  if (!docs.length) {
    results.append(el('div', { className: 'empty' },
      el('strong', { textContent: '아직 문서가 없습니다' }), '저장소의 docs 폴더에 PDF를 올리면 여기에 나타납니다.'));
  }
}

function renderSearch(query) {
  const found = search(docs, query);
  status.textContent = found.corrected
    ? `‘${found.query}’ 검색 결과 ${found.hits.length}개`
    : `${found.hits.length}개 찾음`;
  results.replaceChildren(found.hits.length
    ? el('ul', {}, ...found.hits.map((h) => row(h.doc, h.marks)))
    : el('div', { className: 'empty' },
      el('strong', { textContent: `‘${query}’ 문서가 없습니다` }), '제목 일부나 초성, 폴더 이름으로 찾아보세요.'));
}

function render() {
  const query = input.value.trim();
  rail.hidden = !!query;
  status.hidden = !query;
  if (query) renderSearch(query);
  else renderIndex();
  rows = [...results.querySelectorAll('.row')];
  setActive(query && rows.length ? 0 : -1);
  list.scrollTop = Math.min(list.scrollTop, bar.offsetTop);
  spy();
}

function setActive(i) {
  rows[active]?.classList.remove('active');
  active = i;
  rows[active]?.classList.add('active');
}

// ── ㄱㄴㄷ shortcuts ──────────────────────────────────────

let jumped = null; // Letter just pressed: stays marked even when the list is too short to scroll it to the top.

function buildRail() {
  const present = new Set(docs.map((d) => groupOf(d.title)));
  rail.replaceChildren(...GROUPS.map((letter) => el('button', {
    type: 'button', textContent: letter, disabled: !present.has(letter),
    ariaLabel: letter === 'A' ? '영문' : letter === '#' ? '숫자와 기타' : letter,
  })));
}

function jump(letter) {
  jumped = letter;
  results.querySelector(`[data-letter="${letter}"]`)?.scrollIntoView();
  spy();
}

function spy() {
  if (rail.hidden) return;
  const edge = bar.getBoundingClientRect().bottom + 1;
  let letter = jumped;
  if (!letter && list.scrollTop > 0) {
    for (const s of results.querySelectorAll('.letter')) {
      if (s.getBoundingClientRect().top <= edge) letter = s.dataset.letter;
    }
  }
  for (const b of rail.children) b.toggleAttribute('aria-current', b.textContent === letter);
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

async function route() {
  let path = '';
  try { path = decodeURIComponent(location.hash.replace(/^#\/?/, '')).normalize('NFC'); } catch { /* malformed link */ }
  const doc = docs.find((d) => d.path === path && viewable(d)) ?? null;
  if (path && !doc) history.replaceState(null, '', location.pathname + location.search);
  if (doc === current) return;

  const previous = current;
  current = doc;
  document.body.classList.toggle('reading', !!doc);
  document.title = doc ? `${doc.title} · Index` : 'Index';
  $('viewer').hidden = !doc;
  for (const r of rows) r.toggleAttribute('aria-current', r.doc === doc);
  const shown = rows.find((r) => r.doc === (doc ?? previous));
  shown?.scrollIntoView({ block: 'nearest' });

  if (doc) {
    $('doc-title').textContent = doc.title;
    $('open-raw').href = $('download').href = fileUrl(doc);
    $('download').download = doc.path.split('/').pop();
    $('scroller').focus({ preventScroll: true });
    const { open } = await loadViewer();
    if (current === doc) open(new URL(fileUrl(doc), document.baseURI).href, { image: doc.ext !== 'pdf' });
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
    else if (input.value) { input.value = ''; render(); }
  }
});

// ── Start ────────────────────────────────────────────────

try {
  const response = await fetch('index.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(response.status);
  const data = await response.json();
  docs = data.docs;
  $('count').textContent = `문서 ${docs.length.toLocaleString('ko')}개`;
  if (data.upload) {
    $('upload').href = data.upload;
    $('footer').hidden = false;
  }
  buildRail();
  render();
  route();
  if (!current && matchMedia('(hover: hover)').matches) input.focus();
  (window.requestIdleCallback ?? setTimeout)(loadViewer);
} catch (error) {
  console.error(error);
  results.replaceChildren(el('div', { className: 'empty' },
    el('strong', { textContent: '목록을 불러오지 못했습니다' }), '잠시 후 새로고침해 주세요.'));
}
