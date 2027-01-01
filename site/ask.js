// Hands a document and a prepared Korean question to Gemini.
// A website cannot attach a file to another site's chat, so: phones share the file to the
// Gemini app; computers get the question on the clipboard, the file downloaded, and Gemini opened.
import { introduction, questions } from './prompts.js';

const GEMINI = 'https://gemini.google.com/app';
const $ = (id) => document.getElementById(id);
const dialog = $('ask'), text = $('ask-text'), kinds = $('ask-kinds'), paste = $('ask-paste'), go = $('ask-go'), other = $('ask-other'), steps = $('ask-steps');

const TYPES = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
const phone = matchMedia('(pointer: coarse)').matches;
const pasteKey = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘V' : 'Ctrl+V';

let doc = null;    // { title, name, ext, url, pages }
let file = null;   // ready to share, on phones
let chosen = 0;
let edited = false;

kinds.innerHTML = questions.map(([name], i) => `<button type="button" data-i="${i}">${name}</button>`).join('');

const canShare = () => phone && !paste.checked && !!file && !!navigator.canShare?.({ files: [file] });

function fill() {
  text.value = `${introduction(doc.title, paste.checked)}\n\n${questions[chosen][1] || '질문: '}`;
  edited = false;
}

function draw() {
  for (const b of kinds.children) b.setAttribute('aria-pressed', Number(b.dataset.i) === chosen);
  const share = canShare();
  go.textContent = share ? 'Gemini로 공유' : '복사하고 Gemini 열기';
  other.hidden = !share;
  const list = share
    ? ['공유 창에서 <b>Gemini</b>를 고르면 파일이 첨부됩니다.', '질문이 비어 있으면 붙여 넣으세요. 복사해 두었습니다.']
    : paste.checked
      ? [`Gemini 채팅창에 붙여 넣으세요 (<b>${phone ? '길게 누르기' : pasteKey}</b>). 본문까지 함께 들어갑니다.`]
      : [`Gemini 채팅창에 질문을 붙여 넣으세요 (<b>${phone ? '길게 누르기' : pasteKey}</b>).`, phone ? '함께 내려받은 파일을 <b>+</b> 버튼으로 첨부하세요.' : '함께 내려받은 파일을 채팅창에 끌어다 놓으세요.'];
  steps.innerHTML = list.map((step) => `<li>${step}</li>`).join('');
}

const body = () => doc.pages.map((page, i) => `[${i + 1}쪽]\n${typeof page === 'string' ? page : page[0]}`).join('\n\n');
const message = () => (paste.checked ? `${text.value.trim()}\n\n--- 본문 ---\n${body()}` : text.value.trim());

function copy() {
  return navigator.clipboard.writeText(message()).catch(() => { // older browsers
    const area = Object.assign(document.createElement('textarea'), { value: message() });
    dialog.append(area);
    area.select();
    document.execCommand('copy');
    area.remove();
  });
}

async function openGemini() {
  await copy();
  if (!paste.checked) {
    const link = Object.assign(document.createElement('a'), { href: doc.url, download: doc.name });
    dialog.append(link);
    link.click();
    link.remove();
  }
  open(GEMINI, '_blank', 'noopener,noreferrer');
}

go.addEventListener('click', () => {
  if (!canShare()) return openGemini();
  copy(); // not awaited: sharing has to start straight from the tap
  return navigator.share({ files: [file], text: text.value.trim() }).catch((error) => {
    if (error.name !== 'AbortError') openGemini();
  });
});
other.addEventListener('click', openGemini);

kinds.addEventListener('click', (e) => {
  const button = e.target.closest('button');
  if (!button) return;
  chosen = Number(button.dataset.i);
  fill();
  draw();
  if (!questions[chosen][1]) {
    text.focus();
    text.setSelectionRange(text.value.length, text.value.length);
  }
});
text.addEventListener('input', () => { edited = true; });
paste.addEventListener('change', () => {
  // Swap only the opening lines, so a question already typed is kept.
  const before = introduction(doc.title, !paste.checked);
  if (edited && text.value.startsWith(before)) text.value = introduction(doc.title, paste.checked) + text.value.slice(before.length);
  else if (!edited) fill();
  draw();
});
$('ask-close').addEventListener('click', () => dialog.close());
dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });

/** `loadPages` resolves to the text of the document's pages, if it has any. */
export function ask(next, loadPages) {
  doc = { ...next, pages: [] };
  file = null;
  chosen = 0;
  paste.checked = false;
  paste.disabled = true;
  $('ask-title').textContent = doc.title;
  fill();
  draw();
  dialog.showModal();
  const mine = doc;
  loadPages().then((pages) => {
    if (doc !== mine || !pages?.length) return;
    doc.pages = pages;
    paste.disabled = false;
  });
  if (!phone || !navigator.canShare) return;
  go.disabled = true; // the file has to be at hand before the tap
  fetch(doc.url).then((r) => { if (!r.ok) throw new Error(r.status); return r.blob(); })
    .then((blob) => { if (doc === mine) file = new File([blob], doc.name, { type: TYPES[doc.ext] ?? blob.type }); })
    .catch(console.error)
    .finally(() => { if (doc === mine) { go.disabled = false; draw(); } });
}
