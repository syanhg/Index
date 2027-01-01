# 셀메드

A document index sorted ㄱㄴㄷ, with search and a built-in PDF viewer.

## Adding documents

1. Open [the upload page](https://github.com/syanhg/Index/upload/main/docs).
2. Drag in PDFs, or a whole folder.
3. Press **Commit changes**. The site updates itself in a minute or two.

- The file name becomes the title (`근로_계약서_ver.01.pdf` → 근로 계약서, with a small ver.01).
- Folders inside `docs/` appear next to the title and are searchable.
- Images open in the viewer too. Other files (HWP, Word, Excel…) are listed and download.
- To remove a document, delete its file from `docs/`.
- PDFs are reordered when published so they open quickly. For ones over 15 MB, the viewer may show a copy with compressed pictures; the download is always the original.
- GitHub's upload page accepts files up to 25 MB; pushing with git allows up to 100 MB.

## Hosting

GitHub Pages rebuilds the site on every push to `main` (`.github/workflows/deploy.yml`).
This repository and the site are public: anyone can open what you upload.

## Searching

Search looks at titles and at the text of every page. Page results open at that page with the word highlighted.

| Type | Finds |
| --- | --- |
| `계약` | titles, folders and pages containing it, spaces ignored |
| `ㄱㅇㅅ` | titles by initial consonants: **계약서** |
| `계약 2024` | both words, in any order |
| `rPdir` | **계약**, typed with the keyboard still in English |

Keys: `/` search, `↑` `↓` `Enter` open, `Esc` back, `←` `→` turn pages, `Ctrl+F` find inside the open document.

## Favorites and recent

The star marks a favorite. Favorites and recently opened documents appear above the list. They are
kept in each browser only, so they don't follow you to another device and nobody else sees them.

## Asking Gemini

The spark button prepares a question in Korean about a document. On phones it shares the file to the
Gemini app; on computers it copies the question, downloads the file and opens Gemini, because a website
cannot attach files to Gemini itself. The ready-made questions are in `site/prompts.js`.

## Working on the site

```bash
npm ci
npm test
npm run build   # writes _site/
```

The build also uses `qpdf` (fast opening), `pdftotext` (page search) and `tesseract` with Korean
(text inside pictures). Without them it still works, minus those features.
