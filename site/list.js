// List markup, shared by the build (which writes the full list into the page)
// and the browser (which redraws it while searching).
import { GROUPS, groupOf } from './hangul.js';

const IMAGES = ['jpg', 'jpeg', 'png', 'webp', 'gif'];
const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
export const escapeHtml = (text) => text.replace(/[&<>"]/g, (c) => ENTITIES[c]);

const encodePath = (path) => path.split('/').map(encodeURIComponent).join('/');
export const fileUrl = (doc) => `docs/${encodePath(doc.path)}`;
export const downloadUrl = (doc) => (doc.original ? `original/${encodePath(doc.path)}` : fileUrl(doc));
export const isImage = (doc) => IMAGES.includes(doc.ext);
export const viewable = (doc) => doc.ext === 'pdf' || isImage(doc);

function highlight(title, marks) {
  let html = '';
  let at = 0;
  for (const [from, to] of [...marks].sort((a, b) => a[0] - b[0])) {
    if (to <= at) continue;
    const start = Math.max(from, at);
    html += `${escapeHtml(title.slice(at, start))}<mark>${escapeHtml(title.slice(start, to))}</mark>`;
    at = to;
  }
  return html + escapeHtml(title.slice(at));
}

/** `index` is the document's position in the full list. */
export function rowHtml(doc, index, marks = []) {
  const href = viewable(doc) ? `#/${encodePath(doc.path)}` : fileUrl(doc);
  const version = doc.version ? ` <small>${escapeHtml(doc.version)}</small>` : '';
  const type = doc.ext && doc.ext !== 'pdf' ? ` <small class="ext">${escapeHtml(doc.ext)}</small>` : '';
  const folder = doc.dir ? `<span class="meta">${escapeHtml(doc.dir)}</span>` : '';
  return `<li><a class="row" href="${escapeHtml(href)}" data-i="${index}"><span class="title">${highlight(doc.title, marks)}${version}${type}</span>${folder}</a></li>`;
}

export function listHtml(docs) {
  if (!docs.length) {
    return '<div class="empty"><strong>아직 문서가 없습니다</strong>저장소의 docs 폴더에 PDF를 올리면 여기에 나타납니다.</div>';
  }
  let html = '';
  let letter;
  docs.forEach((doc, i) => { // already sorted, so each letter is one run
    const group = groupOf(doc.title);
    if (group !== letter) {
      html += `${letter ? '</ul></section>' : ''}<section class="letter" data-letter="${group}"><h2>${group}</h2><ul>`;
      letter = group;
    }
    html += rowHtml(doc, i);
  });
  return `<div class="all">${html}</ul></section></div>`;
}

export function railHtml(docs) {
  const present = new Set(docs.map((doc) => groupOf(doc.title)));
  const label = { A: '영문', '#': '숫자와 기타' };
  return GROUPS.map((letter) => `<button type="button" aria-label="${label[letter] ?? letter}"${present.has(letter) ? '' : ' disabled'}>${letter}</button>`).join('');
}
