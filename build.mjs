// Collects the documents and writes the static site to _site/.
import { execFile } from 'node:child_process';
import { cp, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { availableParallelism } from 'node:os';
import { promisify } from 'node:util';
import { join, dirname, extname, sep } from 'node:path';
import { build, transform } from 'esbuild';
import subsetFont from 'subset-font';
import { compareTitles, GROUPS } from './site/hangul.js';
import { listHtml, railHtml } from './site/list.js';
import { readPages } from './text.mjs';

const OUT = '_site';
const DOCUMENT = /\.(pdf|hwpx?|docx?|xlsx?|pptx?|jpe?g|png|webp|gif)$/i;

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (entry.name.startsWith('.') || entry.name === 'README.md') continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(path);
    else yield path;
  }
}

// Everything in docs/, plus documents uploaded to the top folder. Those come last,
// so a file uploaded again under the same name replaces the older copy.
async function* sources() {
  for await (const path of walk('docs')) yield [path, path.split(sep).slice(1).join('/')];
  for (const name of await readdir('.')) if (DOCUMENT.test(name)) yield [name, name];
}

await rm(OUT, { recursive: true, force: true });
await mkdir(OUT, { recursive: true });

// Korean filenames uploaded from a Mac arrive decomposed (NFD); store them composed.
const found = new Map();
for await (const [source, name] of sources()) {
  const path = name.normalize('NFC');
  const parts = path.split('/');
  const file = parts.pop();
  const ext = extname(file);
  const title = file.slice(0, file.length - ext.length).replace(/[_\s]+/g, ' ').trim();
  const [, label, version] = title.match(/^(.+?) ?\bve+r\.? ?(\d[\d.]*)$/i) ?? [null, title];
  found.set(path, {
    source,
    title: label,
    version: version && `ver.${version}`,
    dir: parts.join(' / '),
    ext: ext.slice(1).toLowerCase(),
    path,
  });
}
const entries = [...found.values()].sort((a, b) => compareTitles(a.title, b.title) || compareTitles(a.path, b.path));

// ── Documents ───────────────────────────────────────────

// Reorders a PDF, without loss, so its first page can be shown before the rest arrives.
const run = promisify(execFile);
const hasQpdf = await run('qpdf', ['--version']).then(() => true, () => false);
if (!hasQpdf) console.warn('qpdf not found: PDFs are copied as they are and open more slowly');

const HUGE = 15 * 2 ** 20;

async function publish(entry) {
  const { source, path, ext } = entry;
  const target = join(OUT, 'docs', path);
  await mkdir(dirname(target), { recursive: true });
  if (hasQpdf && ext === 'pdf' && !(await readFile(source)).includes('/ByteRange')) { // rewriting would void a signature
    const args = ['--linearize', '--object-streams=generate', '--warning-exit-0', source, target];
    const { size } = await stat(source);
    if (size > HUGE) { // view a copy with compressed pictures, download the original
      const smaller = await run('qpdf', ['--optimize-images', ...args]).then(() => stat(target), () => null);
      if (smaller && smaller.size < size * 0.7) {
        const original = join(OUT, 'original', path);
        await mkdir(dirname(original), { recursive: true });
        await cp(source, original);
        entry.original = true;
        return true;
      }
    }
    if (await run('qpdf', args).then(() => true, () => false)) return true;
  }
  await cp(source, target); // also locked or damaged files
  return false;
}

const queue = [...entries];
let reordered = 0;
await Promise.all(Array.from({ length: availableParallelism() }, async () => {
  for (let entry; (entry = queue.pop());) {
    if (await publish(entry)) reordered += 1;
    entry.pages = await readPages(entry.source, entry.ext);
  }
}));

const docs = entries.map(({ source, pages, ...doc }) => doc);

// ── Page ────────────────────────────────────────────────

const pdfjs = 'node_modules/pdfjs-dist';
const pretendard = 'node_modules/pretendard/dist/web/variable';
const named = (name, ext, content) => `${name}-${createHash('sha256').update(content).digest('hex').slice(0, 8)}.${ext}`;

