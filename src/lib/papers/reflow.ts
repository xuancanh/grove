/**
 * Reflow: turns one PDF page into readable blocks (headings, paragraphs with bold and italic, figures with their
 * captions) for the text view, so a two-column paper reads comfortably on a phone.
 *
 * - Fonts: pdf.js gives text items internal font ids; the real font names (Times-Bold, NimbusRomNo9L-ReguItal) come
 *   from the page's loaded fonts once its operator list has been read (the document must be opened with
 *   `fontExtraProperties: true`). They decide bold and italic, which drive heading detection and inline styling.
 * - Figures: found from what is drawn, not from captions: images and vector paths are collected with their
 *   bounding boxes (tracking the transform stack), clustered, and kept when large enough. Text inside a figure
 *   (axis labels, table cells) stays out of the paragraphs. A figure that is mostly body text (a boxed summary)
 *   stays as text, because a picture of it would be unreadable on a phone. Captions attach to the nearest figure.
 * - Layout: two-column pages read left column then right; running headers, footers and page numbers are dropped;
 *   paragraphs split on vertical gaps and indents; hyphenated line ends are rejoined.
 */
export type Region = [number, number, number, number];
/** Inline style ranges within a block's text: [start, end, 'b' | 'i' | 'bi']. */
export type Style = [number, number, 'b' | 'i' | 'bi'];
/** Heading levels: 1 the title, 2 a section ("3", "IV."), 3 a sub-section ("3.1", "A."), 4 deeper ("3.1.1") and run-in heads. */
export interface Block { type: 'h' | 'p' | 'caption' | 'figure' | 'note' | 'byline'; text: string; level?: 1 | 2 | 3 | 4; styles?: Style[]; region?: Region }

interface Run { text: string; b: boolean; i: boolean }
interface Item { x: number; y: number; w: number; size: number; text: string; b: boolean; i: boolean; font: string }
interface Line { x: number; x2: number; y: number; size: number; runs: Run[]; text: string; font: string; fonts: Map<string, number> }

interface TextItemLike { str: string; transform: number[]; width: number; height: number; fontName: string }
interface PageLike {
  view: number[];
  getViewport(o: { scale: number }): { width: number; height: number };
  getTextContent(): Promise<{ items: unknown[]; styles: Record<string, { fontFamily?: string }> }>;
  getOperatorList?(): Promise<{ fnArray: number[]; argsArray: unknown[] }>;
  commonObjs?: { get(id: string): unknown };
}
/** pdf.js operator codes used here (pass pdfjs.OPS). */
export interface OpsLike { endPath: number; save: number; restore: number; transform: number; constructPath: number; paintFormXObjectBegin: number; paintFormXObjectEnd: number; paintImageXObject: number; paintInlineImageXObject: number; paintImageMaskXObject: number; paintImageXObjectRepeat: number; paintSolidColorImageMask: number }

// Weight and slant from font names, including TeX's (CMBX, CMSSBX, CMTI) and Linux Libertine's (ACM: TB, TI, TBI).
const BOLD = /bold|black|heavy|semibold|demibold|medi(um)?\b|-medi|cmbx|cmssbx|cmb\b|,b\b|-bd\b|Lin(Libertine|Biolinum)[A-Z]*B/i;
const ITALIC = /italic|oblique|ital\b|cmti|cmsl|cmmi|-it\b|,i\b|Lin(Libertine|Biolinum)[A-Z]*I\b|MathMI/i;
const CAPTION = /^(Figure|Fig\.?|Table|Listing|Algorithm|Exhibit)\s*\d+[A-Za-z]?\s*[.:—–-]/i;
const CAPTION_LOOSE = /^(Figure|Fig\.?|Table|Listing|Algorithm)\s*\d+[A-Za-z]?\b/i;

const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const mul = (m: number[], n: number[]) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const apply = (m: number[], x: number, y: number): [number, number] => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

