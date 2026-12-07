/**
 * Papers the reader uploads: what can be guessed about a PDF (title, authors, year, abstract) from its document
 * info and first page, and the catalogue-shaped record the reader opens. Everything stays on the device.
 */
import type { Paper } from './catalog';
import type { MinePaper } from './store';

export interface PdfGuess { title: string; authors: string; year: number | null; abstract: string; pages: number }

type Item = { str: string; transform: number[]; height: number; hasEOL?: boolean };

/** Reads a PDF's document info and first page and guesses its title, authors, year and abstract. */
export async function readPdfMeta(file: Blob & { name?: string }): Promise<PdfGuess> {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjs.GlobalWorkerOptions.workerSrc) {
    const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
    pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  }
  const doc = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  try {
    const meta = await doc.getMetadata().catch(() => null);
    const info = (meta?.info ?? {}) as { Title?: string; Author?: string; CreationDate?: string };
    const page = await doc.getPage(1);
    const height = page.getViewport({ scale: 1 }).height;
    const items = ((await page.getTextContent()).items as Item[]).filter((i) => typeof i.str === 'string' && i.str.trim());
    const guess = guessFromFirstPage(items, height);
    const fileTitle = (file.name ?? '').replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
    const infoTitle = cleanInfo(info.Title);
    const title = guess.title || infoTitle || fileTitle || 'Untitled paper';
    const infoAuthor = cleanInfo(info.Author);
    const authors = infoAuthor && !/[@\d]/.test(infoAuthor) ? infoAuthor : guess.authors;
    const created = /^D:(\d{4})/.exec(info.CreationDate ?? '')?.[1];
    return { title, authors, year: guess.year ?? (created ? +created : null), abstract: guess.abstract, pages: doc.numPages };
  } finally {
    doc.destroy();
  }
}

/** Document info fields are often a word processor's file name or a placeholder: keep only real-looking ones. */
function cleanInfo(v: string | undefined) {
  const s = (v ?? '').replace(/\s+/g, ' ').trim();
  if (s.length < 6 || s.length > 300) return '';
  if (/^(microsoft word|untitled|paper|document|title|author|user|admin)\b|\.(pdf|dvi|docx?|tex)$/i.test(s)) return '';
  return s;
}

/** The first page's lines, top to bottom, with the largest font size on each. */
function linesOf(items: Item[]) {
  const lines: { y: number; x: number; size: number; text: string }[] = [];
  for (const it of items) {
    const y = it.transform[5], size = Math.hypot(it.transform[2], it.transform[3]) || it.height;
    const line = lines.find((l) => Math.abs(l.y - y) < Math.max(2, size * 0.4));
    if (line) { line.text += (line.text.endsWith(' ') || it.str.startsWith(' ') ? '' : ' ') + it.str; line.size = Math.max(line.size, size); line.x = Math.min(line.x, it.transform[4]); }
    else lines.push({ y, x: it.transform[4], size, text: it.str });
  }
  return lines.sort((a, b) => b.y - a.y).map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() })).filter((l) => l.text);
}

/** Exported for tests: the title is the largest type in the top part of page one; authors are the lines under it. */
export function guessFromFirstPage(items: Item[], pageHeight: number): Omit<PdfGuess, 'pages'> {
  const lines = linesOf(items);
  const top = lines.filter((l) => l.y > pageHeight * 0.35 && !/^(arxiv|preprint|proceedings|published|copyright|doi|https?:)/i.test(l.text));
  const max = Math.max(0, ...top.map((l) => l.size));
  const titleLines = top.filter((l) => l.size >= max * 0.9);
  let title = titleLines.map((l) => l.text).join(' ').replace(/\s+/g, ' ').trim();
  if (title.length < 8 || title.length > 250) title = '';
  const lastTitle = titleLines.length ? lines.indexOf(titleLines[titleLines.length - 1]) : -1;
  const authorLines: string[] = [];
  for (const l of lines.slice(lastTitle + 1, lastTitle + 8)) {
    if (/^(abstract|introduction|1\.?\s+introduction)\b/i.test(l.text)) break;
    // "Diego Ongaro and John Ousterhout, Stanford University": keep the names, drop affiliations, emails and links.
    const names = l.text.split(/[,;]/).map((x) => x.trim()).filter((x) => x && !/@|https?:|www\.|\b(university|universit[äé]|institute|inc\.?|labs?|laboratory|research|department|dept\.?|division|computer science|school|college|corporation|google|microsoft|facebook|meta|amazon|ibm)\b|\d{3,}/i.test(x));
    if (!names.length) continue;
    const line = names.join(', ');
    const words = line.replace(/[∗*†‡§¶0-9]/g, ' ').split(/\s+/).filter(Boolean);
    const capitalised = words.filter((w) => /^[A-Z][\p{L}'.-]*$/u.test(w) || /^(and|van|von|de|der|da|di|la|le)$/i.test(w));
    if (words.length >= 2 && capitalised.length / words.length > 0.8) authorLines.push(line.replace(/[∗*†‡§¶]|\d+(?=[,\s]|$)/g, '').replace(/\s+,/g, ',').trim());
    if (authorLines.length >= 3) break;
  }
  const authors = authorLines.join(', ').replace(/\s*,\s*(and\s+)?/g, ', ').replace(/,\s*,/g, ',').replace(/\s+/g, ' ').slice(0, 240).trim();
  const all = lines.map((l) => l.text).join('\n');
  const thisYear = new Date().getFullYear();
  const years = [...all.matchAll(/\b(19[5-9]\d|20\d\d)\b/g)].map((m) => +m[1]).filter((y) => y <= thisYear);
  const year = years.length ? Math.max(...years) : null;
  const abs = /\babstract\b[\s.:—-]*/i.exec(all);
  let abstract = '';
  if (abs) {
    abstract = all.slice(abs.index + abs[0].length).replace(/\s*\n\s*/g, ' ');
    const end = abstract.search(/\b(1\.?\s+)?introduction\b|\bkeywords\b|\bccs concepts\b/i);
    abstract = (end > 200 ? abstract.slice(0, end) : abstract).slice(0, 1600).trim();
  }
  return { title, authors, year, abstract };
}

/** A short name for lists and the phone toolbar: the part before a colon, or the first few words. */
export function shortTitle(title: string) {
  const head = title.split(/:\s/)[0].trim();
  if (head.length >= 3 && head.length <= 32) return head;
  const words = title.split(/\s+/);
  return words.length <= 4 ? title : `${words.slice(0, 4).join(' ')}…`;
}

/** The uploaded paper as the reader opens it: the same shape as a catalogue paper, with no hosted PDF. */
export function mineToPaper(m: MinePaper): Paper {
  return {
    id: m.id, short: shortTitle(m.title), title: m.title, authors: m.authors, venue: m.venue || 'Your upload', year: m.year,
    topicId: 'mine', abstract: m.abstract || undefined, collections: [], kind: 'paper',
  };
}
