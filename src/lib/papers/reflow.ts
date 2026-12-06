/**
 * Reflow: turns one PDF page into readable blocks (headings, paragraphs, figure captions) for the text view, so a
 * two-column paper reads comfortably on a phone.
 *
 * Works from pdf.js's text items only: groups items into lines, detects two-column layouts and reads the left column
 * before the right, drops running headers, footers and page numbers, picks headings from font size and section
 * numbering, splits paragraphs on vertical gaps and indents, and rejoins hyphenated words. Maths and tables come out
 * as plain text; each figure caption gets a link to the original page.
 */
/** Figure regions are [x0, y0, x1, y1] in PDF units at scale 1, measured from the top-left of the page. */
export type Region = [number, number, number, number];
export interface Block { type: 'h' | 'p' | 'caption'; text: string; region?: Region }

interface Item { x: number; y: number; w: number; size: number; text: string; bold: boolean }
interface Line { x: number; x2: number; y: number; size: number; text: string; bold: boolean }

interface TextItemLike { str: string; transform: number[]; width: number; height: number; fontName: string; hasEOL?: boolean }
interface PageLike {
  getViewport(o: { scale: number }): { width: number; height: number };
  getTextContent(): Promise<{ items: unknown[]; styles: Record<string, { fontFamily?: string }> }>;
}

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };

