// Reads the text of every page at build time, for searching inside documents.
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const run = (command, args) => exec(command, args, {
  maxBuffer: 2 ** 28, timeout: 120_000, env: { ...process.env, OMP_THREAD_LIMIT: '1' },
}).then((r) => r.stdout);

const tidy = (text) => text.normalize('NFC').replace(/[\s\u0000-\u001f\ufffd]+/g, ' ').trim();

const canRead = await run('pdftotext', ['-v']).then(() => true, () => false);
const canRecognise = await run('tesseract', ['--list-langs']).then((list) => /^kor$/m.test(list), () => false);
if (!canRead) console.warn('pdftotext not found: documents cannot be searched by content');
if (!canRecognise) console.warn('tesseract with Korean not found: pictures of text cannot be searched');

/** Text in a picture. Keeps only what looks like a word, since recognition leaves specks. */
async function recognise(picture) {
  const text = await run('tesseract', [picture, '-', '-l', 'kor+eng', '--psm', '11']).catch(() => '');
  return tidy(text).split(' ').filter((w) => /[가-힣].*[가-힣]|^[(\[]?[A-Za-z][A-Za-z0-9-]{2,}|^\d+(\.\d+)?(mg|g|%|IU)?$/.test(w)).join(' ');
}

/**
 * One entry per page: its text, or [text] when it had to be recognised from a picture
 * (the viewer cannot highlight those).
 */
export async function readPages(source, ext) {
  if (/^(jpe?g|png|webp|gif)$/.test(ext)) return canRecognise ? [[await recognise(source)]] : [];
  if (ext !== 'pdf' || !canRead) return [];
  const text = await run('pdftotext', ['-enc', 'UTF-8', source, '-']).catch(() => '');
  const pages = text.split('\f').slice(0, -1).map(tidy);
  if (!canRecognise) return pages;
  for (const [i, page] of pages.entries()) {
    if (page.length >= 25) continue;
    const dir = await mkdtemp(join(tmpdir(), 'page-'));
    try {
      await run('pdftoppm', ['-f', `${i + 1}`, '-l', `${i + 1}`, '-scale-to', '2600', '-gray', '-png', source, join(dir, 'p')]);
      const found = await recognise(join(dir, (await readdir(dir))[0]));
      if (found.length > page.length) pages[i] = [found];
    } catch { /* leave the page as it is */ } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  return pages;
}
