// Document viewer built on PDF.js.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.min.mjs';
import { EventBus, FindState, PDFFindController, PDFLinkService, PDFViewer, LinkTarget } from 'pdfjs-dist/legacy/web/pdf_viewer.mjs';

const base = new URL('vendor/pdfjs/', document.baseURI).href;
const $ = (id) => document.getElementById(id);

const styles = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `${base}pdf_viewer.css` });
const styled = new Promise((resolve) => { styles.onload = styles.onerror = resolve; });
document.head.prepend(styles); // first, so the page's own styles can override it
pdfjs.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.min.mjs`;
const worker = new pdfjs.PDFWorker(); // one worker for every document; starting it is slow
await styled;

const scroller = $('scroller'), message = $('message'), progress = $('progress');
const pageInput = $('page'), findBar = $('find'), findInput = $('find-q'), findCount = $('find-count');
const image = $('image');
const phone = matchMedia('(max-width: 640px)');

const bus = new EventBus();
const links = new PDFLinkService({ eventBus: bus, externalLinkTarget: LinkTarget.BLANK, externalLinkRel: 'noopener noreferrer' });
const finder = new PDFFindController({ eventBus: bus, linkService: links });

// Show a match with its whole page when that fits (most documents are slides).
const scrollToMatch = finder.scrollMatchIntoView;
finder.scrollMatchIntoView = (match) => scrollToMatch.call(finder, {
  ...match, element: match.element && { scrollIntoView: () => reveal(match.element) },
});
function reveal(element) {
  const box = scroller.getBoundingClientRect();
  const page = element.closest('.page').getBoundingClientRect();
  const word = element.getBoundingClientRect();
  const spare = box.height - page.height;
  scroller.scrollTop += spare >= 0 ? page.top - box.top - Math.min(20, spare / 2) : word.top - box.top - box.height / 3;
  if (word.left < box.left || word.right > box.right) scroller.scrollLeft += word.left - box.left - box.width / 2;
}

const view = new PDFViewer({
  container: scroller,
  eventBus: bus,
  linkService: links,
  findController: finder,
  annotationMode: pdfjs.AnnotationMode.ENABLE,
  removePageBorders: phone.matches,
  imageResourcesPath: `${base}images/`,
});
links.setViewer(view);

// ── Documents ───────────────────────────────────────────

const KEEP = 4; // documents held ready: opened lately, or about to be
const ready = new Map(); // url → doc, least recently used first
let shown = null;

function load(url) {
  let doc = ready.get(url);
  if (doc) {
    ready.delete(url); // moves it to the end
  } else {
    const task = pdfjs.getDocument({
      url,
      worker,
      cMapUrl: `${base}cmaps/`, // needed for Korean PDFs without embedded fonts
      standardFontDataUrl: `${base}standard_fonts/`,
      wasmUrl: `${base}wasm/`,
      iccUrl: `${base}iccs/`,
    });
    doc = { url, task, progress: 0, complete: false, askPassword: null };
    task.onProgress = ({ loaded, total }) => {
      if (total) doc.progress = loaded / total;
      if (shown === doc) showProgress(doc);
    };
    task.onPassword = (submit, reason) => {
      doc.askPassword = () => {
        doc.askPassword = null;
        const again = reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD;
        const password = prompt(again ? '비밀번호가 맞지 않습니다. 다시 입력해 주세요.' : '비밀번호가 걸린 문서입니다. 비밀번호를 입력해 주세요.');
        submit(password ?? new Error('cancelled'));
      };
      if (shown === doc) doc.askPassword(); // only once it is actually opened
    };
    task.promise.catch(() => ready.get(url) === doc && ready.delete(url)); // retry next time
  }
  ready.set(url, doc);
  for (const [key, old] of ready) {
    if (ready.size <= KEEP) break;
    if (old === shown || old === doc) continue;
    ready.delete(key);
    old.task.destroy();
  }
  return doc;
}

export const prepare = load;

function showProgress(doc) {
  progress.style.width = `${Math.max(8, Math.min(100, doc.progress * 100))}%`;
}

const fit = () => { view.currentScaleValue = phone.matches ? 'page-width' : 'auto'; };

export function close() {
  // PDF.js goes on filling in pages after we leave, and would put them in the next
  // document. Only one that has finished can be kept.
  if (shown && !shown.complete) {
    ready.delete(shown.url);
    shown.task.destroy();
  }
  shown = null;
  view.setDocument(null);
  links.setDocument(null);
  finder.setDocument(null);
  closeFind();
  image.hidden = message.hidden = progress.hidden = true;
  image.replaceChildren();
  $('viewer').classList.remove('is-image');
  pageInput.value = $('pages').textContent = $('zoom-fit').textContent = '';
}

function showError(url) {
  const link = Object.assign(document.createElement('a'), { href: url, textContent: '파일로 열기', target: '_blank', rel: 'noopener' });
  message.replaceChildren('문서를 표시하지 못했습니다.', document.createElement('br'), link);
  message.hidden = false;
}

function openImage(url) {
  const picture = Object.assign(new Image(), { src: url, alt: $('doc-title').textContent });
  picture.onclick = () => image.classList.toggle('full'); // fit ↔ actual size
  picture.onerror = () => { if (picture.isConnected) showError(url); };
  image.classList.remove('full');
  image.replaceChildren(picture);
  image.hidden = false;
  $('viewer').classList.add('is-image');
}

export async function open(url, options = {}) {
  close();
  if (options.image) return openImage(url);
  spot = options.spot ?? null;
  const doc = shown = load(url);
  showProgress(doc);
  progress.hidden = false;
  doc.askPassword?.();
  try {
    const pdf = await doc.task.promise;
    if (shown !== doc) return;
    view.setDocument(pdf);
    view.pagesPromise.then(() => { if (shown === doc) doc.complete = true; });
    links.setDocument(pdf);
    $('pages').textContent = `/ ${pdf.numPages}`;
    pageInput.value = 1;
  } catch (error) {
    if (shown !== doc) return;
    console.error(error);
    showError(url);
  } finally {
    if (shown === doc) progress.hidden = true;
  }
}

// ── Pages and zoom ──────────────────────────────────────

let spot = null; // where to go once the document is ready

bus.on('pagesinit', () => {
  fit();
  scroller.scrollTop = 0;
  if (spot) goTo(spot);
});

/** Goes to a page and highlights the words that were searched for. */
export function goTo({ page, query, words }) {
  spot = null;
  if (!view.pdfDocument) return;
  const number = Math.max(1, Math.min(view.pagesCount, page));
  view.currentPageNumber = number;
  pageInput.value = number;
  if (!words.length) return closeFind();
  findBar.hidden = false;
  findInput.value = query;
  expected = number;
  find('', false, words);
}

// The search may begin on a later page if this one spells the word in an unusual way: stay here.
let expected = 0;
bus.on('updatefindcontrolstate', ({ state }) => {
  if (!expected || state === FindState.PENDING) return;
  const number = expected;
  expected = 0;
  if (finder.selected?.pageIdx !== number - 1) view.currentPageNumber = number;
});
bus.on('pagechanging', ({ pageNumber }) => { if (document.activeElement !== pageInput) pageInput.value = pageNumber; });
bus.on('scalechanging', ({ scale }) => { $('zoom-fit').textContent = `${Math.round(scale * 100)}%`; });

pageInput.addEventListener('focus', () => pageInput.select());
pageInput.addEventListener('change', () => {
  const n = parseInt(pageInput.value, 10);
  if (view.pdfDocument && n) view.currentPageNumber = Math.max(1, Math.min(view.pagesCount, n));
  pageInput.value = view.currentPageNumber;
});
pageInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') scroller.focus(); });

$('zoom-in').addEventListener('click', () => view.increaseScale());
$('zoom-out').addEventListener('click', () => view.decreaseScale());
$('zoom-fit').addEventListener('click', () => { view.currentScaleValue = 'page-width'; });

new ResizeObserver(() => {
  const preset = view.currentScaleValue;
  if (view.pdfDocument && isNaN(preset)) view.currentScaleValue = preset;
}).observe(scroller);

// Trackpad pinch or Ctrl+wheel.
scroller.addEventListener('wheel', (e) => {
  if (!e.ctrlKey && !e.metaKey) return;
  e.preventDefault();
  view.updateScale({ scaleFactor: Math.exp(-Math.max(-50, Math.min(50, e.deltaY)) / 100), drawingDelay: 300, origin: [e.clientX, e.clientY] });
}, { passive: false });

new pdfjs.TouchManager({
  container: scroller,
  onPinching: (origin, before, now) => view.updateScale({ scaleFactor: now / before, drawingDelay: 300, origin }),
  signal: new AbortController().signal,
});

// ── Find in document ────────────────────────────────────

let searching = ''; // what the arrows step through
const find = (type, findPrevious = false, words = null) => bus.dispatch('find', {
  source: window, type, query: searching = words ?? (type === 'again' ? searching : findInput.value), caseSensitive: false, entireWord: false, highlightAll: true, findPrevious,
});

function openFind() {
  findBar.hidden = false;
  findInput.focus();
  findInput.select();
}

function closeFind() {
  if (findBar.hidden) return;
  findBar.hidden = true;
  findInput.value = findCount.textContent = '';
  bus.dispatch('findbarclose', { source: window });
  scroller.focus({ preventScroll: true });
}

const showCount = ({ matchesCount: { current, total } }) => {
  findCount.textContent = !findInput.value ? '' : total ? `${current}/${total}` : '없음';
};
bus.on('updatefindmatchescount', showCount);
bus.on('updatefindcontrolstate', showCount);

$('find-open').addEventListener('click', () => (findBar.hidden ? openFind() : closeFind()));
$('find-close').addEventListener('click', closeFind);
$('find-prev').addEventListener('click', () => find('again', true));
findInput.addEventListener('input', () => find(''));
findBar.addEventListener('submit', (e) => { e.preventDefault(); find('again'); });

// ← → turn pages, unless typing or zoomed in far enough to scroll sideways.
const flipping = (e) => !e.target.matches?.('input') && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey
  && scroller.scrollWidth <= scroller.clientWidth + 1;

addEventListener('keydown', (e) => {
  if (!shown || document.querySelector('dialog[open]')) return;
  const command = e.ctrlKey || e.metaKey;
  if (command && e.key.toLowerCase() === 'f') openFind();
  else if (command && (e.key === '=' || e.key === '+')) view.increaseScale();
  else if (command && e.key === '-') view.decreaseScale();
  else if (command && e.key === '0') fit();
  else if (e.key === 'ArrowRight' && flipping(e)) view.nextPage();
  else if (e.key === 'ArrowLeft' && flipping(e)) view.previousPage();
  else if (e.key === 'Escape' && !findBar.hidden && !e.isComposing) closeFind();
  else return;
  e.preventDefault();
}, { capture: true });