export async function reflowPage(page: PageLike): Promise<Block[]> {
  const { width: W, height: H } = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const items: Item[] = [];
  for (const raw of content.items as TextItemLike[]) {
    if (typeof raw.str !== 'string' || !raw.str.trim()) continue;
    const [a, b, , d, e, f] = raw.transform;
    if (Math.abs(b) > Math.abs(a) * 0.5) continue; // rotated text (margins, watermarks)
    const size = Math.hypot(b, d) || raw.height || 10;
    const family = `${raw.fontName} ${content.styles[raw.fontName]?.fontFamily ?? ''}`;
    items.push({ x: e, y: H - f, w: raw.width, size, text: raw.str, bold: /bold|black|heavy|semibold|\.B\b|-B\b|CMBX/i.test(family) });
  }
  if (!items.length) return [];

  // Body text size: the most common size, weighted by characters.
  const weight = new Map<number, number>();
  for (const it of items) { const k = Math.round(it.size * 2) / 2; weight.set(k, (weight.get(k) ?? 0) + it.text.length); }
  const body = [...weight.entries()].sort((p, q) => q[1] - p[1])[0][0];

  // Lines: items sharing a baseline (within a third of the font size), left to right; a wide gap splits columns.
  items.sort((p, q) => p.y - q.y || p.x - q.x);
  const lines: Line[] = [];
  const mid = W / 2;
  for (const it of items) {
    const last = lines[lines.length - 1];
    const sameRow = last && Math.abs(last.y - it.y) < Math.max(2, Math.min(last.size, it.size) * 0.35);
    const gap = last ? it.x - last.x2 : 0;
    // Never join across the middle gutter with a visible gap: that is the other column.
    const crossesGutter = last && last.x2 < mid + W * 0.01 && it.x > mid - W * 0.04 && gap > it.size * 0.6;
    if (sameRow && !crossesGutter && gap < Math.max(it.size, last.size) * 1.6 && gap > -it.size) {
      const space = gap > it.size * 0.15 && !last.text.endsWith(' ') && !it.text.startsWith(' ') ? ' ' : '';
      last.text += space + it.text;
      last.x2 = Math.max(last.x2, it.x + it.w);
      last.size = Math.max(last.size, it.size);
      last.bold = last.bold && it.bold;
    } else {
      lines.push({ x: it.x, x2: it.x + it.w, y: it.y, size: it.size, text: it.text, bold: it.bold });
    }
  }

  // Running headers, footers and page numbers: short lines in the top and bottom bands.
  const kept = lines.filter((l) => {
    const band = l.y < H * 0.055 || l.y > H * 0.95;
    return !(band && (l.text.trim().length < 90 || /^\s*\d+\s*$/.test(l.text)));
  });

  // Two columns: enough lines sit wholly in each half, with a gutter around the middle.
  const left = kept.filter((l) => l.x2 <= mid + W * 0.02);
  const right = kept.filter((l) => l.x >= mid - W * 0.02);
  const twoCol = left.length > 6 && right.length > 6 && (left.length + right.length) / kept.length > 0.6;
  let ordered: Line[];
  if (twoCol) {
    const inCol = new Set([...left, ...right]);
    const full = kept.filter((l) => !inCol.has(l));
    const colTop = Math.min(...[...left, ...right].map((l) => l.y));
    const colBottom = Math.max(...[...left, ...right].map((l) => l.y));
    ordered = [
      ...full.filter((l) => l.y < colTop),
      ...left, ...right,
      ...full.filter((l) => l.y >= colTop && l.y <= colBottom),
      ...full.filter((l) => l.y > colBottom),
    ];
  } else ordered = kept;

  // Figures and tables: the space between a caption and the nearest body text above it (or below it, for tables
  // captioned on top), across the caption's column. Text inside that space (axis labels, table cells) is the
  // figure's own and stays out of the paragraphs; the region is drawn as an image instead.
  const CAPTION = /^(Figure|Fig\.|Table|Listing|Algorithm)\s*\d+[.:]/i;
  const isBody = (l: Line) => l.size >= body * 0.9 && l.size <= body * 1.35 && l.text.trim().length > 30 && !CAPTION.test(l.text.trim());
  const minX = Math.min(...kept.map((l) => l.x)), maxX = Math.max(...kept.map((l) => l.x2));
  const span = (l: Line): [number, number] => {
    if (twoCol && l.x2 <= mid + W * 0.02) return [minX, mid];
    if (twoCol && l.x >= mid - W * 0.02) return [mid, maxX];
    return [minX, maxX];
  };
  const regions = new Map<Line, Region>();
  const captions = kept.filter((l) => CAPTION.test(l.text.trim()));
  // Each caption's last line: following lines in the same span that sit close together.
  // A caption ends where the font size changes (captions are usually set smaller than body text) or the spacing jumps.
  const captionEnd = new Map<Line, Line>();
  const captionLines = new Set<Line>();
  for (const c of captions) {
    const [x0, x1] = span(c);
    let last = c, step = 0;
    captionLines.add(c);
    for (const l of kept) {
      if (!(l.x < x1 - 2 && l.x2 > x0 + 2 && l.y > last.y)) continue;
      const gap = l.y - last.y;
      if (gap > c.size * 1.6 || Math.abs(l.size - c.size) > c.size * 0.06 || (step && gap > step * 1.3)) break;
      step = step || gap;
      last = l;
      captionLines.add(l);
    }
    captionEnd.set(c, last);
  }
  for (const c of captions) {
    const [x0, x1] = span(c);
    const across = (l: Line) => l.x < x1 - 2 && l.x2 > x0 + 2;
    // The nearest thing above: body text, or the end of another figure's caption in the same column.
    const barriers = [...kept.filter((l) => across(l) && isBody(l)), ...captions.filter((o) => o !== c && across(o)).map((o) => captionEnd.get(o)!)];
    const above = barriers.filter((l) => l.y < c.y - c.size * 1.2).sort((a, b) => b.y - a.y)[0];
    const top = above ? above.y + body * 0.5 : H * 0.055;
    if (c.y - c.size - top > body * 4) { regions.set(c, [x0 - 4, top, x1 + 4, c.y - c.size * 1.05]); continue; }
    // Caption on top (tables): the body text below it, after the caption's own lines.
    const last = captionEnd.get(c)!;
    const below = kept.filter((l) => across(l) && isBody(l) && l.y > last.y + c.size * 0.8).sort((a, b) => a.y - b.y)[0];
    const bottom = below ? below.y - below.size * 1.1 : H * 0.95;
    if (bottom - last.y > body * 4) regions.set(c, [x0 - 4, last.y + c.size * 0.4, x1 + 4, bottom]);
  }
  const inFigure = (l: Line) => [...regions.values()].some(([x0, y0, x1, y1]) => l.y - l.size / 2 > y0 && l.y - l.size / 2 < y1 && l.x >= x0 - 2 && l.x2 <= x1 + 2);

  // Blocks: headings by size or numbering, captions by their label, paragraphs split on gaps and indents.
  const colLeft = (l: Line) => (twoCol ? (l.x2 <= mid + W * 0.02 ? Math.min(...left.map((x) => x.x)) : l.x >= mid - W * 0.02 ? Math.min(...right.map((x) => x.x)) : 0) : median(kept.map((x) => x.x)));
  const lineGap = median(ordered.slice(1).map((l, i) => l.y - ordered[i].y).filter((g) => g > 0 && g < body * 3)) || body * 1.2;
  const blocks: Block[] = [];
  let prev: Line | null = null;
  for (const l of ordered) {
    const text = l.text.replace(/\s+/g, ' ').trim();
    if (!text || (inFigure(l) && !regions.has(l))) continue;
    const big = l.size >= body * 1.18;
    const numbered = /^(\d+(\.\d+)*|[IVX]+\.|[A-Z]\.)\s+[A-Z][^.]{1,80}$/.test(text) && text.length < 90 && (l.bold || l.size >= body * 1.05);
    const boldShort = l.bold && text.length < 70 && !/[.,;:]$/.test(text) && l.size >= body * 0.98;
    if ((big || numbered || boldShort) && text.length < 160) {
      const last = blocks[blocks.length - 1];
      const sameSize = prev && Math.abs(prev.size - l.size) < body * 0.08;
      if (last?.type === 'h' && prev && sameSize && l.y - prev.y < l.size * 1.8 && l.y > prev.y) last.text += ` ${text}`;
      else blocks.push({ type: 'h', text });
      prev = l;
      continue;
    }
    if (CAPTION.test(text)) {
      blocks.push({ type: 'caption', text, region: regions.get(l) });
      prev = l;
      continue;
    }
    const last = blocks[blocks.length - 1];
    const gap = prev ? l.y - prev.y : 0;
    const jumped = prev ? gap < 0 || gap > lineGap * 1.55 : true; // new column or a blank line
    const indented = l.x - colLeft(l) > body * 0.8 && l.x - colLeft(l) < body * 4;
    const prevShort = prev ? prev.x2 - colLeft(prev) < (twoCol ? W * 0.36 : W * 0.6) && /[.!?:]["”)]?$/.test(prev.text.trim()) : false;
    const listItem = /^([•◦▪●‣–]|\(?\d{1,2}[.)]|\([a-z]\))\s/.test(text);
    const continues = !listItem && last && (last.type === 'p' || (last.type === 'caption' && captionLines.has(l))) && !(jumped && /[.!?]["”)]?$/.test(last.text)) && !(indented && prevShort) && !(jumped && indented);
    if (continues && last) {
      last.text = /[A-Za-z]-$/.test(last.text) && /^[a-z]/.test(text) ? last.text.slice(0, -1) + text : `${last.text} ${text}`;
    } else blocks.push({ type: 'p', text });
    prev = l;
  }
  return blocks.filter((b) => b.text.length > 1);
}

/** True when a page's text layer is usable (scans have none or almost none). */
export const hasText = (blocks: Block[]) => blocks.reduce((n, b) => n + b.text.length, 0) > 200;
