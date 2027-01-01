# Index

A document index sorted ㄱㄴㄷ, with search and a built-in PDF viewer.

## Adding documents

1. Open [the upload page](https://github.com/syanhg/Index/upload/main/docs).
2. Drag in PDFs, or a whole folder.
3. Press **Commit changes**. Vercel updates the site in a minute or two.

- The file name becomes the title (`근로_계약서_ver.01.pdf` → 근로 계약서, with a small ver.01).
- Folders inside `docs/` appear next to the title and are searchable.
- Images open in the viewer too. Other files (HWP, Word, Excel…) are listed and download.
- To remove a document, delete its file from `docs/`.
- GitHub's upload page accepts files up to 25 MB; pushing with git allows up to 100 MB.

## Hosting

Vercel builds this private repository on every push to `main` (settings in `vercel.json`).
The repository is private but the site is not: anyone with the site's address can open the documents.
Search engines are asked not to list it.

## Searching

| Type | Finds |
| --- | --- |
| `계약` | titles and folders containing it, spaces ignored |
| `ㄱㅇㅅ` | initial consonants: **계약서** |
| `계약 2024` | both words, in any order |
| `rPdir` | **계약**, typed with the keyboard still in English |

Keys: `/` search, `↑` `↓` `Enter` open, `Esc` back, `Ctrl+F` find inside the open document.

## Working on the site

```bash
npm ci
npm test
npm run build   # writes _site/
```
