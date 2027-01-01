// Document viewer built on PDF.js.
const base = new URL('vendor/pdfjs/', import.meta.url).href;
const $ = (id) => document.getElementById(id);

const styles = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `${base}pdf_viewer.css` });
const styled = new Promise((resolve) => { styles.onload = styles.onerror = resolve; });
document.head.prepend(styles); // first, so style.css can override it

const pdfjs = await import(`${base}pdf.min.mjs`);
const { EventBus, PDFFindController, PDFLinkService, PDFViewer, LinkTarget } = await import(`${base}pdf_viewer.mjs`);
await styled;
pdfjs.GlobalWorkerOptions.workerSrc = `${base}pdf.worker.min.mjs`;

const scroller = $('scroller'), message = $('message'), progress = $('progress');
const pageInput = $('page'), findBar = $('find'), findInput = $('find-q'), findCount = $('find-count');
const image = $('image');
const phone = matchMedia('(max-width: 640px)');

const bus = new EventBus();
const links = new PDFLinkService({ eventBus: bus, externalLinkTarget: LinkTarget.BLANK, externalLinkRel: 'noopener noreferrer' });
const finder = new PDFFindController({ eventBus: bus, linkService: links });
const view = new PDFViewer({
  container: scroller,
  eventBus: bus,
  linkService: links,
  findController: finder,
  annotationMode: pdfjs.AnnotationMode.ENABLE,
  removePageBorders: phone.matches,
});
links.setViewer(view);

let task = null;

const fit = () => { view.currentScaleValue = phone.matches ? 'page-width' : 'auto'; };

function reset() {
  task?.destroy();
  task = null;
  view.setDocument(null);
  links.setDocument(null);
  finder.setDocument(null);
  closeFind();
  image.hidden = message.hidden = progress.hidden = true;
  image.replaceChildren();
  $('viewer').classList.remove('is-image');
  pageInput.value = $('pages').textContent = $('zoom-fit').textContent = '';
}

export const close = reset;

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
  reset();
  if (options.image) return openImage(url);
  const mine = task = pdfjs.getDocument({
    url,
    cMapUrl: `${base}cmaps/`, // needed for Korean PDFs without embedded fonts
    standardFontDataUrl: `${base}standard_fonts/`,
    wasmUrl: `${base}wasm/`,
    iccUrl: `${base}iccs/`,
  });
  progress.style.width = '8%';
  progress.hidden = false;
  mine.onProgress = ({ loaded, total }) => {
    if (task === mine && total) progress.style.width = `${Math.max(8, Math.min(100, loaded / total * 100))}%`;
  };
  mine.onPassword = (submit, reason) => {
    const again = reason === pdfjs.PasswordResponses.INCORRECT_PASSWORD;
    const password = prompt(again ? '비밀번호가 맞지 않습니다. 다시 입력해 주세요.' : '비밀번호가 걸린 문서입니다. 비밀번호를 입력해 주세요.');
    submit(password ?? new Error('cancelled'));
  };
  try {
    const pdf = await mine.promise;
    if (task !== mine) return;
    view.setDocument(pdf);
    links.setDocument(pdf);
    finder.setDocument(pdf);
    $('pages').textContent = `/ ${pdf.numPages}`;
    pageInput.value = 1;
  } catch (error) {
    if (task !== mine) return;
    console.error(error);
    showError(url);
  } finally {
    if (task === mine) progress.hidden = true;
  }
}

// ── Pages and zoom ──────────────────────────────────────

bus.on('pagesinit', () => { fit(); scroller.scrollTop = 0; });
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

const find = (type, findPrevious = false) => bus.dispatch('find', {
  source: window, type, query: findInput.value, caseSensitive: false, entireWord: false, highlightAll: true, findPrevious,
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

addEventListener('keydown', (e) => {
  if (!task) return;
  const command = e.ctrlKey || e.metaKey;
  if (command && e.key.toLowerCase() === 'f') openFind();
  else if (command && (e.key === '=' || e.key === '+')) view.increaseScale();
  else if (command && e.key === '-') view.decreaseScale();
  else if (command && e.key === '0') fit();
  else if (e.key === 'Escape' && !findBar.hidden && !e.isComposing) closeFind();
  else return;
  e.preventDefault();
}, { capture: true });