const { metafile } = await build({
  entryPoints: ['site/app.js'],
  entryNames: '[name]-[hash]',
  chunkNames: '[name]-[hash]',
  outdir: OUT,
  bundle: true,
  splitting: true,
  minify: true,
  format: 'esm',
  target: 'es2022',
  supported: { 'top-level-await': true },
  metafile: true,
  legalComments: 'none',
  logLevel: 'error',
});
const app = Object.entries(metafile.outputs).find(([, o]) => o.entryPoint === 'site/app.js')[0].slice(OUT.length + 1);

const template = await readFile('site/index.html', 'utf8');
const pages = JSON.stringify(entries.map((entry) => entry.pages));
const pagesFile = named('pages', 'json', pages);
await writeFile(join(OUT, pagesFile), pages);
const data = JSON.stringify({ pages: pagesFile, docs }).replaceAll('<', '\\u003c');
await writeFile(join(OUT, 'index.json'), data);

// One small font with just the characters on the page. The full one loads later, for typing.
const letters = new Set(template + data + GROUPS.join('') + (await Promise.all((await readdir('site')).filter((f) => f.endsWith('.js')).map((f) => readFile(`site/${f}`, 'utf8')))).join(''));
for (let c = 32; c < 127; c += 1) letters.add(String.fromCharCode(c));
const fontData = await subsetFont(await readFile(`${pretendard}/woff2/PretendardVariable.woff2`), [...letters].join(''), {
  targetFormat: 'woff2', variationAxes: { wght: { min: 400, max: 700 } },
});
const font = named('font', 'woff2', fontData);
await writeFile(join(OUT, font), fontData);

const repo = process.env.GITHUB_REPOSITORY;
const fill = {
  app,
  font,
  data,
  style: (await transform((await readFile('site/style.css', 'utf8')).replace('{{font}}', font), { loader: 'css', minify: true })).code.trim(),
  count: `문서 ${docs.length}개`,
  rail: railHtml(docs),
  list: listHtml(docs),
  upload: repo ? `<a href="https://github.com/${repo}/upload/main/docs">문서 추가</a>` : '',
};
await writeFile(join(OUT, 'index.html'), template.replace(/\{\{(\w+)\}\}/g, (_, key) => fill[key]));

// ── Libraries ───────────────────────────────────────────

for (const [from, to] of [
  ['site/icon.svg', 'icon.svg'],
  [`${pdfjs}/legacy/build/pdf.worker.min.mjs`, 'vendor/pdfjs/pdf.worker.min.mjs'],
  [`${pdfjs}/legacy/web/images`, 'vendor/pdfjs/images'],
  [`${pdfjs}/cmaps`, 'vendor/pdfjs/cmaps'],
  [`${pdfjs}/standard_fonts`, 'vendor/pdfjs/standard_fonts'],
  [`${pdfjs}/wasm`, 'vendor/pdfjs/wasm'],
  [`${pdfjs}/iccs`, 'vendor/pdfjs/iccs'],
  [`${pdfjs}/LICENSE`, 'vendor/pdfjs/LICENSE'],
  [`${pretendard}/pretendardvariable-dynamic-subset.css`, 'vendor/pretendard/pretendard.css'],
  [`${pretendard}/woff2-dynamic-subset`, 'vendor/pretendard/woff2-dynamic-subset'],
]) await cp(from, join(OUT, to), { recursive: true });
const viewerCss = await transform(await readFile(`${pdfjs}/legacy/web/pdf_viewer.css`, 'utf8'), { loader: 'css', minify: true });
await writeFile(join(OUT, 'vendor/pdfjs/pdf_viewer.css'), viewerCss.code);

console.log(`${docs.length} documents (${reordered} PDFs reordered for fast opening, ${entries.reduce((n, e) => n + e.pages.length, 0)} pages searchable) → ${OUT}/`);
