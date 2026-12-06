/**
 * Plain-text book import: splits raw text into chapters, paragraphs, and
 * sentences so uploaded books get the same anchored-highlight treatment as
 * the seeded catalog.
 *
 * Chapter boundaries: markdown headings (# …) or lines starting with
 * "Chapter/Part/Book/Canto N". If no boundaries are found the whole text
 * becomes a single chapter. Paragraphs split on blank lines; sentences on
 * terminal punctuation followed by whitespace and a capital/quote.
 *
 * Line breaks that matter (verse, letters, addresses) travel inside a
 * paragraph as LINE_BREAK, so a stanza stays one paragraph while the reader
 * still shows each line on its own. A line that would read as a chapter
 * heading but is body text can be escaped with a leading backslash.
 */
export interface ImportedChapter {
  title: string;
  paragraphs: string[][];
}

/**
 * U+2028 LINE SEPARATOR: a hard line break inside a paragraph. Chosen because it never occurs in
 * ordinary prose, survives JSON and storage untouched, and is not split by the "\n" line scanner.
 */
export const LINE_BREAK = '\u2028';

const CHAPTER_RE = /^(#{1,3}\s+.+|(chapter|part|book|canto)\s+([0-9]+|[ivxlc]+)\b.*)$/i;

/** True when a trimmed line would be taken as a chapter heading. */
export function looksLikeHeading(line: string): boolean {
  const t = line.trim();
  return t.length < 100 && CHAPTER_RE.test(t);
}

export function splitSentences(paragraph: string): string[] {
  // Collapse whitespace but keep the line-break sentinel (JS \s and trim() would both eat it).
  const normalized = paragraph
    .replace(/[^\S\u2028]+/g, ' ')
    .replace(/ ?\u2028 ?/g, LINE_BREAK)
    .replace(/\u2028{2,}/g, LINE_BREAK)
    .replace(/^[ \u2028]+|[ \u2028]+$/g, '');
  if (!normalized) return [];
  // Split after terminal punctuation followed by a space, or straight after a line break that follows
  // one (the break stays at the end of the earlier sentence so the reader can still draw it).
  const parts = normalized.split(
    /(?<=[.!?…]["”’')\]]?) (?=["“‘'([]?[A-Z0-9])|(?<=[.!?…]["”’')\]]?\u2028)(?=["“‘'([]?[A-Z0-9])/,
  );
  return parts.map((s) => s.replace(/^ +| +$/g, '')).filter((s) => s.replace(/\u2028/g, '').trim());
}

/** A sentence as plain text (line breaks shown as " / ", the usual way to quote verse in prose). */
export function plainSentence(s: string): string {
  return s.replace(/\u2028+$/, '').replace(/\u2028/g, ' / ');
}

export function importText(raw: string): ImportedChapter[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const chapters: { title: string; body: string[] }[] = [];
  let current: { title: string; body: string[] } | null = null;
  let preamble = false;

  for (const line of lines) {
    if (looksLikeHeading(line)) {
      if (current) chapters.push(current);
      current = { title: line.trim().replace(/^#+\s*/, ''), body: [] };
    } else {
      if (!current) { current = { title: 'Chapter 1', body: [] }; preamble = true; }
      // "\# …" or "\Chapter 3 …": body text that only looks like a heading.
      current.body.push(line.startsWith('\\') && looksLikeHeading(line.slice(1)) ? line.slice(1) : line);
    }
  }
  if (current) chapters.push(current);
  // Text before the first heading (title page, preface, contents) is not chapter 1 when real chapters follow.
  if (chapters.length > 1 && preamble) chapters[0].title = 'Front matter';

  return chapters
    .map((ch) => ({
      title: ch.title,
      paragraphs: ch.body
        .join('\n')
        .split(/\n[^\S\u2028]*\n/)
        .map((p) => splitSentences(p))
        .filter((p) => p.length > 0),
    }))
    .filter((ch) => ch.paragraphs.length > 0);
}

/** ~200 words/minute rough reading-time estimate. */
export function estimateMinutes(paragraphs: string[][]): number {
  const words = paragraphs.flat().join(' ').split(/\s+/).length;
  return Math.max(1, Math.round(words / 200));
}