/** Whether the page's text sits in two columns: most text items lie wholly in one half or the other. */
function drawnTwoCol(items: { x: number; w: number }[], W: number) {
  const mid = W / 2;
  const sided = items.filter((it) => it.x + it.w <= mid + W * 0.02 || it.x >= mid - W * 0.02).length;
  const leftN = items.filter((it) => it.x + it.w <= mid + W * 0.02).length;
  return items.length > 20 && sided / items.length > 0.75 && leftN > items.length * 0.2 && leftN < items.length * 0.8;
}

/** Bounding boxes of everything drawn (images and paths), in top-left page coordinates at scale 1. */
async function drawnBoxes(page: PageLike, ops: OpsLike, H: number): Promise<Region[]> {
  if (!page.getOperatorList) return [];
  const list = await page.getOperatorList();
  const [vx0, vy0] = [page.view[0] ?? 0, page.view[1] ?? 0];
  const boxes: Region[] = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack: number[][] = [];
  const add = (pts: [number, number][]) => {
    const xs = pts.map((p) => p[0] - vx0), ys = pts.map((p) => H - (p[1] - vy0));
    boxes.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
  };
  const unit = () => add([apply(ctm, 0, 0), apply(ctm, 1, 0), apply(ctm, 0, 1), apply(ctm, 1, 1)]);
  for (let i = 0; i < list.fnArray.length; i++) {
    const fn = list.fnArray[i], args = list.argsArray[i] as unknown[] | null;
    if (fn === ops.save) stack.push(ctm);
    else if (fn === ops.restore) ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    else if (fn === ops.transform) ctm = mul(ctm, args as number[]);
    else if (fn === ops.paintFormXObjectBegin) { stack.push(ctm); const m = args?.[0] as ArrayLike<number> | null; if (m && m.length === 6) ctm = mul(ctm, Array.from(m)); }
    else if (fn === ops.paintFormXObjectEnd) ctm = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    else if (fn === ops.paintImageXObject || fn === ops.paintInlineImageXObject || fn === ops.paintImageMaskXObject || fn === ops.paintImageXObjectRepeat || fn === ops.paintSolidColorImageMask) unit();
    else if (fn === ops.constructPath) {
      // A path that ends without painting (`n`) is a clipping region, not something drawn.
      if (args?.[0] === ops.endPath) continue;
      const mm = args?.[2] as ArrayLike<number> | undefined;
      if (mm && mm.length >= 4 && Number.isFinite(mm[0])) add([apply(ctm, mm[0], mm[1]), apply(ctm, mm[2], mm[1]), apply(ctm, mm[0], mm[3]), apply(ctm, mm[2], mm[3])]);
    }
  }
  return boxes;
}

