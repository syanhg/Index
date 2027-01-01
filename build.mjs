// Scans docs/ and writes the static site to _site/.
import { cp, mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join, dirname, extname } from 'node:path';
import { compareTitles } from './site/hangul.js';

const OUT = '_site';

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (entry.name.startsWith('.') || entry.name === 'README.md') continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

await rm(OUT, { recursive: true, force: true });
await cp('site', OUT, { recursive: true });

// Korean filenames uploaded from a Mac arrive decomposed (NFD); store them composed.
const docs = [];
for await (const source of walk('docs')) {
  const path = source.split('\\').join('/').slice('docs/'.length).normalize('NFC');
  const parts = path.split('/');
  const file = parts.pop();
  const ext = extname(file);
  await mkdir(dirname(join(OUT, 'docs', path)), { recursive: true });
  await cp(source, join(OUT, 'docs', path));
  docs.push({
    title: file.slice(0, file.length - ext.length).replace(/[_\s]+/g, ' ').trim(),
    dir: parts.join(' / '),
    ext: ext.slice(1).toLowerCase(),
    path,
  });
}
docs.sort((a, b) => compareTitles(a.title, b.title) || compareTitles(a.path, b.path));

const repo = process.env.GITHUB_REPOSITORY;
const branch = process.env.GITHUB_REF_NAME ?? 'main';
await writeFile(join(OUT, 'index.json'), JSON.stringify({
  upload: repo ? `https://github.com/${repo}/upload/${branch}/docs` : null,
  docs,
}));

const pdfjs = 'node_modules/pdfjs-dist';
const font = 'node_modules/pretendard/dist/web/variable';
for (const [from, to] of [
  [`${pdfjs}/legacy/build/pdf.min.mjs`, 'vendor/pdfjs/pdf.min.mjs'],
  [`${pdfjs}/legacy/build/pdf.worker.min.mjs`, 'vendor/pdfjs/pdf.worker.min.mjs'],
  [`${pdfjs}/legacy/web/pdf_viewer.mjs`, 'vendor/pdfjs/pdf_viewer.mjs'],
  [`${pdfjs}/legacy/web/pdf_viewer.css`, 'vendor/pdfjs/pdf_viewer.css'],
  [`${pdfjs}/legacy/web/images`, 'vendor/pdfjs/images'],
  [`${pdfjs}/cmaps`, 'vendor/pdfjs/cmaps'],
  [`${pdfjs}/standard_fonts`, 'vendor/pdfjs/standard_fonts'],
  [`${pdfjs}/wasm`, 'vendor/pdfjs/wasm'],
  [`${pdfjs}/iccs`, 'vendor/pdfjs/iccs'],
  [`${pdfjs}/LICENSE`, 'vendor/pdfjs/LICENSE'],
  [`${font}/pretendardvariable-dynamic-subset.css`, 'vendor/pretendard/pretendard.css'],
  [`${font}/woff2-dynamic-subset`, 'vendor/pretendard/woff2-dynamic-subset'],
]) await cp(from, join(OUT, to), { recursive: true });

console.log(`${docs.length} documents → ${OUT}/`);