export async function reflowPage(page: PageLike, ops?: OpsLike): Promise<Block[]> {
  const { width: W, height: H } = page.getViewport({ scale: 1 });
  // Reading the operator list first also loads the page's fonts, so their real names are available below.
  const drawn = ops ? await drawnBoxes(page, ops, H).catch(() => [] as Region[]) : [];
  const content = await page.getTextContent();
  const fontName = (id: string) => {
    try { const f = page.commonObjs?.get(id) as { name?: string } | undefined; if (f?.name) return f.name; } catch { /* not loaded */ }
    return `${id} ${content.styles[id]?.fontFamily ?? ''}`;
  };
  const [vx0, vy0] = [page.view[0] ?? 0, page.view[1] ?? 0];
  const items: Item[] = [];
  for (const raw of content.items as TextItemLike[]) {
    if (typeof raw.str !== 'string' || !raw.str.trim()) continue;
    const [a, b, , d, e, f] = raw.transform;
    if (Math.abs(b) > Math.abs(a) * 0.5) continue; // rotated text (margins, watermarks)
    const size = Math.hypot(b, d) || raw.height || 10;
    const name = fontName(raw.fontName);
    const family = name.replace(/^[A-Z]{6}\+/, '').replace(/^(LinLibertine|LinBiolinum)\w*$/, '$1').replace(/[-,]?(Bold|Italic|Oblique|Medi|Regu|Roman|Ital|Semibold|Light|Book).*$/i, '');
    items.push({ x: e - vx0, y: H - (f - vy0), w: raw.width, size, text: raw.str, b: BOLD.test(name), i: ITALIC.test(name), font: family });
  }
  if (!items.length) return [];

  // Body text: the most common size, and the most common font family at that size.
  const weight = new Map<number, number>();
  for (const it of items) { const k = Math.round(it.size * 2) / 2; weight.set(k, (weight.get(k) ?? 0) + it.text.length); }
  const body = [...weight.entries()].sort((p, q) => q[1] - p[1])[0][0];
  const fam = new Map<string, number>();
  for (const it of items) if (Math.abs(it.size - body) < 0.6) fam.set(it.font, (fam.get(it.font) ?? 0) + it.text.length);
  const bodyFont = [...fam.entries()].sort((p, q) => q[1] - p[1])[0]?.[0] ?? '';

  // Lines: items sharing a baseline, left to right; a gap across the middle gutter starts the other column.
  items.sort((p, q) => p.y - q.y || p.x - q.x);
  const mid = W / 2;
  const lines: Line[] = [];
  for (const it of items) {
    const last = lines[lines.length - 1];
    const sameRow = last && Math.abs(last.y - it.y) < Math.max(2, Math.min(last.size, it.size) * 0.35);
    const gap = last ? it.x - last.x2 : 0;
    const crossesGutter = last && last.x2 < mid + W * 0.01 && it.x > mid - W * 0.04 && gap > it.size * 0.6;
    if (sameRow && !crossesGutter && gap < Math.max(it.size, last.size) * 1.6 && gap > -it.size) {
      const space = gap > it.size * 0.15 && !last.text.endsWith(' ') && !it.text.startsWith(' ') ? ' ' : '';
      const run = last.runs[last.runs.length - 1];
      if (run.b === it.b && run.i === it.i) run.text += space + it.text; else { run.text += space; last.runs.push({ text: it.text, b: it.b, i: it.i }); }
      last.text += space + it.text;
      last.x2 = Math.max(last.x2, it.x + it.w);
      // The line's font is the one most of its text is set in (a number or a symbol may use another).
      last.fonts.set(it.font, (last.fonts.get(it.font) ?? 0) + it.text.length);
      last.font = [...last.fonts.entries()].sort((p, q) => q[1] - p[1])[0][0];
      // A small run on the line (a superscript, a citation mark) does not change the line's size.
      if (it.text.trim().length > 2) last.size = Math.max(last.size, it.size);
    } else {
      lines.push({ x: it.x, x2: it.x + it.w, y: it.y, size: it.size, runs: [{ text: it.text, b: it.b, i: it.i }], text: it.text, font: it.font, fonts: new Map([[it.font, it.text.length]]) });
    }
  }

  // Running headers, footers and page numbers: short lines in the top and bottom bands.
  const kept = lines.filter((l) => {
    const band = l.y < H * 0.055 || l.y > H * 0.95;
    const margin = l.y < H * 0.09 || l.y > H * 0.88;
    // Running heads and footers in the outer bands; bare page numbers ("10", "Page 3", "- 4 -") anywhere in the margins.
    return !(band && l.text.trim().length < 90) && !(margin && /^\s*(page\s*)?[-–]?\s*\d{1,4}\s*[-–]?\s*$/i.test(l.text));
  });
  if (!kept.length) return [];

  // Two columns: enough lines sit wholly in each half, with a gutter around the middle.
  const left = kept.filter((l) => l.x2 <= mid + W * 0.02);
  const right = kept.filter((l) => l.x >= mid - W * 0.02);
  // Real columns have column-width lines on both sides and few lines crossing the middle; table cells sitting in
  // both halves of a single-column page do not count.
  const longLeft = left.filter((l) => l.x2 - l.x > W * 0.28).length, longRight = right.filter((l) => l.x2 - l.x > W * 0.28).length;
  const crossing = kept.filter((l) => l.x < mid - W * 0.05 && l.x2 > mid + W * 0.05 && l.text.length > 40).length;
  const twoCol = longLeft >= 5 && longRight >= 5 && crossing < kept.length * 0.2 && (left.length + right.length) / kept.length > 0.6;
  const minX = Math.min(...kept.map((l) => l.x)), maxX = Math.max(...kept.map((l) => l.x2));
  const span = (x: number, x2: number): [number, number] => {
    if (twoCol && x2 <= mid + W * 0.02) return [minX, mid];
    if (twoCol && x >= mid - W * 0.02) return [mid, maxX];
    return [minX, maxX];
  };
  const isBody = (l: Line) => Math.abs(l.size - body) <= body * 0.12 && l.text.trim().length > 30 && !CAPTION_LOOSE.test(l.text.trim());

  // ── figures from what is drawn ──
  const figs: Region[] = [];
  {
    const marks = drawn.filter(([x0, y0, x1, y1]) => {
      const w = x1 - x0, h = y1 - y0;
      if (w * h > W * H * 0.5) return false; // page backgrounds and frames
      if (y1 < H * 0.05 || y0 > H * 0.95) return false; // header and footer rules
      return w > 0.5 || h > 0.5;
    });
    // Cluster boxes that touch or nearly touch, until nothing merges. On two-column pages a cluster never
    // crosses the gutter unless one of its drawings does (a full-width figure).
    const pad = body * 0.9;
    const twoColGuess = drawnTwoCol(items, W);
    const side = (r: Region) => (!twoColGuess ? 'F' : r[2] <= mid + 2 ? 'L' : r[0] >= mid - 2 ? 'R' : 'F');
    type Cluster = { box: Region; members: Region[]; side: string };
    let clusters: Cluster[] = marks.map((b) => ({ box: [...b] as Region, members: [b], side: side(b) }));
    for (let changed = true; changed;) {
      changed = false;
      const out: Cluster[] = [];
      for (const c of clusters) {
        const hit = out.find((o) => (o.side === c.side || o.side === 'F' || c.side === 'F') && c.box[0] <= o.box[2] + pad && c.box[2] >= o.box[0] - pad && c.box[1] <= o.box[3] + pad && c.box[3] >= o.box[1] - pad);
        if (hit) {
          hit.box = [Math.min(hit.box[0], c.box[0]), Math.min(hit.box[1], c.box[1]), Math.max(hit.box[2], c.box[2]), Math.max(hit.box[3], c.box[3])];
          hit.members.push(...c.members);
          if (c.side === 'F') hit.side = 'F';
          changed = true;
        } else out.push(c);
      }
      clusters = out;
    }
    // Figures set side by side: split a cluster where a clear vertical gap runs through all of it.
    const split = (c: Cluster): Cluster[] => {
      const ms = [...c.members].sort((a, b) => a[0] - b[0]);
      let reach = ms[0][2];
      for (let k = 1; k < ms.length; k++) {
        if (ms[k][0] - reach >= body * 1.5) {
          const a = ms.slice(0, k), b = ms.slice(k);
          const boxOf = (xs: Region[]): Region => [Math.min(...xs.map((r) => r[0])), Math.min(...xs.map((r) => r[1])), Math.max(...xs.map((r) => r[2])), Math.max(...xs.map((r) => r[3]))];
          return [...split({ box: boxOf(a), members: a, side: c.side }), ...split({ box: boxOf(b), members: b, side: c.side })];
        }
        reach = Math.max(reach, ms[k][2]);
      }
      return [c];
    };
    const pieces = clusters.flatMap(split).map((c) => c.box);
    for (const c of pieces) {
      const w = c[2] - c[0], h = c[3] - c[1];
      if (w < body * 4 || h < body * 3 || w * h < body * body * 30) continue; // a rule, an underline, a bullet
      const centre = (c[1] + c[3]) / 2;
      if (centre < H * 0.07 || centre > H * 0.93) continue; // decorations in the top or bottom margin (publisher bands)
      const inside = kept.filter((l) => l.y - l.size / 2 >= c[1] - 2 && l.y - l.size / 2 <= c[3] + 2 && l.x >= c[0] - 4 && l.x2 <= c[2] + 4);
      const bodyChars = inside.filter(isBody).reduce((n, l) => n + l.text.length, 0);
      if (bodyChars > 700) continue; // a boxed block of prose (summary boxes, algorithms): keep it as text
      figs.push([Math.max(0, c[0] - 3), Math.max(0, c[1] - 3), Math.min(W, c[2] + 3), Math.min(H, c[3] + 3)]);
    }
  }

  // Captions: "Figure 3:"-style lines, and their following lines in the same span (until size or spacing changes).
  // A sentence can start "Figure 3. shows…": a caption has a colon, or a label set apart (smaller, bold or italic).
  const captions = kept.filter((l) => {
    const t = l.text.trim();
    if (!CAPTION_LOOSE.test(t)) return false;
    const styled = l.runs[0].b || l.runs[0].i || l.size < body * 0.97;
    return /^\S+\.?\s*\d+[A-Za-z]?\s*:/.test(t) || (CAPTION.test(t) && styled) || (styled && t.length < 200);
  });
  const captionLines = new Set<Line>();
  const captionEnd = new Map<Line, Line>();
  for (const c of captions) {
    const [x0, x1] = span(c.x, c.x2);
    let last = c, step = 0;
    captionLines.add(c);
    for (const l of kept) {
      if (!(l.x < x1 - 2 && l.x2 > x0 + 2 && l.y > last.y)) continue;
      const gap = l.y - last.y;
      // A row with several cells side by side is a table, not more caption.
      const tabular = kept.some((o) => o !== l && Math.abs(o.y - l.y) < l.size * 0.3 && o.x < x1 - 2 && o.x2 > x0 + 2);
      if (gap > c.size * 1.6 || Math.abs(l.size - c.size) > c.size * 0.06 || (step && gap > step * 1.3) || captions.includes(l) || tabular) break;
      step = step || gap;
      last = l;
      captionLines.add(l);
    }
    captionEnd.set(c, last);
  }

  // Each caption takes the nearest drawn figure just above it (or just below, for tables); a caption with none
  // falls back to the space between it and the body text above (figures drawn with text, or as one image).
  // Figures set side by side over one drawing: split the drawing between the captions under it.
  for (let k = 0; k < figs.length; k++) {
    const r = figs[k];
    const under = captions.filter((c) => c.x < r[2] && c.x2 > r[0] && c.y - c.size >= r[1] && c.y - c.size <= r[3] + body * 4)
      .filter((c, i, all) => all.findIndex((o) => Math.abs(o.y - c.y) < body * 3 && o === c) === i);
    const row = under.filter((c) => under.some((o) => o !== c && Math.abs(o.y - c.y) < body * 4 && (o.x2 < c.x || o.x > c.x2)));
    if (row.length < 2) continue;
    row.sort((a, b) => a.x - b.x);
    const cuts = row.slice(1).map((c, i) => (row[i].x2 + c.x) / 2);
    const xs = [r[0], ...cuts, r[2]];
    figs.splice(k, 1, ...xs.slice(1).map((x, i): Region => [xs[i], r[1], x, r[3]]));
    k += xs.length - 2;
  }
  const captionRegion = new Map<Line, Region>();
  const usedFigs = new Set<number>();
  for (const c of captions) {
    const [x0, x1] = span(c.x, c.x2);
    const overlaps = (r: Region) => r[0] < x1 - 4 && r[2] > x0 + 4;
    let best = -1, bestDist = Infinity;
    const end = captionEnd.get(c)!;
    figs.forEach((r, k) => {
      if (usedFigs.has(k) || !overlaps(r)) return;
      // A caption drawn inside the figure's frame belongs to it; otherwise the nearest figure above, then below.
      const inside = c.y >= r[1] && c.y - c.size <= r[3];
      const above = c.y - c.size - r[3], below = r[1] - end.y;
      const d = inside ? 0 : above >= -c.size ? above : below >= -c.size ? below + body * 2 : Infinity;
      if (d < bestDist && d < body * 8) { best = k; bestDist = d; }
    });
    if (best >= 0) {
      usedFigs.add(best);
      const r = figs[best];
      // Trim a figure that runs into its caption so the caption is not drawn twice.
      captionRegion.set(c, c.y > (r[1] + r[3]) / 2 && c.y - c.size < r[3] ? [r[0], r[1], r[2], Math.max(r[1] + body * 3, c.y - c.size * 1.05)] : r);
      continue;
    }
    // Nothing drawn nearby: the figure is the space between the caption and the body text. Tables are usually
    // captioned on top, so look below them first.
    const barriers = [...kept.filter((l) => l.x < x1 - 2 && l.x2 > x0 + 2 && isBody(l)), ...captions.filter((o) => o !== c).map((o) => o)];
    const aboveLine = barriers.filter((l) => l.y < c.y - c.size * 1.2).map((l) => (captions.includes(l) ? captionEnd.get(l)! : l)).sort((a, b) => b.y - a.y)[0];
    const belowLine = barriers.filter((l) => l.y > end.y + c.size * 0.8).sort((a, b) => a.y - b.y)[0];
    const top = aboveLine ? aboveLine.y + body * 0.5 : H * 0.055;
    const bottom = belowLine ? belowLine.y - belowLine.size * 1.15 : H * 0.95;
    const up: Region | null = c.y - c.size - top > body * 4 ? [x0 - 4, top, x1 + 4, c.y - c.size * 1.05] : null;
    const down: Region | null = bottom - end.y > body * 4 ? [x0 - 4, end.y + c.size * 0.4, x1 + 4, bottom] : null;
    const pick = /^Table/i.test(c.text.trim()) ? down ?? up : up ?? down;
    if (pick) captionRegion.set(c, pick);
  }
  const looseFigs = figs.filter((_, k) => !usedFigs.has(k));
  const regions = [...captionRegion.values(), ...looseFigs];
  // Large type over a picture is a title on a banner, not a figure label: keep it.
  const inFigure = (l: Line) => l.size < body * 1.4 && regions.some(([x0, y0, x1, y1]) => l.y - l.size / 2 > y0 && l.y - l.size / 2 < y1 && l.x >= x0 - 2 && l.x2 <= x1 + 2);

  // Reading order.
  let ordered: Line[];
  if (twoCol) {
    const inCol = new Set([...left, ...right]);
    const full = kept.filter((l) => !inCol.has(l));
    const colTop = Math.min(...[...left, ...right].map((l) => l.y));
    const colBottom = Math.max(...[...left, ...right].map((l) => l.y));
    ordered = [...full.filter((l) => l.y < colTop), ...left, ...right, ...full.filter((l) => l.y >= colTop && l.y <= colBottom), ...full.filter((l) => l.y > colBottom)];
  } else ordered = kept;

  const leftX = left.length ? Math.min(...left.map((x) => x.x)) : minX, rightX = right.length ? Math.min(...right.map((x) => x.x)) : mid;
  const colLeftOf = (l: Line) => (twoCol ? (l.x2 <= mid + W * 0.02 ? leftX : l.x >= mid - W * 0.02 ? rightX : minX) : median(kept.map((x) => x.x)));
  const lineGap = median(ordered.slice(1).map((l, i) => l.y - ordered[i].y).filter((g) => g > 0 && g < body * 3)) || body * 1.2;

  const blocks: Block[] = [];
  /** Appends a line's runs to a block, keeping bold and italic as style ranges and rejoining hyphenated words. */
  const pushRuns = (blk: Block, runs: Run[]) => {
    let text = blk.text;
    const styles = blk.styles ?? [];
    runs.forEach((r, k) => {
      let piece = r.text.replace(/\s+/g, ' ');
      if (k === 0 && text) {
        if (/[A-Za-z]-$/.test(text) && /^[a-z]/.test(piece.trimStart())) { text = text.slice(0, -1); piece = piece.trimStart(); } else piece = ` ${piece.trimStart()}`;
      } else if (k === 0) piece = piece.trimStart();
      const start = text.length;
      text += piece;
      if (r.b || r.i) {
        const flag = r.b && r.i ? 'bi' : r.b ? 'b' : 'i';
        const s0 = start + (piece.length - piece.trimStart().length), s1 = text.trimEnd().length;
        const prev = styles[styles.length - 1];
        if (s1 > s0) { if (prev && prev[2] === flag && prev[1] >= s0 - 1) prev[1] = s1; else styles.push([s0, s1, flag]); }
      }
    });
    blk.text = text;
    if (styles.length) blk.styles = styles;
  };

  // Footnotes and copyright blocks: smaller type near the bottom of the page. They gather into one note at the end
  // of the page instead of breaking into the text.
  const footnote = (l: Line) => l.size < body * 0.9 && l.y > H * 0.7 && !captionLines.has(l) && !inFigure(l);
  const notes: Line[] = [];
  let prev: Line | null = null;
  const placed = new Set<Region>();
  for (const l of ordered) {
    // Uncaptioned figures go where their top edge falls in the reading order (in the same column).
    const [sx0, sx1] = span(l.x, l.x2);
    for (const r of looseFigs) if (!placed.has(r) && r[1] <= l.y && r[0] < sx1 && r[2] > sx0) { blocks.push({ type: 'figure', text: '', region: r }); placed.add(r); prev = null; }
    const text = l.text.replace(/\s+/g, ' ').trim();
    if (!text || (inFigure(l) && !captionLines.has(l))) continue;
    // Glyphs from fonts without a character map come out as symbols or replacement characters: unreadable, skip.
    const readable = (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
    if (/\uFFFD/.test(text) || readable < text.replace(/\s/g, '').length * 0.45) continue;
    if (footnote(l)) { notes.push(l); continue; }

    if (captionLines.has(l)) {
      const last = blocks[blocks.length - 1];
      if (captions.includes(l) || last?.type !== 'caption') blocks.push({ type: 'caption', text: '', region: captionRegion.get(l) });
      pushRuns(blocks[blocks.length - 1], l.runs);
      prev = l;
      continue;
    }
    const allBold = l.runs.every((r) => r.b || !r.text.trim());
    const letters = text.replace(/[^A-Za-z]/g, '');
    const caps = letters.length >= 4 && letters === letters.toUpperCase() && text.length < 60;
    const otherFont = l.font !== bodyFont && Math.abs(l.size - body) < body * 0.25;
    const gapAbove = prev ? l.y - prev.y : Infinity;
    const startsBlock = !prev || gapAbove < 0 || gapAbove > lineGap * 1.25;
    // A numbered heading is a title, not a list item that runs on into a sentence ("4. VP-tree. A general…").
    const afterNumber = text.replace(/^\S+\s/, '');
    const numbered = /^(\d+(\.\d+)*\.?|[IVX]+\.|[A-Z]\.)\s+\S/.test(text) && text.length < 90 && !/[.:]$/.test(afterNumber)
      && !/[.;]\s+[A-Za-z]/.test(afterNumber) && (allBold || otherFont || caps || l.size >= body * 1.05);
    const big = l.size >= body * 1.15 && text.length < 160;
    const boldLine = allBold && text.length < 80 && startsBlock && !/[,;]$/.test(text) && !/\.\s\S/.test(text);
    // Under the title, before the abstract or first section: authors and affiliations, not headings.
    const titleSeen = blocks.some((b) => b.type === 'h' && (b.level ?? 3) <= 2);
    const beforeBody = !blocks.some((b) => b.type === 'p' || (b.type === 'h' && /^(abstract|\d|[IVX]+\.)/i.test(b.text)));
    if (titleSeen && beforeBody && l.y < H * 0.45 && !numbered && !/^abstract\b/i.test(text) && (big || boldLine || allBold || otherFont)) {
      const last = blocks[blocks.length - 1];
      if (last?.type === 'byline' && prev && l.y - prev.y < l.size * 2.2) last.text += ` · ${text}`;
      else blocks.push({ type: 'byline', text });
      prev = l;
      continue;
    }
    if (big || numbered || (caps && startsBlock && !/[.,;]$/.test(text)) || boldLine) {
      // The numbering says how deep a heading is ("3" section, "3.1" sub-section, "3.1.1" deeper; "IV." and "A."
      // for IEEE style); without numbering, size decides, and a body-size bold line is a sub-section.
      const num = text.match(/^(\d+(?:\.\d+)*)\.?\s/)?.[1];
      const level: 1 | 2 | 3 | 4 = l.size >= body * 1.6 ? 1
        : num ? (Math.min(4, num.split('.').length + 1) as 2 | 3 | 4)
        : /^[IVX]+\.\s/.test(text) ? 2 : /^[A-H]\.\s/.test(text) ? 3
        : caps || l.size >= body * 1.15 ? 2 : 3;
      const last = blocks[blocks.length - 1];
      const sameSize = prev && Math.abs(prev.size - l.size) < body * 0.08;
      // A second line of the same heading continues it, unless it starts a new numbered heading.
      const startsNew = /^(\d+(\.\d+)*\.?|[IVX]+\.|[A-H]\.)\s/.test(text);
      if (last?.type === 'h' && prev && sameSize && !startsNew && l.y - prev.y < l.size * 1.8 && l.y > prev.y) last.text += ` ${text}`;
      else blocks.push({ type: 'h', text, level });
      prev = l;
      continue;
    }
    const last = blocks[blocks.length - 1];
    const gap = prev ? l.y - prev.y : 0;
    const jumped = prev ? gap < 0 || gap > lineGap * 1.55 : true;
    const indent = l.x - colLeftOf(l);
    const indented = indent > body * 0.8 && indent < body * 4;
    const prevShort = prev ? prev.x2 - colLeftOf(prev) < (twoCol ? W * 0.36 : W * 0.6) && /[.!?:]["”)]?$/.test(prev.text.trim()) : false;
    const listItem = /^([•◦▪●‣–]|\(?\d{1,2}[.)]|\([a-z]\))\s/.test(text);
    // A run-in head: a short bold or italic phrase ending in "." or ":" that opens a paragraph ("Leader election.
    // Raft uses…"). It becomes a minor heading and the paragraph follows it.
    const first = l.runs[0], lead = first.text.trim();
    const runIn = (first.b || first.i) && l.runs.length > 1 && lead.length >= 3 && lead.length <= 70 && lead.split(/\s+/).length <= 9
      && /[.:]$/.test(lead) && !/^(e\.g|i\.e|et al|cf|vs)\.?$/i.test(lead) && l.runs.slice(1).some((r) => !r.b && r.text.trim())
      && (!prev || startsBlock || /[.!?:]["”)]?$/.test(prev.text.trim()));
    if (runIn) {
      blocks.push({ type: 'h', text: lead.replace(/[.:]$/, ''), level: 4 });
      const b: Block = { type: 'p', text: '' };
      pushRuns(b, l.runs.slice(1));
      blocks.push(b);
      prev = l;
      continue;
    }
    const continues = !listItem && last?.type === 'p' && !(jumped && /[.!?]["”)]?$/.test(last.text)) && !(indented && prevShort) && !(jumped && indented);
    if (continues) pushRuns(last, l.runs);
    else { const b: Block = { type: 'p', text: '' }; pushRuns(b, l.runs); blocks.push(b); }
    prev = l;
  }
  for (const r of looseFigs) if (!placed.has(r)) blocks.push({ type: 'figure', text: '', region: r });
  if (notes.length) { const n: Block = { type: 'note', text: '' }; for (const l of notes) pushRuns(n, l.runs); blocks.push(n); }
  return blocks.filter((b) => b.type === 'figure' || b.text.trim().length > 1);
}

/** True when a page's text layer is usable (scans have none or almost none). */
export const hasText = (blocks: Block[]) => blocks.reduce((n, b) => n + b.text.length, 0) > 200;
