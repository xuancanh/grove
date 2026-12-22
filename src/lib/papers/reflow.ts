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
 * - Layout: two-column pages read left column then right, and pages in three columns (or with a side column) read
 *   column by column from their gutters; subscripts, superscripts and footnote marks stay in their line; running
 *   headers, footers and page numbers are dropped; paragraphs split on vertical gaps and indents; hyphenated line
 *   ends are rejoined; reference lists keep one entry per paragraph.
 * - Size: the body text size comes from the whole document when the reader passes it (documentBodySize), so a page
 *   that is mostly references or footnotes still tells its prose from its headings.
 * - First page: the title and the author block under it are read apart from the body's columns (see frontMatter):
 *   one byline per author, or one list when the authors share their affiliation. Permission and copyright boxes,
 *   ACM and PVLDB reference formats and venue banners go to the notes at the end of the page.
 */
export type Region = [number, number, number, number];
/** A syntax colour for code: keyword, string, number, comment, function name, line number. */
export type Tone = 'kw' | 'str' | 'num' | 'com' | 'fn' | 'ln';
/**
 * Inline style ranges within a block's text: [start, end, 'b' | 'i' | 'bi' | '' (neither), tone?]. Ranges may
 * overlap (a bold keyword under a syntax colour); the renderer merges them.
 */
export type Style = [number, number, 'b' | 'i' | 'bi' | '', Tone?];
/**
 * Heading levels: 1 the title, 2 a section ("3", "IV."), 3 a sub-section ("3.1", "A."), 4 deeper ("3.1.1") and run-in
 * heads. A `code` block keeps its lines (joined with newlines, indented with spaces): `lang` is 'pseudo' for an
 * algorithm listing set in the text's own fonts (left unset for code in a typewriter face, whose language is
 * guessed when it is shown), and `gutter` the width of the line numbers that start each of its lines, if any.
 */
export interface Block { type: 'h' | 'p' | 'caption' | 'figure' | 'note' | 'byline' | 'code'; text: string; level?: 1 | 2 | 3 | 4; styles?: Style[]; region?: Region; lang?: string; gutter?: number }

interface Run { text: string; b: boolean; i: boolean }
interface Item { x: number; y: number; w: number; size: number; text: string; b: boolean; i: boolean; font: string }
interface Line { x: number; x2: number; y: number; size: number; runs: Run[]; text: string; font: string; fonts: Map<string, number>; its: Item[] }

interface TextItemLike { str: string; transform: number[]; width: number; height: number; fontName: string }
export interface PageLike {
  view: number[];
  pageNumber?: number;
  getViewport(o: { scale: number }): { width: number; height: number };
  getTextContent(): Promise<{ items: unknown[]; styles: Record<string, { fontFamily?: string }> }>;
  getOperatorList?(): Promise<{ fnArray: number[]; argsArray: unknown[] }>;
  commonObjs?: { get(id: string): unknown };
}
/**
 * pdf.js operator codes used here (pass pdfjs.OPS). The colour, clip and group codes are optional: without them
 * every path counts as drawn and nothing is clipped.
 */
export interface OpsLike {
  endPath: number; save: number; restore: number; transform: number; constructPath: number; paintFormXObjectBegin: number; paintFormXObjectEnd: number; paintImageXObject: number; paintInlineImageXObject: number; paintImageMaskXObject: number; paintImageXObjectRepeat: number; paintSolidColorImageMask: number
  fill?: number; eoFill?: number; stroke?: number; closeStroke?: number; clip?: number; eoClip?: number; setGState?: number; setFillRGBColor?: number; setStrokeRGBColor?: number; setFillTransparent?: number; setStrokeTransparent?: number; setFillColorN?: number; setStrokeColorN?: number; beginGroup?: number; endGroup?: number
  beginText?: number; setTextMatrix?: number; moveText?: number; setLeadingMoveText?: number; setLeading?: number; nextLine?: number; showText?: number; showSpacedText?: number; nextLineShowText?: number; nextLineSetSpacingShowText?: number
}

// Weight and slant from font names, including TeX's (CMBX, CMSSBX, CMTI) and Linux Libertine's (ACM: TB, TI, TBI).
const BOLD = /bold|black|heavy|semibold|demibold|medi(um)?\b|-medi|cmbx|cmssbx|cmb\b|,b\b|-bd\b|Lin(Libertine|Biolinum)[A-Z]*B/i;
const ITALIC = /italic|oblique|ital\b|cmti|cmsl|cmmi|-it\b|,i\b|Lin(Libertine|Biolinum)[A-Z]*I\b|MathMI/i;
// (IEEE numbers tables in Roman numerals: "TABLE IV".)
const CAPTION = /^((Figure|Fig\.?|Table|Listing|Algorithm|Exhibit)\s*\d+[A-Za-z]?|TABLE\s+[IVXL]{1,6})\s*[.:—–-]/i;
/** A reference list entry: "[12]", "[Lam78]", "[DG04a]", "[ABC+19]". */
const REF_START = /^\[(\d{1,3}|[A-Z][A-Za-z+-]{0,12}\s?\d{2,4}[a-z]?)\]\s?\S/;
/** Typewriter faces: code listings, algorithms, commands. */
const MONO = /mono|courier|consol|inconsolata|menlo|cmtt|sfmt|typewriter|nimbusmon|lucidacons|sourcecode|firacode|jetbrains|letter ?gothic|txtt|beramono|zi4/i;
const CAPTION_LOOSE = /^((Figure|Fig\.?|Table|Listing|Algorithm)\s*\d+[A-Za-z]?|TABLE\s+[IVXL]{1,6})\b/i;

// Symbol fonts without a Unicode map put their glyphs in the private use area: the common ones mapped back.
const PUA: Record<string, string> = { '\uF0B7': '•', '\uF0A7': '▪', '\uF0D8': '➢', '\uF0FC': '✓', '\uF0AE': '→', '\uF0AC': '←', '\uF0DE': '⇒', '\uF0B4': '×', '\uF0B3': '≥', '\uF0A3': '≤', '\uF0B9': '≠', '\uF0BB': '≈', '\uF0A5': '∞', '\uF0B1': '±', '\uF0D7': '·', '\uF0E0': '◊', '\uF06C': 'λ', '\uF061': 'α', '\uF062': 'β', '\uF064': 'δ', '\uF065': 'ε', '\uF06D': 'μ', '\uF070': 'π', '\uF073': 'σ', '\uF02D': '−', '\uF02B': '+', '\uF03D': '=', '\uF028': '(', '\uF029': ')', '\uF8EE': '⌈', '\uF8F9': '⌉', '\uF8F0': '⌊', '\uF8FB': '⌋' };
/**
 * Tidies a run's text: collapses white space, maps symbol-font characters, drops the ones nothing can show, and
 * closes up words that OCR spelt out letter by letter ("s t r u c t u r e s").
 */
const clean = (t: string) => t.replace(/\s+/g, ' ').replace(/[\uE000-\uF8FF]/g, (c) => PUA[c] ?? '')
  // TeX accents set as a separate mark before the letter ("Universit ¨at"): put them on the letter.
  .replace(/ ?([¨´]) ?(\p{L})/gu, (_m, a: string, c: string) => (c + (a === '¨' ? '\u0308' : '\u0301')).normalize('NFC'))
  .replace(/(^|[^\p{L}\p{N}])((?:\p{L} ){3,}\p{L})(?=$|[^\p{L}\p{N}])/gu, (_m, pre: string, word: string) => pre + word.replace(/ /g, ''));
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

/**
 * Gutters of a page set in three or more columns (magazines, CACM, IEEE Micro), or in two columns split away from
 * the middle (a side column of notes): vertical strips that almost no row of body text crosses, with text on both
 * sides. Ordinary two-column pages are left to the simpler rule around the middle.
 */
function findGutters(items: { x: number; y: number; w: number; size: number; text: string }[], body: number, W: number): [number, number][] {
  const main = items.filter((it) => Math.abs(it.size - body) <= body * 0.2 && it.text.trim().length > 1);
  if (main.length < 40) return [];
  const rows = new Map<number, [number, number][]>();
  for (const it of main) { const k = Math.round(it.y / 2); if (!rows.has(k)) rows.set(k, []); rows.get(k)!.push([it.x, it.x + it.w]); }
  if (rows.size < 20) return [];
  const cover = new Float32Array(Math.ceil(W) + 1);
  for (const spans of rows.values()) {
    const hit = new Uint8Array(cover.length);
    for (const [a, b] of spans) for (let x = Math.max(0, Math.floor(a)); x <= Math.min(W, Math.ceil(b)); x++) hit[x] = 1;
    for (let x = 0; x < hit.length; x++) cover[x] += hit[x];
  }
  const lo = Math.min(...main.map((it) => it.x)), hi = Math.max(...main.map((it) => it.x + it.w));
  const limit = Math.max(1, rows.size * 0.05), wide = Math.max(6, body * 0.6);
  const out: [number, number][] = [];
  let start = -1;
  for (let x = Math.ceil(lo); x <= Math.floor(hi); x++) {
    const empty = cover[x] <= limit;
    if (empty && start < 0) start = x;
    if ((!empty || x === Math.floor(hi)) && start >= 0) {
      if (x - start >= wide && start - lo > (hi - lo) * 0.15 && hi - x > (hi - lo) * 0.15) out.push([start, x]);
      start = -1;
    }
  }
  // Each column between gutters must carry a fair share of the text.
  const edges = [lo, ...out.flatMap(([a, b]) => [a, b]), hi];
  for (let k = 0; k < edges.length; k += 2) {
    let n = 0;
    for (let x = Math.floor(edges[k]); x < edges[k + 1]; x++) n += cover[x];
    if (edges[k + 1] - edges[k] < (hi - lo) * 0.15 || n < rows.size * 3) return [];
  }
  // One gutter well off the middle (a narrow side column next to the text), or a very wide one (narrow columns either
  // side of a pull quote or a figure), also needs the general rule.
  const odd = (g: [number, number]) => Math.abs((g[0] + g[1]) / 2 - W / 2) > W * 0.06 || g[1] - g[0] > W * 0.12;
  return out.length >= 2 || (out.length === 1 && odd(out[0])) ? out : [];
}

/**
 * What is drawn on a page: the boxes of its paths and images, which of them are images, and where text was set that
 * a clipping path hides (`hidden`, the starting points of those runs of text).
 */
export interface Drawing { boxes: Region[]; images: Set<Region>; hidden: [number, number][] }
const area = (r: Region) => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);
const meet = (a: Region, b: Region): Region | null => {
  const r: Region = [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
  return r[2] > r[0] && r[3] > r[1] ? r : null;
};
const join = (a: Region, b: Region): Region => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
const within = (a: Region, b: Region, tol = 0.5) => a[0] >= b[0] - tol && a[1] >= b[1] - tol && a[2] <= b[2] + tol && a[3] <= b[3] + tol;
/** White or nearly white ("#fefefe"): paint that does not show on the page. */
const blank = (c: unknown) => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c) && [1, 3, 5].every((k) => parseInt(c.slice(k, k + 2), 16) >= 0xf6);

/**
 * Bounding boxes of everything drawn (images and paths), in top-left page coordinates at scale 1.
 * - Only what shows: a path filled in white or fully transparent paint (the background of a chart pasted from a
 *   spreadsheet, the white cells of a table), and a stroke in white, are left out, because a figure's crop grows to
 *   the boxes and would take in empty page or the text beside it.
 * - Clipped: a box is cut to the clipping paths, form and group bounds in force when it is drawn (a chart drawn on a
 *   larger canvas than it shows).
 */
export async function drawnBoxes(page: PageLike, ops: OpsLike, H: number): Promise<Drawing> {
  const images = new Set<Region>();
  const hidden: [number, number][] = [];
  if (!page.getOperatorList) return { boxes: [], images, hidden };
  const list = await page.getOperatorList();
  const [vx0, vy0] = [page.view[0] ?? 0, page.view[1] ?? 0];
  const boxes: Region[] = [];
  interface State { ctm: number[]; fill: boolean; stroke: boolean; fa: number; sa: number; clip: Region | null; form: number }
  let st: State = { ctm: [1, 0, 0, 1, 0, 0], fill: true, stroke: true, fa: 1, sa: 1, clip: null, form: 0 };
  const stack: State[] = [];
  const push = () => stack.push({ ...st });
  const pop = () => { st = stack.pop() ?? { ctm: [1, 0, 0, 1, 0, 0], fill: true, stroke: true, fa: 1, sa: 1, clip: null, form: 0 }; };
  const boxOf = (m: number[], x0: number, y0: number, x1: number, y1: number): Region => {
    const pts = [apply(m, x0, y0), apply(m, x1, y0), apply(m, x0, y1), apply(m, x1, y1)];
    const xs = pts.map((p) => p[0] - vx0), ys = pts.map((p) => H - (p[1] - vy0));
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  };
  const clipTo = (r: Region) => { st.clip = st.clip ? meet(st.clip, r) ?? [r[0], r[1], r[0], r[1]] : r; };
  const add = (r: Region, image = false) => {
    // (A box with no width, a horizontal rule, still counts: it is clipped by edges only.)
    const c = st.clip ? [Math.max(r[0], st.clip[0]), Math.max(r[1], st.clip[1]), Math.min(r[2], st.clip[2]), Math.min(r[3], st.clip[3])] as Region : r;
    if (c[2] < c[0] || c[3] < c[1]) return;
    boxes.push(c);
    if (image) images.add(c);
  };
  const fills = new Set([ops.fill, ops.eoFill].filter((x) => x !== undefined));
  const strokes = new Set([ops.stroke, ops.closeStroke].filter((x) => x !== undefined));
  let pendingClip = false;
  // Text: where each run starts (the line matrix, moved by Td, TD, T* and Tm). A run that starts outside the clip in
  // force is hidden (a chart's data sheet pasted under it, cut off by the chart's bounds).
  let tlm = [1, 0, 0, 1, 0, 0], leading = 0;
  const moveText = (tx: number, ty: number) => { tlm = mul(tlm, [1, 0, 0, 1, tx, ty]); };
  const shows = new Set([ops.showText, ops.showSpacedText, ops.nextLineShowText, ops.nextLineSetSpacingShowText].filter((x) => x !== undefined));
  for (let i = 0; i < list.fnArray.length; i++) {
    const fn = list.fnArray[i], args = list.argsArray[i] as unknown[] | null;
    if (fn === ops.beginText) tlm = [1, 0, 0, 1, 0, 0];
    else if (fn === ops.setTextMatrix) { const m = (Array.isArray(args) && args.length === 6 ? args : args?.[0]) as ArrayLike<number> | undefined; if (m && m.length === 6) tlm = Array.from(m); }
    else if (fn === ops.moveText) moveText(Number(args?.[0]) || 0, Number(args?.[1]) || 0);
    else if (fn === ops.setLeadingMoveText) { leading = -(Number(args?.[1]) || 0); moveText(Number(args?.[0]) || 0, Number(args?.[1]) || 0); }
    else if (fn === ops.setLeading) leading = Number(args?.[0]) || 0;
    else if (fn === ops.nextLine) moveText(0, -leading);
    else if (shows.has(fn)) {
      if (fn === ops.nextLineShowText || fn === ops.nextLineSetSpacingShowText) moveText(0, -leading);
      // (Only inside a form or group, a chart or a picture placed whole, and a clip about a figure's size: clips the
      // page's own content sets are not always honoured by viewers, and the text under them shows.)
      if (st.clip && st.form > 0 && area(st.clip) < (page.getViewport({ scale: 1 }).width * H) * 0.4) {
        const [px, py] = apply(mul(st.ctm, tlm), 0, 0);
        const x = px - vx0, y = H - (py - vy0), c = st.clip;
        if (x < c[0] - 1 || x > c[2] + 1 || y < c[1] - 1 || y > c[3] + 1) hidden.push([x, y]);
      }
    }
    if (fn === ops.save) push();
    else if (fn === ops.restore) pop();
    else if (fn === ops.transform) st.ctm = mul(st.ctm, args as number[]);
    else if (fn === ops.paintFormXObjectBegin) {
      push();
      st.form++;
      const m = args?.[0] as ArrayLike<number> | null, bb = args?.[1] as ArrayLike<number> | null;
      if (m && m.length === 6) st.ctm = mul(st.ctm, Array.from(m));
      if (bb && bb.length === 4) clipTo(boxOf(st.ctm, bb[0], bb[1], bb[2], bb[3]));
    } else if (fn === ops.paintFormXObjectEnd) pop();
    else if (fn === ops.beginGroup) {
      push();
      st.form++;
      const g = args?.[0] as { bbox?: ArrayLike<number> | null; matrix?: ArrayLike<number> | null } | undefined;
      if (g?.bbox && g.bbox.length === 4) clipTo(boxOf(g.matrix && g.matrix.length === 6 ? mul(st.ctm, Array.from(g.matrix)) : st.ctm, g.bbox[0], g.bbox[1], g.bbox[2], g.bbox[3]));
    } else if (fn === ops.endGroup) pop();
    else if (fn === ops.clip || fn === ops.eoClip) pendingClip = true;
    else if (fn === ops.setFillRGBColor) st.fill = !blank(args?.[0]);
    else if (fn === ops.setStrokeRGBColor) st.stroke = !blank(args?.[0]);
    else if (fn === ops.setFillTransparent) st.fill = false;
    else if (fn === ops.setStrokeTransparent) st.stroke = false;
    else if (fn === ops.setFillColorN) st.fill = true;
    else if (fn === ops.setStrokeColorN) st.stroke = true;
    else if (fn === ops.setGState) {
      for (const kv of (args?.[0] as [string, unknown][] | undefined) ?? []) {
        if (kv[0] === 'ca' && typeof kv[1] === 'number') st.fa = kv[1];
        if (kv[0] === 'CA' && typeof kv[1] === 'number') st.sa = kv[1];
      }
    } else if (fn === ops.paintImageXObject || fn === ops.paintInlineImageXObject || fn === ops.paintImageMaskXObject || fn === ops.paintImageXObjectRepeat || fn === ops.paintSolidColorImageMask) add(boxOf(st.ctm, 0, 0, 1, 1), true);
    else if (fn === ops.constructPath) {
      const mm = args?.[2] as ArrayLike<number> | undefined;
      const ok = !!mm && mm.length >= 4 && Number.isFinite(mm[0]);
      const box = ok ? boxOf(st.ctm, mm[0], mm[1], mm[2], mm[3]) : null;
      // A path that ends without painting (`n`) is a clipping region, not something drawn.
      if (pendingClip) { pendingClip = false; if (box) clipTo(box); }
      if (args?.[0] === ops.endPath || !box) continue;
      const shows = fills.has(args?.[0] as number) ? st.fill && st.fa > 0.02 : strokes.has(args?.[0] as number) ? st.stroke && st.sa > 0.02 : (st.fill && st.fa > 0.02) || (st.stroke && st.sa > 0.02);
      if (shows) add(box);
    }
  }
  return { boxes, images, hidden };
}

/**
 * The parts of a page that decide where a figure's crop may go: what is drawn, the text that may belong to a
 * figure (labels, cells, legends: `soft`), and the text that never does (prose, captions, headings, running heads:
 * `hard`). All boxes are in top-left page coordinates.
 */
export interface FitParts { drawn: Region[]; soft: Region[]; hard: Region[]; body: number; W: number; H: number }

/**
 * Fits a figure's crop to what it shows: tight, complete, and clear of the text around it.
 * - Complete: a drawing or a label that the edge cuts through is taken in, unless that would take in a line of
 *   prose, a caption or a heading, or grow the crop by more than a few lines.
 * - Clear: a line of prose, caption or heading that the crop takes in or cuts is cut away, on the side that keeps
 *   most of the figure; one that most of the figure surrounds is part of it (a sentence in a diagram) and stays.
 * - Tight: the crop shrinks to what is drawn and written inside it, with a small margin.
 * Returns null when nothing is left inside.
 */
export function fitRegion(r0: Region, parts: FitParts): Region | null {
  const { body, W, H } = parts;
  const reach: Region = [r0[0] - body * 10, r0[1] - body * 10, r0[2] + body * 10, r0[3] + body * 10];
  const near = (bs: Region[]) => bs.filter((b) => meet(b, reach) || (b[2] - b[0] < 0.5 || b[3] - b[1] < 0.5 ? b[0] <= reach[2] && b[2] >= reach[0] && b[1] <= reach[3] && b[3] >= reach[1] : false));
  // (Rules have no height: they are given a little, so they meet the boxes they cross and the edge just past them.)
  const thick = (b: Region): Region => (b[2] - b[0] < 1.5 || b[3] - b[1] < 1.5 ? [b[0] - 1, b[1] - 1, Math.max(b[2], b[0] + 0.6) + 1, Math.max(b[3], b[1] + 0.6) + 1] : b);
  const drawn = near(parts.drawn).map(thick), soft = near(parts.soft), hard = near(parts.hard);
  let r: Region = [...r0];
  const touches = (a: Region, b: Region) => a[0] < b[2] - 0.5 && a[2] > b[0] + 0.5 && a[1] < b[3] - 0.5 && a[3] > b[1] + 0.5;
  // Complete.
  for (let pass = 0; pass < 8; pass++) {
    let changed = false;
    for (const b of [...drawn, ...soft]) {
      if (!touches(b, r) || within(b, r) || area(b) > area(r) * 2) continue;
      const c = join(r, b);
      const w0 = r[2] - r[0], h0 = r[3] - r[1];
      // (A table set across both columns under a caption in one of them may double in width.)
      if (c[2] - c[0] > Math.max(w0 + body * 6, w0 * 2.2) || c[3] - c[1] > Math.max(h0 + body * 6, h0 * 1.5)) continue;
      if (hard.some((h) => touches(h, c) && !touches(h, r))) continue;
      r = c;
      changed = true;
    }
    if (!changed) break;
  }
  // Clear.
  const mass = (q: Region) => drawn.reduce((n, b) => n + area(meet(b, q) ?? [0, 0, 0, 0]), 0) + soft.reduce((n, b) => n + area(meet(b, q) ?? [0, 0, 0, 0]), 0);
  const internal = new Set<Region>();
  for (let pass = 0; pass < 40; pass++) {
    const h = hard.find((x) => !internal.has(x) && touches(x, r));
    if (!h) break;
    const cuts: Region[] = [[r[0], h[3] + 0.5, r[2], r[3]], [r[0], r[1], r[2], h[1] - 0.5], [h[2] + 0.5, r[1], r[2], r[3]], [r[0], r[1], h[0] - 0.5, r[3]]]
      .filter((q) => q[2] - q[0] > body && q[3] - q[1] > body) as Region[];
    const total = mass(r);
    const best = cuts.map((q) => ({ q, m: mass(q) })).sort((p, q) => q.m - p.m)[0];
    if (best && (total <= 0 || best.m >= total * 0.75)) r = best.q; else internal.add(h);
  }
  // Tight.
  const inside = [...drawn, ...soft, ...internal].map((b) => meet(thick(b), r)).filter((b): b is Region => !!b);
  if (!inside.length) return null;
  const c = inside.reduce(join);
  // (The margin stops short of the text around: a caption set close under a table is not shaved into the crop.)
  const m = 2.5;
  const out: Region = [Math.max(0, r[0] - m, c[0] - m), Math.max(0, r[1] - m, c[1] - m), Math.min(W, r[2] + m, c[2] + m), Math.min(H, r[3] + m, c[3] + m)];
  for (const h of hard) {
    if (internal.has(h) || !touches(h, out) || touches(h, c)) continue;
    if (h[3] <= c[1] + 0.5) out[1] = Math.max(out[1], h[3]); else if (h[1] >= c[3] - 0.5) out[3] = Math.min(out[3], h[1]);
    else if (h[2] <= c[0] + 0.5) out[0] = Math.max(out[0], h[2]); else if (h[0] >= c[2] - 0.5) out[2] = Math.min(out[2], h[0]);
  }
  return out[2] - out[0] > 2 && out[3] - out[1] > 2 ? out : null;
}

/**
 * The block of content next to a caption, when nothing drawn marks the figure (a table set in text, a figure
 * drawn as one image): within `space`, the pieces (drawn boxes, text) nearest the caption, stepping away from it
 * while the gaps between them stay under a few lines. `from` is the caption's side of the space: 'bottom' when the
 * caption is under it. Returns their box, or null.
 */
export function nearestBlock(space: Region, pieces: Region[], from: 'top' | 'bottom', body: number): Region | null {
  const ps = pieces.map((p) => meet([p[0], p[1], Math.max(p[2], p[0] + 0.6), Math.max(p[3], p[1] + 0.6)], space)).filter((p): p is Region => !!p)
    .sort((a, b) => (from === 'bottom' ? b[3] - a[3] : a[1] - b[1]));
  let edge = from === 'bottom' ? space[3] : space[1], box: Region | null = null;
  for (const p of ps) {
    const gap = from === 'bottom' ? edge - p[3] : p[1] - edge;
    if (gap > body * (box ? 3.2 : 4.5)) break;
    box = box ? join(box, p) : p;
    edge = from === 'bottom' ? Math.min(edge, p[1]) : Math.max(edge, p[3]);
  }
  return box;
}

// ── front matter: the title and author block of a paper's first page ──
const ABSTRACT = /^\s*(a\s?b\s?s\s?t\s?r\s?a\s?c\s?t|summary)\b/i;
/** Headings that start the body (or the keywords after the abstract): the author block ends above them. */
const BODY_HEAD = /^((1|I)\.?\s+)?introduction\b|^(keywords?|key words|index terms|categories and subject descriptors|ccs concepts|general terms)\b/i;
const EMAIL = /[\w.+-]+@[\w-]+(\.[\w-]+)+|\}\s?@|@[\w-]+\.[a-z]{2,}|^(e-?mail|https?:\/\/|www\.)/i;
const AFFIL = /(?<![\p{L}])(Universit(y|ät|é|à|a|e|eit)|Institut(e|o)?|College|Laborator(y|ies|ium)|Labs?|Research|Inc|Corporation|Corp|LLC|Ltd|GmbH|Department|D[eé]partement|Departament|Dept|School|Faculty|Academy|Polytechnic|Center|Centre|Foundation|Hospital|Google|Microsoft|Facebook|Meta|Amazon|IBM|Intel|NVIDIA|Alibaba|ByteDance|Huawei|Tencent|Baidu|Oracle|VMware|Databricks|Berkeley|Stanford|MIT|CMU|ETH|EPFL|KAIST|USA|U\.S\.A|China|Germany|Switzerland|France|Japan|Canada|UK|Israel|Korea|India|Singapore|Netherlands|Italy|Spain|Sweden|Australia)(?![\p{L}])/u;
/** Affiliation and footnote marks set small beside a name: digits, commas and the usual symbols. */
const MARK = /^[\s\d,*∗†‡§¶#⋆✝♠♣♥♦♡♢♤♧♯♮⁎&?]+$/;
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
/** A venue, track or version banner set among the authors. */
const VENUE = /\b(track|session|industry paper|research paper|extended version|full version|technical report|preprint|accepted (at|to|for)|to appear|camera[- ]ready|invited (paper|talk|plenary)|plenary|regular paper|short paper|demo paper|keynote|artifact)\b/i;
/** Permission and copyright boxes, reference-format blocks and venue banners: not part of the paper's text. */
/** Publisher cover-page banners (USENIX and others put one on a page of its own before the paper). */
const COVER = /^this paper is (included|published) in the proceedings\b/i;
const BOILER = /^(permission to make digital|permission to copy|copyright|©|\(c\)\s*\d{4}|acm reference format|pvldb reference format|proceedings of the vldb endowment|this work is licensed|licensed under|publication rights licensed|request permissions|this paper is included in|open access to the proceedings|isbn\b|https?:\/\/doi\.org\/|[\d*∗†‡§¶]?\s*(the authors? can be reached|authors?[’'] (e-?mail )?addresses|authors? e-?mails?|e-?mail addresses|correspondence to|corresponding authors?\b))/i;

/**
 * The front of a paper's first page: the title, then the author block between it and the abstract (or the first
 * heading, or the first paragraph of the body). The author block is read here and kept out of the column logic used
 * for the body, because its columns (one per author: name, affiliation, email) are not the body's columns and read
 * line by line they mix every author's details together.
 *
 * - The block is cut into rows (lines on one baseline) and each row into segments at clear gaps. A segment joins the
 *   one above it when the two are aligned (same centre or edge) and close, and every pair that overlaps across the
 *   two rows is aligned too: a column of name, affiliation and email. A grid of names, whose rows do not line up,
 *   stays row by row; a list of names wrapped over several lines (the line ends with a comma) stays one list.
 * - Affiliation marks (small digits and symbols) become superscripts on the name or affiliation they touch; a line
 *   that starts with one is a legend ("¹UC Berkeley ²Stanford") and belongs to all the authors.
 * - Each author with details becomes one byline ("Name\nAffiliation\nemail", the name in bold), in reading order: row
 *   by row, left to right. Authors without details are listed together in one byline; legends, a shared
 *   affiliation and emails follow as plain bylines. Five or more authors who share one affiliation become a list
 *   of names, the affiliation once and the emails.
 * - Old and scanned papers set every word apart: the space between words is measured on the line, so only a wider
 *   space separates two authors.
 * - Lines above the title (a venue banner, a permission note) move to the page's notes.
 * - It gives up (null: the page is read as before) when it finds no title, no end to the author block, or a block
 *   too tall or too long in its lines to be authors.
 */
function frontMatter(lines: Line[], body: number, W: number, H: number, drawn: Region[], pageNo: number): { blocks: Block[]; used: Set<Line>; notes: Line[] } | null {
  const sorted = [...lines].sort((p, q) => p.y - q.y || p.x - q.x);
  const letters = (t: string) => (t.match(/\p{L}/gu) ?? []).length;
  const label = (l: Line) => { const t = l.text.trim(); return ABSTRACT.test(t) || (BODY_HEAD.test(t) && t.length < 60); };
  // The title: the largest type in the top half of the page (not a numbered heading, a caption or the abstract's
  // label), and the lines that follow it at nearly that size. Over an abstract, a title may be set only a little
  // larger than the text (bold capitals at 12 points over 10).
  const hasAbstract = sorted.some((l) => ABSTRACT.test(l.text.trim()));
  const big = sorted.filter((l) => l.y < H * 0.5 && (l.size >= body * 1.3 || (hasAbstract && l.y < H * 0.25 && l.size >= body * 1.15))
    && letters(l.text) >= 3 && !/^(\d+(\.\d+)*\.?|[IVX]+\.)\s/.test(l.text.trim()) && !CAPTION_LOOSE.test(l.text.trim()) && !label(l));
  if (!big.length) return null;
  const tSize = Math.max(...big.map((l) => l.size));
  const first = big.find((l) => l.size >= tSize * 0.9)!;
  const title: Line[] = [first];
  // A title set in one column of the page (old journals) keeps to it: lines beside it (the other column, a badge in
  // the margin) are passed over, and the author block is looked for under it in that column.
  const overFirst = (l: Line) => l.x < first.x2 && l.x2 > first.x;
  for (const l of sorted) {
    // (Pieces of a title line split at the page's middle are on its baseline.)
    if (l === first || l.y < first.y - 1 || (!overFirst(l) && !title.some((t) => Math.abs(t.y - l.y) < 2))) continue;
    const last = title[title.length - 1];
    // (A line a little smaller continues the title only in the title's weight and face, and at its line spacing:
    // authors are set below it, smaller, usually not bold, and after a wider space.)
    const like = l.font === first.font && l.runs.every((r) => r.b || !r.text.trim()) === first.runs.every((r) => r.b || !r.text.trim());
    if ((l.size >= tSize * 0.92 ? l.y - last.y < tSize * 2 : l.size >= tSize * 0.8 && like && l.y - last.y < tSize * 1.45) && !label(l)) title.push(l);
    else if (Math.abs(l.y - last.y) > tSize * 0.5) break;
  }
  // A title is a line or a few; a block of text set large (a scan's text layer) is not.
  if (title.reduce((n, l) => n + l.text.length, 0) > 250) return null;
  const titleBottom = Math.max(...title.map((l) => l.y));
  const tx = Math.min(...title.map((l) => l.x)), tx2 = Math.max(...title.map((l) => l.x2));
  const column = tx2 - tx < W * 0.55 && tx2 < W * 0.6;
  const inColumn = (l: Line) => !column || (l.x < tx2 + body && l.x2 > tx - body && l.x2 < W * 0.62);
  const above = sorted.filter((l) => l.y < first.y - first.size * 0.8 && inColumn(l));
  if (above.length > 12 || above.some((l) => l.y > H * 0.4 || label(l))) return null;

  // Where the body starts: the abstract, the first section or keywords, a caption, a figure, or a paragraph (three
  // lines of body text sharing their left edge, two of them their right edge too).
  const below = sorted.filter((l) => l.y > titleBottom + 1 && !title.includes(l) && inColumn(l));
  let stop = Infinity, abstract = false;
  for (const l of below) {
    const t = l.text.trim();
    if (label(l) || CAPTION_LOOSE.test(t) || BOILER.test(t)) {
      stop = Math.min(stop, l.y - l.size);
      if (ABSTRACT.test(t)) abstract = true;
    }
  }
  const prose = (l: Line) => l.size > body * 0.6 && l.size < body * 1.2 && l.text.trim().length >= 35;
  for (let k = 0; k < below.length; k++) {
    const s = below[k];
    if (s.y - s.size > stop) break;
    if (!prose(s)) continue;
    const run = [s];
    for (const m of below.slice(k + 1)) {
      const last = run[run.length - 1];
      if (m.y - last.y > s.size * 1.9) break;
      if (m.y > last.y + 1 && Math.abs(m.x - s.x) <= 2 && prose(m)) run.push(m);
      if (run.length === 3) break;
    }
    if (run.length < 3 || !run.some((a, i) => run.some((b, j) => j > i && Math.abs(a.x2 - b.x2) <= 2))) continue;
    // A first line set in by an indent starts the paragraph.
    const lead = below.find((p) => p.y < s.y && s.y - p.y <= s.size * 1.9 && Math.abs(p.x2 - s.x2) <= 2 && p.x > s.x && p.x - s.x < body * 3);
    stop = Math.min(stop, (lead ?? s).y - (lead ?? s).size);
    break;
  }
  // A sentence: mostly words in lower case (names and affiliations are capitalised).
  const sentence = (l: Line) => {
    const t = clean(below.filter((o) => Math.abs(o.y - l.y) < 2).map((o) => o.text).join(' ')), ws = t.trim().split(/\s+/).filter((w) => /\p{L}/u.test(w));
    return ws.length >= 8 && ws.filter((w) => /^\p{Ll}/u.test(w)).length >= ws.length * 0.55 && !EMAIL.test(t) && !AFFIL.test(t);
  };
  const firstSentence = below.find((l) => l.y - l.size < stop && sentence(l) && l.size > body * 0.6 && l.size < body * 1.25);
  if (firstSentence) stop = Math.min(stop, firstSentence.y - firstSentence.size);
  for (const d of drawn) {
    const w = d[2] - d[0], h = d[3] - d[1];
    // (Not a frame or a shaded band behind text: a figure's top is not covered by lines of text.)
    const behindText = below.some((l) => l.size >= body * 0.85 && l.y > d[1] && l.y < d[1] + body * 3 && l.x >= d[0] - 2 && l.x2 <= d[2] + 2);
    if (d[1] > titleBottom && w > W * 0.2 && h > body * 3 && w * h < W * H * 0.5 && !behindText) stop = Math.min(stop, d[1]);
  }
  // A page after the first is a paper's front only when it has an abstract (the first page was a cover).
  // (A long list of authors may fill most of the page above its abstract.)
  if (!Number.isFinite(stop) || (pageNo > 1 && !abstract) || stop - titleBottom > H * (abstract ? 0.75 : 0.5)) return null;
  const region = below.filter((l) => l.y <= stop + 1);
  if (region.length > 200 || region.some((l) => l.text.trim().length > 200)) return null;

  // Rows, then segments.
  interface Seg { x: number; x2: number; y: number; size: number; b: boolean; text: string; row: number; legend: boolean; commas: boolean; name: boolean; up?: Seg; down?: Seg }
  const rows: { y: number; lines: Line[] }[] = [];
  // (Type far smaller than the text is a badge or a logo's lettering, not an author: it is dropped.)
  for (const l of region.filter((o) => o.size >= body * 0.55)) {
    const r = rows.find((o) => Math.abs(o.y - l.y) < Math.max(2, l.size * 0.4));
    if (r) r.lines.push(l); else rows.push({ y: l.y, lines: [l] });
  }
  rows.sort((p, q) => p.y - q.y);
  // The space between words: measured where the block is set word by word (old and scanned papers), else about a
  // third of the type size. Only a wider space between two names separates two authors.
  // (Word by word: most pieces of text are single words. The space is then the commoner, smaller gap between them;
  // names and columns are set further apart, and fewer.)
  const pieces = rows.flatMap((r) => r.lines.flatMap((l) => l.its)).filter((i) => !MARK.test(i.text));
  const wordByWord = pieces.length >= 6 && pieces.filter((i) => !/\s/.test(i.text.trim())).length >= pieces.length * 0.7;
  const gaps = wordByWord ? rows.flatMap((r) => {
    const ws = r.lines.flatMap((l) => l.its).filter((i) => !MARK.test(i.text)).sort((p, q) => p.x - q.x);
    return ws.slice(1).map((i, k) => (i.x - (ws[k].x + ws[k].w)) / i.size).filter((g) => g > 0.05 && g < 8);
  }).sort((p, q) => p - q) : [];
  const wordSpace = gaps.length >= 3 ? gaps[Math.floor(gaps.length * 0.3)] : 0.28;
  const segRows: Seg[][] = rows.map((r) => {
    const its = r.lines.flatMap((l) => l.its).sort((p, q) => p.x - q.x);
    const plain = its.filter((i) => !MARK.test(i.text));
    const size = Math.max(...(plain.length ? plain : its).map((i) => i.size));
    const isMark = (i: Item) => MARK.test(i.text) && i.size < size * 0.88;
    const sup = (t: string) => t.replace(/\s+/g, '').replace(/\d/g, (d) => SUP[+d]).replace(/\?/g, '*');
    const word = size * wordSpace;
    const wide = Math.max(size * 0.45, word * 1.8), apart = Math.max(size * 0.9, word * 2.2);
    const out: Seg[] = [];
    let cur: Seg | null = null;
    its.forEach((it, k) => {
      const mark = isMark(it);
      // A mark belongs to the text it touches: the name before it, or the affiliation after it (a legend).
      const next = its.slice(k + 1).find((o) => !isMark(o));
      const prefix = mark && !!next && next.x - (it.x + it.w) < (cur ? it.x - cur.x2 : Infinity);
      const gap = cur ? it.x - cur.x2 : 0;
      if (!cur || ((!mark || prefix) && gap > apart)) {
        if (cur) out.push(cur);
        cur = { x: it.x, x2: it.x + it.w, y: r.y, size, b: false, text: mark ? sup(it.text) : it.text, row: 0, legend: prefix, commas: false, name: false };
        if (!mark && it.text.includes(',')) cur.commas = true;
        return;
      }
      let sep = '';
      if (!mark || prefix) {
        const t = cur.text.trimEnd();
        if (gap > wide && !/[,;&]$|\band$/.test(t) && !/^\s*([,;&]|and\b)/.test(it.text)) sep = ', ';
        else if (gap > it.size * 0.15 && !cur.text.endsWith(' ') && !it.text.startsWith(' ')) sep = ' ';
      }
      cur.text += sep + (mark ? sup(it.text) : it.text);
      if (!mark && it.text.includes(',')) cur.commas = true;
      cur.x2 = Math.max(cur.x2, it.x + it.w);
    });
    if (cur) out.push(cur);
    for (const s of out) {
      s.text = clean(s.text).trim();
      const sIts = its.filter((i) => i.x >= s.x - 0.5 && i.x + i.w <= s.x2 + 0.5 && !isMark(i));
      s.b = sIts.filter((i) => i.b).reduce((n, i) => n + i.text.length, 0) > sIts.reduce((n, i) => n + i.text.length, 0) / 2;
      if (sIts.length) s.size = Math.max(...sIts.map((i) => i.size));
      // A venue or track banner ("Operational Systems Track") is not an author.
      if (VENUE.test(s.text)) s.legend = true;
    }
    // A row of marks alone (they found no name to sit by) says nothing on its own.
    return out.filter((s) => letters(s.text) > 0);
  }).filter((r) => r.length);
  // A subtitle: a first row set nearly as large as the title, or bold like it (author names are smaller, and not
  // bold under a bold title).
  const subtitle: Seg[] = [];
  const titleBold = first.runs.every((r) => r.b || !r.text.trim());
  const subtitleLike = (s: Seg) => s.size >= body * 1.2 && (s.size >= tSize * 0.75 || (titleBold && s.b)) && s.size >= median(segRows.slice(1).flat().map((o) => o.size)) * 1.15;
  while (segRows.length > 1 && segRows[0].length === 1 && subtitleLike(segRows[0][0])) subtitle.push(segRows.shift()![0]);
  segRows.forEach((r, i) => r.forEach((s) => { s.row = i; }));
  const segs = segRows.flat();

  // Names: set in the style of the first plain segment (not an email, affiliation or legend). A row of names holds
  // nothing else; a row with an email or affiliation in it, or set in another style, holds details.
  const look = (s: Seg) => (EMAIL.test(s.text) ? 'email' : s.legend ? 'legend' : AFFIL.test(s.text) ? 'affil' : 'text');
  const nameSeg = segs.find((s) => look(s) === 'text' && letters(s.text) >= 3);
  const sameStyle = (a: Seg, b: Seg) => Math.abs(a.size - b.size) <= Math.min(a.size, b.size) * 0.06 && a.b === b.b;
  // (A scrap of much smaller type in a row of names, the lettering of a badge in the margin, is dropped.)
  for (const r of segRows) {
    if (!nameSeg || !r.some((s) => look(s) === 'text' && sameStyle(s, nameSeg))) continue;
    for (let k = r.length - 1; k >= 0; k--) if (r[k].size < nameSeg.size * 0.8 && letters(r[k].text) < 12) { segs.splice(segs.indexOf(r[k]), 1); r.splice(k, 1); }
  }
  const namesRow = segRows.map((r) => !!nameSeg && r.every((s) => look(s) === 'text' && sameStyle(s, nameSeg)));
  for (const s of segs) s.name = namesRow[s.row];

  // Columns: link each segment to the aligned one above it, when the rows agree (every pair that overlaps across
  // them is aligned, one to one).
  const ys = segRows.map((r) => r[0].y);
  const pitch = median(ys.slice(1).map((y, i) => y - ys[i]).filter((d) => d > 0)) || body * 1.2;
  const overlaps = (a: Seg, b: Seg) => a.x < b.x2 - 1 && a.x2 > b.x + 1;
  const aligned = (a: Seg, b: Seg) => {
    const tol = Math.max(2.5, Math.min(a.size, b.size) * 0.25);
    return Math.abs((a.x + a.x2) / 2 - (b.x + b.x2) / 2) <= tol || Math.abs(a.x - b.x) <= tol || Math.abs(a.x2 - b.x2) <= tol;
  };
  const centred = (r: Seg[]) => r.length === 1 && Math.abs((r[0].x + r[0].x2) / 2 - W / 2) < W * 0.04;
  const rowsAgree = (ra: Seg[], rb: Seg[]) => {
    // One line centred under (or over) three or more columns is shared by all of them (a common affiliation).
    if ((centred(ra) && rb.length >= 3) || (centred(rb) && ra.length >= 3)) return false;
    for (const a of ra) {
      const hits = rb.filter((b) => overlaps(a, b));
      if (hits.length > 1 || hits.some((b) => !aligned(a, b))) return false;
    }
    return rb.every((b) => ra.filter((a) => overlaps(a, b)).length <= 1);
  };
  // A list of names runs on to the next line when the line ends with a comma or "and", or breaks inside a name
  // (after a comma, a single word: "…, Mofan Zhang, Kaihua" / "Jiang, Cheng Ren, …").
  const runsOn = (a: Seg) => /(,|\band|&)$/.test(a.text) || (a.commas && !/\s/.test(a.text.replace(/^.*,\s*/, '').trim()));
  for (let j = 1; j < segRows.length; j++) {
    for (const b of segRows[j]) {
      if (b.legend) continue;
      let a: Seg | undefined;
      for (let i = j - 1; i >= 0 && !a; i--) { const hits = segRows[i].filter((s) => overlaps(s, b)); if (hits.length === 1) a = hits[0]; else if (hits.length > 1) break; }
      // (A legend takes the details set under it, "∗MIT CSAIL" / "Cambridge, MA", but no names.)
      if (!a || a.down || (a.legend && b.name) || b.y - a.y > pitch * 1.6 || !aligned(a, b) || !rowsAgree(segRows[a.row], segRows[j])) continue;
      // (A name that ends a list running on stays a name, though an affiliation shares its row.)
      if (!b.name && a.name && runsOn(a) && look(b) === 'text' && !!nameSeg && sameStyle(b, nameSeg)) b.name = true;
      if (b.name) {
        // Names under names: the same list running on, or the next row of a grid of names. Names under details:
        // a new author, unless the line sits as close as the lines of one author (a city under an institution).
        if (a.name ? !(runsOn(a) && sameStyle(a, b)) : b.y - a.y > pitch * 1.15) continue;
        if (!a.name) b.name = false;
      }
      a.down = b;
      b.up = a;
    }
  }

  // Authors in reading order, row by row and left to right: an author with details becomes a byline of its own;
  // authors without are listed together, and the details shared by all of them follow.
  const blocks: Block[] = [];
  const lineText = (l: Line) => l.its.filter((i) => !(MARK.test(i.text) && i.size < l.size * 0.8))
    .reduce((t, i, k, all) => t + (k && i.x - (all[k - 1].x + all[k - 1].w) > i.size * 0.15 && !t.endsWith(' ') && !i.text.startsWith(' ') ? ' ' : '') + i.text, '');
  const titleText = clean([...title.map(lineText), ...subtitle.map((s) => s.text)].join(' ')).trim();
  if (titleText) blocks.push({ type: 'h', text: titleText, level: 1 });
  const join = (ss: Seg[]) => ss.reduce((t, s, k) => (!k ? s.text : `${t}${runsOn(ss[k - 1]) ? ' ' : ', '}${s.text}`), '').replace(/,$/, '');
  let names: Seg[] = [], other: string[] = [];
  const flush = () => {
    if (names.length) { const t = join(names); blocks.push({ type: 'byline', text: t, styles: [[0, t.length, 'b']] }); }
    if (other.length) blocks.push({ type: 'byline', text: other.join(' · ') });
    names = [];
    other = [];
  };
  for (const top of segs.filter((s) => !s.up).sort((p, q) => p.row - q.row || p.x - q.x)) {
    const cell: Seg[] = [];
    for (let s: Seg | undefined = top; s; s = s.down) cell.push(s);
    let n = 0;
    while (n < cell.length && cell[n].name) n++;
    if (n === cell.length) { if (other.length) flush(); names.push(...cell); continue; }
    if (!n) { if (names.length) flush(); other.push(cell.map((s) => s.text).join(', ')); continue; }
    // The last author of a list, with the details shared by all ("…, Peter Vosshall" / "and Werner Vogels" /
    // "Amazon.com"), closes the list.
    const tail = names.length > 0 && !other.length && (/^and\b/.test(cell[0].text) || runsOn(names[names.length - 1]));
    const lead = tail ? names : [];
    if (tail) names = [];
    flush();
    const name = join([...lead, ...cell.slice(0, n)]);
    // Detail lines that run on ("Amazon Web Services and" / "MIT") are one line.
    const details = cell.slice(n).map((s) => s.text).reduce((out: string[], t) => { const last = out[out.length - 1]; if (last && /(,|\band|&)$/.test(last)) out[out.length - 1] = `${last} ${t}`; else out.push(t); return out; }, []);
    blocks.push({ type: 'byline', text: [name, ...details].join('\n'), styles: [[0, name.length, 'b']] });
  }
  flush();
  // Many authors with the same affiliation ("DeepSeek-AI" / "Beijing, China" twenty times): one list of names, the
  // affiliation once, then the emails. An author who differs keeps their own in brackets.
  for (let k = 0; k < blocks.length; k++) {
    let end = k;
    while (end < blocks.length && blocks[end].type === 'byline' && blocks[end].text.includes('\n')) end++;
    if (end - k < 5) { k = end; continue; }
    const cards = blocks.slice(k, end).map((b) => { const [who, ...rest] = b.text.split('\n'); return { who, mail: rest.filter((t) => EMAIL.test(t)), aff: rest.filter((t) => !EMAIL.test(t)).join(', ') }; });
    const counts = new Map<string, number>();
    for (const c of cards) counts.set(c.aff, (counts.get(c.aff) ?? 0) + 1);
    const [shared, n] = [...counts.entries()].sort((p, q) => q[1] - p[1])[0];
    if (!shared || n < cards.length * 0.8) { k = end; continue; }
    const list = cards.map((c) => (c.aff === shared || !c.aff ? c.who : `${c.who} (${c.aff})`)).join(', ');
    const mails = cards.flatMap((c) => c.mail);
    // (The names in bold, the bracketed affiliations not.)
    const styles: Style[] = [];
    let from = 0;
    for (const m of list.matchAll(/ \([^)]*\)/g)) { styles.push([from, m.index, 'b']); from = m.index + m[0].length; }
    styles.push([from, list.length, 'b']);
    const merged: Block[] = [{ type: 'byline', text: list, styles }, { type: 'byline', text: shared }, ...(mails.length ? [{ type: 'byline' as const, text: mails.join(' · ') }] : [])];
    blocks.splice(k, end - k, ...merged);
    k += merged.length - 1;
  }
  return { blocks, used: new Set([...title, ...region]), notes: above };
}

// ── algorithm listings: pseudocode set in the text's own fonts ──
/** Words that open a line of pseudocode. */
const PSEUDO_LEAD = /^(for\s?(each|all)|for|while|if|else\s?if|elif|else|end(\s?(for|if|while|procedure|function|loop|foreach|upon|repeat|when|switch))?|endif|endfor|endwhile|return|procedure|function|func|def|let|repeat|until|input|output|require|ensure|parallel|upon|send|receive|wait|break|continue|loop|switch|case|assert|goto|yield|initiali[sz]e|lock|unlock|atomically|await|broadcast|trigger)\b/i;
/** Marks of code within a line: assignment arrows, comparisons, calls, braces, a closing `then`/`do`. */
const CODE_SYM = /←|⇐|≔|:=|==|!=|≠|\+\+|\+=|-=|->|=>|⊲|▷|(?<!:)\/\/|\w\(|\w\[|[{};]\s*$|^\s*[{}]|\b(then|do)$|^end\b/g;
/** A comment opening a line of pseudocode. */
const PSEUDO_COMMENT = /^(\/\/|▷|⊲|#\s|\/\*|Comment:|\{\s?\*)/i;
/** A caption that announces a listing. */
const LISTING_CAPTION = /^(Algorithm|Listing|Procedure|Pseudo-?code)\b\s*([\dA-Z]|\S*\s*[:.])/i;

interface ListingRow { its: Item[]; lines: Line[]; y: number; x2: number; size: number; num: number | null; numStyle: string; label: string; codeX: number; text: string; styles: Style[]; mono: boolean; kw: boolean; sym: number; com: boolean; boldKw: boolean; prose: boolean; sentence: boolean; full: boolean; proseLike: boolean }
interface Listing { lines: Set<Line>; block: Block; box: Region; caption: Line | null; emitted: boolean }

/**
 * Algorithm listings set in the text's own fonts (pseudocode with numbered lines, keywords in bold, comments after
 * ▷): runs of three or more lines in one column that read as code, not prose. They become code blocks that keep
 * their line breaks, with indentation from where each line starts, instead of running together as a paragraph.
 *
 * - A line is cut into its number (a separate small figure in the margin, or "12:" at its start) and its statement.
 *   Signals: a number one more than the last, a keyword at the start (for, while, if, return, procedure, upon…, in
 *   bold or lower case), code marks (←, :=, calls, braces, "then" or "do" at the end) and comments.
 * - A run of rows is a listing when most of its rows are numbered in sequence and some read as code, or, without
 *   numbers, when most rows carry code signals, two or more open with a keyword, and the rows are ragged; a caption
 *   above ("Algorithm 2: …") or keywords in bold count in its favour. A row of prose (a sentence of lower-case
 *   words that ends with a full stop, or fills the column) breaks a run: numbered lists, references and theorem
 *   statements are prose.
 * - Listings full of maths that text cannot carry (glyphs with no characters, fractions stacked over several lines)
 *   are left alone: a boxed one stays a picture.
 * - A run set mostly in a typewriter face without line numbers is left to the code path (its language is guessed
 *   when it is shown).
 */
function findListings(kept: Line[], spanOf: (x: number, x2: number) => [number, number], body: number): Listing[] {
  // Rows: lines on one baseline in one column.
  const cols = new Map<string, Line[]>();
  for (const l of kept) { const k = spanOf(l.x, l.x2).join(','); if (!cols.has(k)) cols.set(k, []); cols.get(k)!.push(l); }
  // (A narrow piece that starts past a column's right edge, a line number in the gutter, belongs to the next column.)
  for (const [key, col] of cols) {
    const x1 = +key.split(',')[1];
    for (let k = col.length - 1; k >= 0; k--) {
      const l = col[k], to = [...cols.keys()].find((o) => o !== key && +o.split(',')[0] <= l.x + 1 && +o.split(',')[0] >= x1 - 1);
      if (l.x >= x1 - 2 && to) { cols.get(to)!.push(l); col.splice(k, 1); }
    }
  }
  // Two listings set side by side in one column (a figure of two halves): split where a second column of line
  // numbers starts, three or more of them at one left edge.
  for (const [key, col] of [...cols]) {
    const [cx0, cx1] = key.split(',').map(Number);
    // (Numbers that count up line by line, not the digits of subscripts or a table's cells.)
    const starts = col.filter((l) => /^\d{1,3}[:.]?(\s|$)/.test(l.text.trim()) && l.x > cx0 + (cx1 - cx0) * 0.25 && l.size >= body * 0.6);
    const at = starts.map((l) => l.x).sort((p, q) => p - q).find((x) => {
      const ns = starts.filter((o) => Math.abs(o.x - x) < 4).sort((p, q) => p.y - q.y).map((o) => parseInt(o.text.trim(), 10));
      return ns.length >= 3 && ns.slice(1).filter((v, k) => v === ns[k] + 1).length >= ns.length * 0.6;
    });
    if (at === undefined) continue;
    cols.set(key, col.filter((l) => l.x < at - 3));
    cols.set(`${at - 3},${cx1}`, col.filter((l) => l.x >= at - 3));
  }
  const out: Listing[] = [];
  for (const [key, col] of cols) {
    if (!col.length) continue;
    const cx1 = +key.split(',')[1];
    col.sort((a, b) => a.y - b.y || a.x - b.x);
    const groups: Line[][] = [];
    for (const l of col) {
      const g = groups[groups.length - 1];
      if (g && Math.abs(g[0].y - l.y) < Math.max(2, Math.min(g[0].size, l.size) * 0.45)) g.push(l); else groups.push([l]);
    }
    // A script set off its line (a star or a prime over a variable) joins the nearest line beside it.
    for (let k = groups.length - 1; k >= 0; k--) {
      const g = groups[k], t = g.map((l) => l.text.trim()).join('');
      if (t.length > 3 || /^\d{1,3}[:.]?$/.test(t)) continue;
      const size = Math.max(...g.map((l) => l.size));
      const near = [groups[k - 1], groups[k + 1]].filter((o) => o && Math.max(...o.map((l) => l.size)) > size * 1.1 && Math.abs(o[0].y - g[0].y) < o[0].size * 0.8
        && o.some((l) => l.x - o[0].size < g[0].x2 && l.x2 + o[0].size > g[0].x)).sort((p, q) => Math.abs(p[0].y - g[0].y) - Math.abs(q[0].y - g[0].y))[0];
      if (near) { near.push(...g); groups.splice(k, 1); }
    }
    const colRight = Math.max(...col.map((l) => l.x2));
    const rows: ListingRow[] = groups.map((lines) => {
      const its = lines.flatMap((l) => l.its).sort((p, q) => p.x - q.x);
      let label = '', num: number | null = null, numStyle = '', start = 0, codeX = its[0].x;
      const t0 = its[0].text.trim();
      const bare = /^(\d{1,3})([:.]?)$/.exec(t0);
      // (A number and its statement in one piece: "12: return x", or "12 return x" when the number is set apart.)
      const inline = /^(\d{1,3})([:.])\s+\S/.exec(t0) ?? /^(\d{1,3})()\s+(?=[^\s\d.,;:%)\]])/.exec(t0);
      if (bare && its.length > 1 && its[1].x - (its[0].x + its[0].w) > -0.5 && its[0].size <= its[1].size * 1.35) {
        label = t0; num = +bare[1]; numStyle = bare[2] || 'bare'; start = 1; codeX = its[1].x;
      } else if (bare && its.length === 1) {
        // (A number alone: an empty line of a numbered listing.)
        label = t0; num = +bare[1]; numStyle = bare[2] || 'bare'; start = 1; codeX = Infinity;
      } else if (inline) {
        label = `${inline[1]}${inline[2]}`; num = +inline[1]; numStyle = inline[2] || 'run';
        const cw = its[0].w / Math.max(1, its[0].text.length);
        codeX = its[0].x + (its[0].text.length - its[0].text.trimStart().length + label.length + 1) * cw;
      }
      let text = '', x2 = -Infinity;
      const styles: Style[] = [];
      let monoChars = 0, allChars = 0;
      its.slice(start).forEach((it, k) => {
        // (clean also closes up letters set apart: "d e f g e t" from a listing drawn letter by letter.)
        let piece = clean(it.text);
        if (k === 0 && start === 0 && label) piece = piece.trimStart().slice(label.length).trimStart();
        if (!text) piece = piece.trimStart();
        if (!piece) return;
        const gap = it.x - x2;
        if (text && !text.endsWith(' ') && !piece.startsWith(' ')) text += gap > it.size * 1.2 ? '  ' : gap > it.size * 0.15 ? ' ' : '';
        else if (text && gap > it.size * 1.2 && !text.endsWith('  ')) text += ' ';
        const s0 = text.length + (piece.length - piece.trimStart().length);
        text += piece;
        x2 = Math.max(x2, it.x + it.w);
        const n = piece.trim().length;
        allChars += n;
        if (MONO.test(it.font)) monoChars += n;
        if ((it.b || it.i) && n) {
          const flag = it.b && it.i ? 'bi' : it.b ? 'b' : 'i';
          const s1 = text.trimEnd().length, prev = styles[styles.length - 1];
          if (prev && prev[2] === flag && prev[1] >= s0 - 1) prev[1] = s1; else styles.push([s0, s1, flag]);
        }
      });
      text = text.trimEnd();
      // (Letters drawn one by one across pieces, "d e f" then "i n s e r t", close up over the whole line; its
      // bold and italic are dropped then, their places having moved.)
      const closed = clean(text).trim();
      if (closed.replace(/\s/g, '') === text.replace(/\s/g, '') && closed.length < text.replace(/ {2,}/g, ' ').length) { text = closed; styles.length = 0; }
      const size = Math.max(...its.slice(start).map((i) => i.size), its[0].size);
      const lead = its[start];
      const words = text.split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w));
      const lowerWords = words.filter((w) => /^\p{Ll}/u.test(w)).length;
      const kwWord = PSEUDO_LEAD.exec(text)?.[0] ?? '';
      const boldKw = !!kwWord && !!lead?.b && (lead.text.trim().length <= 24 || /^\S+$/.test(lead.text.trim()));
      const kw = !!kwWord && (/^\p{Ll}/u.test(kwWord) || boldKw || /:$/.test(text.slice(0, kwWord.length + 1)) || (text.length < 60 && !/[.]$/.test(text)));
      const sym = (text.match(CODE_SYM) ?? []).length;
      const com = PSEUDO_COMMENT.test(text);
      const rowX2 = Math.max(...lines.map((l) => l.x2));
      const full = rowX2 >= Math.min(cx1, colRight) - body * 1.2 && text.length > 40;
      // A sentence: mostly lower-case words, no code marks. Prose: a sentence that ends (or a long one that ends in a
      // colon), or fills the column; one code mark is allowed in a long line ("the hash table HT(T) of").
      const wordy = words.length >= 5 && lowerWords >= words.length * 0.6 && !com && !boldKw;
      const sentence = wordy && sym === 0;
      // (Text beside the row across a wide gap, the next column's prose, makes the row prose too.)
      const segs: string[] = [];
      its.slice(start).forEach((it, k, all) => { if (!k || it.x - (all[k - 1].x + all[k - 1].w) > Math.max(it.size, 6) * 2.5) segs.push(it.text); else segs[segs.length - 1] += ` ${it.text}`; });
      const besideProse = segs.length > 1 && segs.some((t) => {
        const ws = t.split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w));
        return ws.length >= 6 && ws.filter((w) => /^\p{Ll}/u.test(w)).length >= ws.length * 0.6 && !(t.match(CODE_SYM) ?? []).length;
      });
      const proseLike = wordy && (sym === 0 || (sym === 1 && words.length >= 8)) && words.length >= 6;
      // (A word broken at the line's end, "argu-", is prose wrapping.)
      const prose = besideProse || (proseLike && (/[.!?]["”)]?$/.test(text) || (/:$/.test(text) && words.length >= 8)))
        || (words.length >= 4 && lowerWords >= words.length * 0.6 && /\p{Ll}{2}-$/u.test(text));
      return { its, lines, y: lines[0].y, x2: rowX2, size, num, numStyle, label, codeX, text, styles, mono: monoChars > allChars * 0.6, kw, sym, com, boldKw, prose, sentence, full, proseLike };
    });
    // (A line of words that fills the column is prose when a line next to it does too: a justified paragraph. One
    // alone may be a long statement in a listing as wide as the column.)
    rows.forEach((r, k) => {
      const wrapped = (o?: ListingRow) => !!o && o.full && Math.abs(o.y - r.y) < Math.max(o.size, r.size) * 2;
      if (r.proseLike && r.full && (wrapped(rows[k - 1]) || wrapped(rows[k + 1]))) r.prose = true;
      // (A comment that wraps runs on under itself: the next unnumbered line, close below, is still the comment.)
      const above = rows[k - 1];
      if (above?.com && r.num === null && !r.kw && r.y - above.y < Math.max(r.size, above.size) * 1.8 && !/[.!?]["”)]?$/.test(above.text)) { r.com = true; r.prose = false; }
    });
    // Runs of rows close enough to be one listing; a row of prose, a heading or a caption breaks them.
    const breaks = (r: ListingRow) => (r.prose && r.num === null) || r.size > body * 1.12 || LISTING_CAPTION.test(r.label ? `${r.label} ${r.text}` : r.text) || CAPTION_LOOSE.test(r.text);
    const runs: ListingRow[][] = [];
    let cur: ListingRow[] = [];
    rows.forEach((r, k) => {
      const prev = rows[k - 1];
      const gap = prev ? r.y - prev.y : 0;
      // (The next line number after a wider space, where a block's closing line is left out, still continues.)
      const counts = r.num !== null && cur.some((o) => o.num !== null) && r.num === [...cur].reverse().find((o) => o.num !== null)!.num! + 1;
      if (breaks(r) || !prev || gap <= 0 || gap > Math.max(prev.size, r.size) * (counts ? 4 : 2.5)) { if (cur.length) runs.push(cur); cur = breaks(r) ? [] : [r]; } else cur.push(r);
    });
    if (cur.length) runs.push(cur);
    const taken = new Set<ListingRow>();
    for (let run of runs) {
      const signal = (r: ListingRow) => r.num !== null || r.kw || r.sym > 0 || r.com;
      // (Rows with no sign of code at either end are not part of it: the line of text that follows a listing.)
      // (Nor, without line numbers, a sentence: "case will nearly always be true, as we expect…".)
      const edge = (r: ListingRow) => signal(r) && (r.num !== null || !r.sentence);
      while (run.length && !edge(run[0])) run = run.slice(1);
      while (run.length && !edge(run[run.length - 1])) run = run.slice(0, -1);
      const n = run.length;
      if (n < 3) continue;
      // Without numbers, a listing in a typewriter face is code, which the code path reads.
      const numbered = run.filter((r) => r.num !== null);
      if (!numbered.length && run.filter((r) => r.mono).length > n * 0.6) continue;
      let chain = 0, best = 0, last = -2;
      for (const r of numbered) { chain = r.num === last + 1 ? chain + 1 : 1; last = r.num!; best = Math.max(best, chain); }
      const codey = run.filter((r) => r.kw || r.sym > 0 || r.com).length;
      const prose = run.filter((r) => r.prose).length;
      const styleOf = (s: string) => numbered.filter((r) => r.numStyle === s).length;
      const colonish = styleOf(':') + styleOf('bare') >= numbered.length * 0.6;
      const first = run[0], lastRow = run[n - 1];
      const caption = kept.find((l) => l.y < first.y && first.y - l.y < Math.max(first.size, l.size) * 3.5 && l.x < lastRow.x2 && l.x2 > first.its[0].x - body * 2 && LISTING_CAPTION.test(l.text.trim())) ?? null;
      const xs = [...new Set(run.filter((r) => Number.isFinite(r.codeX)).map((r) => Math.round(r.codeX / (first.size * 0.4))))];
      const ragged = run.filter((r) => r.x2 >= Math.min(cx1, colRight) - body * 1.2).length <= n * 0.35;
      // (Items numbered "1." that open like sentences, "Never point to…", are a numbered list.)
      const sentenceLike = numbered.filter((r) => /^\p{Lu}\p{Ll}*\s+\p{Ll}/u.test(r.text) && !r.kw).length;
      const byNumbers = best >= 3 && numbered.length >= n * 0.5 && prose <= n * 0.15 && codey >= n * (colonish ? 0.2 : 0.4) && (colonish || sentenceLike <= numbered.length * 0.3);
      // (Under an "Algorithm" caption, statements in words are pseudocode too, given some structure.)
      const braces = run.filter((r) => /^[{}]|[{}]$/.test(r.text)).length;
      const byCaption = !!caption && numbered.length < 3 && prose <= n * 0.1 && run.filter((r) => r.sentence).length <= n * (xs.length >= 3 || braces >= 2 ? 0.75 : 0.5) && run.filter(signal).length >= Math.max(2, n * 0.3) && ragged
        && (xs.length >= 2 || run.filter((r) => r.sym > 0).length >= 2);
      const byKeywords = numbered.length < 3 && prose <= (n >= 8 ? 1 : 0) && run.filter((r) => r.sentence).length <= n * 0.2 && run.filter((r) => r.kw).length >= 2 && run.filter(signal).length >= n * 0.6 && ragged
        && (run.some((r) => r.boldKw) || !!caption || run.filter((r) => r.sym > 0).length >= n * 0.3 || xs.length >= 3);
      if (!byNumbers && !byKeywords && !byCaption) continue;
      // Numbering that picks up just under numbered lines left out (its start is maths, shown as a picture): only
      // part of a listing, which stays with the rest.
      let left = false;
      for (let k = rows.indexOf(first) - 1, below = first; k >= 0 && below.y - rows[k].y < Math.max(below.size, rows[k].size) * 3 && !left; below = rows[k], k--) {
        left = rows[k].num !== null && numbered.length > 0 && rows[k].num! < numbered[0].num! && !taken.has(rows[k]);
      }
      if (left) continue;
      // Maths that text cannot carry: glyphs with no characters, or fractions and stacked scripts (rows of a few
      // characters set smaller than the statements around them).
      const control = (t: string) => [...t].some((ch) => ch.charCodeAt(0) < 32);
      const unreadable = run.filter((r) => /\uFFFD|\(cid:\d+\)/.test(r.text) || control(r.text) || (r.text.match(/[\p{L}\p{N}]/gu) ?? []).length < r.text.replace(/\s/g, '').length * 0.4).length;
      const mid = median(run.map((r) => r.size));
      const stacked = run.filter((r) => r.num === null && !r.kw && !r.com && (r.text.replace(/\s/g, '').length <= 4 || r.size < mid * 0.8)).length;
      if (unreadable > n * 0.25 || stacked > n * 0.2) continue;
      // Indentation: the statements' left edges, in steps of the smallest difference most of them sit on.
      // (Unnumbered lines before numbered ones, "Input:" and "Output:", set out at the left: not indented.)
      const lefts = run.filter((r) => !numbered.length || r.num !== null).map((r) => r.codeX).filter(Number.isFinite);
      const base = Math.min(...lefts);
      const edges = [...new Set(lefts.map((x) => Math.round((x - base) * 2) / 2))].sort((a, b) => a - b);
      // (The step is the smallest that most lines sit on; a wrapped line aligned under an argument is off it.)
      const diffs = [...new Set(edges.slice(1).map((x, k) => x - edges[k]).filter((d) => d >= first.size * 0.45))].sort((p, q) => p - q);
      const fit = (d: number) => lefts.filter((x) => { const f = (x - base) / d; return Math.abs(f - Math.round(f)) < 0.3; }).length / lefts.length;
      const step = diffs.find((d) => fit(d) >= 0.8) ?? diffs.sort((p, q) => fit(q) - fit(p))[0] ?? first.size;
      const gw = Math.max(0, ...run.map((r) => r.label.length));
      const gutter = numbered.length ? gw + 1 : 0;
      let text = '';
      const styles: Style[] = [];
      run.forEach((r, k) => {
        const level = Number.isFinite(r.codeX) ? Math.min(10, Math.max(0, Math.round((r.codeX - base) / step))) : 0;
        const prefix = (gutter ? `${r.label.padStart(gw)} ` : '') + '  '.repeat(level);
        const at = text.length + (k ? 1 : 0) + prefix.length;
        text += `${k ? '\n' : ''}${prefix}${r.text}`;
        for (const [a, b, f] of r.styles) styles.push([a + at, b + at, f]);
      });
      for (const r of run) taken.add(r);
      const lines = new Set(run.flatMap((r) => r.lines));
      const all = [...lines];
      // Real code set in the text's fonts (C++ or Rust with braces and semicolons, Python's def) has its language
      // guessed like code in a typewriter face; pseudocode marks (←, ▷, "then", "end for") keep it pseudocode.
      const real = run.filter((r) => /[;{}]\s*$/.test(r.text) || /^(def|fn|pub|let mut|import|from|class|struct|#include|int|void|bool|auto|template|func|package)\b/.test(r.text)).length;
      const marks = run.filter((r) => /←|⇐|▷|⊲|∈|\b(then|do)$|^end\b|^(for each|foreach|upon)\b/.test(r.text)).length;
      const block: Block = { type: 'code', text, lang: run.filter((r) => r.mono).length > n * 0.6 || (real >= n * 0.3 && marks <= n * 0.1) ? undefined : 'pseudo' };
      if (styles.length) block.styles = styles;
      if (gutter) block.gutter = gutter;
      out.push({ lines, block, caption, emitted: false,
        box: [Math.min(...all.map((l) => l.x)), Math.min(...all.map((l) => l.y - l.size)), Math.max(...all.map((l) => l.x2)), Math.max(...all.map((l) => l.y))] });
    }
  }
  return out;
}

/** What the reader knows about the whole document: its body text size (see documentBodySize). */
export interface ReflowHint { body?: number }

/**
 * The body text size of a document: the size most of its text is set in, over a sample of its pages. A page whose
 * own text is mostly references or footnotes would guess smaller, so reflowPage prefers this when it is given.
 */
export async function documentBodySize(doc: { numPages: number; getPage(n: number): Promise<PageLike> }): Promise<number | undefined> {
  const N = doc.numPages;
  const pick = [...new Set([1, 2, 3, 4, Math.round(N * 0.3), Math.round(N * 0.5), Math.round(N * 0.7)].filter((n) => n >= 1 && n <= N))];
  const weight = new Map<number, number>();
  for (const n of pick) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    for (const raw of content.items as TextItemLike[]) {
      if (typeof raw.str !== 'string' || !raw.str.trim()) continue;
      const [a, b, , d] = raw.transform;
      if (Math.abs(b) > Math.abs(a) * 0.5) continue;
      const k = Math.round((Math.hypot(b, d) || raw.height || 10) * 2) / 2;
      weight.set(k, (weight.get(k) ?? 0) + raw.str.length);
    }
  }
  return [...weight.entries()].sort((p, q) => q[1] - p[1])[0]?.[0];
}

export async function reflowPage(page: PageLike, ops?: OpsLike, hint?: ReflowHint): Promise<Block[]> {
  const { width: W, height: H } = page.getViewport({ scale: 1 });
  // Reading the operator list first also loads the page's fonts, so their real names are available below.
  const none: Drawing = { boxes: [], images: new Set<Region>(), hidden: [] };
  const drawing: Drawing = ops ? await drawnBoxes(page, ops, H).catch(() => none) : none;
  const drawn = drawing.boxes;
  const content = await page.getTextContent();
  const fontName = (id: string) => {
    try { const f = page.commonObjs?.get(id) as { name?: string } | undefined; if (f?.name) return f.name; } catch { /* not loaded */ }
    return `${id} ${content.styles[id]?.fontFamily ?? ''}`;
  };
  const [vx0, vy0] = [page.view[0] ?? 0, page.view[1] ?? 0];
  const items: Item[] = [];
  // Rotated text is not read (margins, watermarks), but a chart's rotated axis title belongs in its crop.
  const rotated: Region[] = [];
  for (const raw of content.items as TextItemLike[]) {
    if (typeof raw.str !== 'string' || !raw.str.trim()) continue;
    const [a, b, c, d, e, f] = raw.transform;
    if (Math.abs(b) > Math.abs(a) * 0.5) {
      const n = Math.hypot(a, b) || 1, s = Math.hypot(c, d) || raw.height || 10;
      const pts: [number, number][] = [[e, f], [e + (a / n) * raw.width, f + (b / n) * raw.width]];
      pts.push(...pts.map(([x, y]): [number, number] => [x + (c / s) * s * 0.8, y + (d / s) * s * 0.8]));
      const xs = pts.map((p) => p[0] - vx0), ys = pts.map((p) => H - (p[1] - vy0));
      rotated.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
      continue;
    }
    const size = Math.hypot(b, d) || raw.height || 10;
    // (Numbers a clipping path hides, a chart's data sheet cut off by its bounds, are not on the page to read. Only
    // numbers: placing a run of text from the operators is not exact enough to risk dropping words.)
    const x = e - vx0, y = H - (f - vy0);
    const numeric = raw.str.trim().length <= 16 && (raw.str.match(/\p{L}/gu) ?? []).length <= raw.str.trim().length * 0.3;
    if (numeric && drawing.hidden.length && drawing.hidden.some(([hx, hy]) => Math.abs(hx - x) < 1.5 && Math.abs(hy - y) < 1.5)) continue;
    const name = fontName(raw.fontName);
    const family = name.replace(/^[A-Z]{6}\+/, '').replace(/^(LinLibertine|LinBiolinum)\w*$/, '$1').replace(/[-,]?(Bold|Italic|Oblique|Medi|Regu|Roman|Ital|Semibold|Light|Book).*$/i, '');
    items.push({ x: e - vx0, y: H - (f - vy0), w: raw.width, size, text: raw.str, b: BOLD.test(name), i: ITALIC.test(name), font: family });
  }
  if (!items.length) return [];
  // The same text drawn twice on the same spot (a fake bold, an overprint) is read once.
  {
    const seen = new Set<string>();
    for (let k = items.length - 1; k >= 0; k--) {
      const it = items[k], key = `${it.text}@${Math.round(it.x * 2)},${Math.round(it.y * 2)}`;
      if (seen.has(key)) items.splice(k, 1); else seen.add(key);
    }
  }

  // Body text: the most common size, and the most common font family at that size. A page whose reference list,
  // footnotes or tables outweigh its prose would otherwise take their smaller size for the body and read its prose
  // as headings: the document's body size (documentBodySize) wins when the page has a fair amount of text at it.
  const weight = new Map<number, number>();
  for (const it of items) { const k = Math.round(it.size * 2) / 2; weight.set(k, (weight.get(k) ?? 0) + it.text.length); }
  const bySize = [...weight.entries()].sort((p, q) => q[1] - p[1]);
  let body = bySize[0][0];
  const atHint = hint?.body ? bySize.filter(([s]) => Math.abs(s - hint.body!) < 0.6) : [];
  const hinted = atHint.reduce((n, [, c]) => n + c, 0);
  // (Only a hint in the same range as the page's own text: a document whose text matrices are scaled oddly can give
  // a "body size" nothing on the page shares.)
  if (atHint.length && hinted >= 60 && hint!.body! >= body * 0.8 && hint!.body! <= body * 1.6) body = atHint[0][0];
  const fam = new Map<string, number>();
  for (const it of items) if (Math.abs(it.size - body) < 0.6) fam.set(it.font, (fam.get(it.font) ?? 0) + it.text.length);
  const bodyFont = [...fam.entries()].sort((p, q) => q[1] - p[1])[0]?.[0] ?? '';
  // A line set in a typewriter face (when the body is not) is code: it keeps its line breaks.
  const mono = (l: Line) => MONO.test(l.font) && !MONO.test(bodyFont);

  // Lines: items sharing a baseline, left to right; a gap across the middle gutter starts the other column.
  // Rows are gathered first and then read left to right, so items whose baselines differ by a hair still join in
  // order. Small items (subscripts, superscripts, footnote marks) sit off the baseline: they join the line they
  // belong to instead of becoming lines of their own, which would scatter "i", "2" and "[3]" through the text.
  const mid = W / 2;
  const gutters = findGutters(items, body, W);
  const crossesGutter = (x2: number, it: Item) => (gutters.length
    ? gutters.some(([g0]) => x2 <= g0 + 2 && it.x > g0) && it.x - x2 > it.size * 0.3
    : x2 < mid + W * 0.01 && it.x > mid - W * 0.04 && it.x - x2 > it.size * 0.6);
  const toLines = (its: Item[]): Item[][] => {
    const sorted = [...its].sort((p, q) => p.y - q.y || p.x - q.x);
    const rows: Item[][] = [];
    for (const it of sorted) {
      const row = rows[rows.length - 1];
      if (row && Math.abs(row[0].y - it.y) < Math.max(2, Math.min(row[0].size, it.size) * 0.35)) row.push(it); else rows.push([it]);
    }
    const out: Item[][] = [];
    for (const row of rows) {
      row.sort((p, q) => p.x - q.x);
      let cur: Item[] = [row[0]], x2 = row[0].x + row[0].w, size = row[0].size;
      for (const it of row.slice(1)) {
        const gap = it.x - x2;
        // Type of very different sizes side by side with a space between is two things (a pull quote by a column).
        const apart = Math.max(it.size, size) > Math.min(it.size, size) * 1.4 && gap > Math.min(it.size, size) * 0.5;
        // A section number set apart from its title ("1." … "Introduction", both bold) belongs with it (a bare
        // number is more likely a page number beside a running head).
        const number = cur.length === 1 && cur[0].b && it.b && /^(\d{1,2}\.(\d+\.?)*|[IVX]+\.)$/.test(cur[0].text.trim()) && gap < it.size * 3.5;
        // A caption that starts after a space (captions of figures set side by side), or in another size (hidden
        // chart labels on its baseline), starts a line of its own.
        const caption = CAPTION_LOOSE.test(it.text.trimStart()) && (gap > Math.min(it.size, size) * 0.6 || Math.max(it.size, size) > Math.min(it.size, size) * 1.2);
        if (!crossesGutter(x2, it) && !apart && !caption && (number || gap < Math.max(it.size, size) * 1.6) && gap > -it.size) { cur.push(it); x2 = Math.max(x2, it.x + it.w); size = Math.max(size, it.size); } else { out.push(cur); cur = [it]; x2 = it.x + it.w; size = it.size; }
      }
      out.push(cur);
    }
    return out;
  };
  const compose = (its: Item[], y?: number): Line => {
    const sorted = [...its].sort((p, q) => p.x - q.x);
    const first = sorted[0];
    const line: Line = { x: first.x, x2: first.x + first.w, y: y ?? first.y, size: first.size, runs: [{ text: first.text, b: first.b, i: first.i }], text: first.text, font: first.font, fonts: new Map([[first.font, first.text.length]]), its: sorted };
    for (const it of sorted.slice(1)) {
      const gap = it.x - line.x2;
      const space = gap > it.size * 0.15 && !line.text.endsWith(' ') && !it.text.startsWith(' ') ? ' ' : '';
      const run = line.runs[line.runs.length - 1];
      if (run.b === it.b && run.i === it.i) run.text += space + it.text; else { run.text += space; line.runs.push({ text: it.text, b: it.b, i: it.i }); }
      line.text += space + it.text;
      line.x2 = Math.max(line.x2, it.x + it.w);
      // The line's font is the one most of its text is set in (a number or a symbol may use another).
      line.fonts.set(it.font, (line.fonts.get(it.font) ?? 0) + it.text.length);
      line.font = [...line.fonts.entries()].sort((p, q) => q[1] - p[1])[0][0];
    }
    // A small run on the line (a superscript, a citation mark) or a single large letter (a drop cap) does not set
    // the line's size: the longer runs do.
    const sized = sorted.filter((it) => it.text.trim().length > 2);
    line.size = Math.max(...(sized.length ? sized : sorted).map((it) => it.size));
    return line;
  };
  // Small type on a main baseline (small capitals, a smaller symbol font) is part of that line as it stands.
  const small = items.filter((it) => it.size < body * 0.84);
  const mainItems = items.filter((it) => it.size >= body * 0.84);
  const onBaseline = new Set(small.filter((it) => mainItems.some((m) => Math.abs(m.y - it.y) < 1 && it.x < m.x + m.w + m.size * 3 && it.x + it.w > m.x - m.size * 3)));
  const minor = (it: Item) => it.size < body * 0.84 && !onBaseline.has(it);
  const mainGroups = toLines(items.filter((it) => !minor(it)));
  const groupBox = mainGroups.map((g) => ({ y: g[0].y, size: Math.max(...g.map((x) => x.size)), x0: Math.min(...g.map((x) => x.x)), x2: Math.max(...g.map((x) => x.x + x.w)) }));
  const hostOf = (grp: Item[]) => {
    const it = { x: Math.min(...grp.map((x) => x.x)), y: grp[0].y, size: Math.max(...grp.map((x) => x.size)) };
    let best = -1, bestD = Infinity;
    groupBox.forEach((g, k) => {
      if (it.size >= g.size * 0.9 || Math.abs(it.y - g.y) > g.size * 0.7) return;
      if (it.x < g.x0 - g.size || it.x > g.x2 + g.size * 1.2 || (it.x > g.x2 && crossesGutter(g.x2, grp[0]))) return;
      const d = Math.abs(it.y - g.y);
      if (d < bestD) { best = k; bestD = d; }
    });
    return best;
  };
  const guests = new Map<number, Item[]>();
  const strays: Item[] = [];
  for (const grp of toLines(items.filter(minor))) {
    // Only marks and scripts ride along: a short piece of text. A longer run of small type is a line of its own (a
    // footnote, a caption, or a whole page of small OCR text).
    const k = grp.reduce((n, x) => n + x.text.trim().length, 0) <= 12 ? hostOf(grp) : -1;
    if (k >= 0) guests.set(k, [...(guests.get(k) ?? []), ...grp]); else strays.push(...grp);
  }
  const lines: Line[] = [
    ...mainGroups.map((g, k) => compose([...g, ...(guests.get(k) ?? [])], g[0].y)),
    ...toLines(strays).map((g) => compose(g)),
  ].sort((p, q) => p.y - q.y || p.x - q.x);

  // Running headers, footers and page numbers. The first or last row or two of the page: short, not large, and set
  // apart from the text by more than the line spacing. A wide gap is enough near the edge; a narrower one needs a
  // sign of furniture (small type, a venue, a page number, centred) and must not look like a heading or a footnote.
  const furnitureWords = /\b(vol\.?|volume|no\.|proceedings|proc\.|conference|symposium|journal|transactions|copyright|isbn|issn|doi|usenix|acm|ieee|siam|arxiv|preprint|page|pp\.|association|workshop|appear|draft|submitted|january|february|march|april|may|june|july|august|september|october|november|december)\b|©/i;
  const furniture = new Set<Line>();
  const peel = (fromTop: boolean) => {
    const order = [...lines].sort((p, q) => (fromTop ? p.y - q.y : q.y - p.y));
    for (let k = 0; k < 2; k++) {
      const rest = order.filter((l) => !furniture.has(l));
      if (rest.length < 6) return;
      const edge = rest[0];
      const row = rest.filter((l) => Math.abs(l.y - edge.y) < Math.max(2, edge.size * 0.5));
      const next = rest.find((l) => !row.includes(l));
      if (!next) return;
      const gap = Math.abs(next.y - edge.y);
      const text = row.map((l) => l.text).join(' ').replace(/\s+/g, ' ').trim();
      // A rule drawn with dots or dashes is decoration, whatever its spacing.
      if (!/[\p{L}\p{N}]/u.test(text) && (fromTop ? edge.y < H * 0.13 : edge.y > H * 0.85)) { row.forEach((l) => furniture.add(l)); continue; }
      const inBand = fromTop ? edge.y < H * 0.13 : edge.y > H * 0.85;
      const near = fromTop ? edge.y < H * 0.1 : edge.y > H * 0.9;
      // A page number may be set large or bold; it says nothing about the row's size or weight.
      const pageNo = (l: Line) => /^\s*[-–]?\s*\d{1,4}\s*[-–]?\s*$/.test(l.text);
      const words = row.filter((l) => !pageNo(l));
      if (!inBand || text.length > 200 || row.some((l) => l.text.trim().length > 110) || words.some((l) => l.size >= body * 1.25) || CAPTION_LOOSE.test(text)) return;
      const lo = Math.min(...row.map((l) => l.x)), hi = Math.max(...row.map((l) => l.x2));
      const centred = Math.abs((lo + hi) / 2 - W / 2) < W * 0.06 && hi - lo < W * 0.6;
      const venue = furnitureWords.test(text);
      const sign = venue || centred || (text.length < 40 && /\d/.test(text)) || (row.some(pageNo) && words.length > 0);
      const small = words.every((l) => l.size < body * 0.97);
      // A heading at the top of a page is body size or larger; a smaller bold line there is a running head.
      const headingLike = fromTop && !small && words.some((l) => (l.runs.every((r) => r.b || !r.text.trim()) && l.text.trim().length > 3) || /^(\d+(\.\d+)*\.?|[IVX]+\.)\s+[A-Z]/.test(l.text.trim()) || /^[A-Z][A-Z\s:-]{3,}$/.test(l.text.trim()));
      const footnoteLike = !fromTop && /^[\d*†‡§¶]\s?[A-Z(]/.test(text) && !venue;
      if ((gap > body * 2.6 && (near || sign)) || (gap > body * 1.55 && (small || sign) && !headingLike && !footnoteLike)
        || (gap > body * 1.05 && small && venue && !footnoteLike)) row.forEach((l) => furniture.add(l));
      else return;
    }
  };
  peel(true);
  peel(false);
  const onPage = lines.filter((l) => {
    if (furniture.has(l)) return false;
    const band = l.y < H * 0.055 || l.y > H * 0.95;
    const margin = l.y < H * 0.09 || l.y > H * 0.88;
    // Running heads and footers in the outer bands; bare page numbers ("10", "Page 3", "- 4 -") anywhere in the margins.
    // (A number with text just beside it on its line is a listing's line number, not the page's.)
    const besideText = () => lines.some((o) => o !== l && Math.abs(o.y - l.y) < 2 && o.x > l.x2 && o.x - l.x2 < l.size * 4);
    return !(band && l.text.trim().length < 90) && !(margin && /^\s*(page\s*)?[-–]?\s*\d{1,4}\s*[-–]?\s*$/i.test(l.text) && !besideText());
  });
  if (!onPage.length) return [];
  // A paper's first page: its title and author block are read on their own (see frontMatter), and the rest of the
  // page is laid out without them.
  const pageNo = page.pageNumber ?? 1;
  const front = pageNo <= 2 ? frontMatter(onPage, body, W, H, drawn, pageNo) : null;
  const kept = front ? onPage.filter((l) => !front.used.has(l) && !front.notes.includes(l)) : onPage;
  if (!kept.length) return front ? [...front.blocks, ...(front.notes.length ? [{ type: 'note' as const, text: clean(front.notes.map((l) => l.text).join(' ')).trim() }] : [])] : [];

  // Two columns: enough lines sit wholly in each half, with a gutter around the middle.
  const left = kept.filter((l) => l.x2 <= mid + W * 0.02);
  const right = kept.filter((l) => l.x >= mid - W * 0.02);
  // Real columns have column-width lines on both sides and few lines crossing the middle; table cells sitting in
  // both halves of a single-column page do not count.
  const longLeft = left.filter((l) => l.x2 - l.x > W * 0.28).length, longRight = right.filter((l) => l.x2 - l.x > W * 0.28).length;
  const crossing = kept.filter((l) => l.x < mid - W * 0.05 && l.x2 > mid + W * 0.05 && l.text.length > 40).length;
  const twoCol = !gutters.length && longLeft >= 5 && longRight >= 5 && crossing < kept.length * 0.2 && (left.length + right.length) / kept.length > 0.6;
  const minX = Math.min(...kept.map((l) => l.x)), maxX = Math.max(...kept.map((l) => l.x2));
  // Three or more columns: each line belongs to the column it sits in, or spans several (a title, a wide figure).
  const colEdges = gutters.length ? [minX, ...gutters.map(([a, b]) => (a + b) / 2), maxX] : [];
  const colOf = (x: number, x2: number) => {
    for (let k = 0; k + 1 < colEdges.length; k++) if (x >= colEdges[k] - 4 && x2 <= colEdges[k + 1] + 4) return k;
    return -1;
  };
  const span = (x: number, x2: number): [number, number] => {
    if (colEdges.length) { const k = colOf(x, x2); return k >= 0 ? [colEdges[k], colEdges[k + 1]] : [minX, maxX]; }
    if (twoCol && x2 <= mid + W * 0.02) return [minX, mid];
    if (twoCol && x >= mid - W * 0.02) return [mid, maxX];
    return [minX, maxX];
  };
  const isBody = (l: Line) => Math.abs(l.size - body) <= body * 0.12 && l.text.trim().length > 30 && !CAPTION_LOOSE.test(l.text.trim());
  // Algorithm listings in the text's own fonts (see findListings): read before figures, so a boxed listing is not
  // taken for a picture and its lines are not taken for a chart's labels or for footnotes.
  const listingOf = new Map<Line, Listing>();
  for (const lst of findListings(kept, span, body)) for (const l of lst.lines) listingOf.set(l, lst);
  const dropListing = (lst: Listing) => { for (const l of lst.lines) listingOf.delete(l); };
  const chars = (ls: Line[]) => ls.reduce((n, l) => n + l.text.trim().length, 0);

  // ── figures from what is drawn ──
  // Text that is never part of a figure: prose (a line of mostly lower-case words, not a cell in a row of cells),
  // the last short line of a paragraph, numbered section headings, listings and code; and the running heads, title
  // and authors read apart. A figure's crop does not grow over it, and is cut back from it.
  const sameSpan = (a: Line, b: Line) => span(a.x, a.x2)[0] === span(b.x, b.x2)[0];
  // Words of a sentence: five or more, half of them in lower case.
  const wordy = (l: Line) => { const ws = l.text.trim().split(/\s+/).filter((w) => /\p{L}{2,}/u.test(w)); return ws.length >= 5 && ws.filter((w) => /^[([{"'“‘]?\p{Ll}/u.test(w)).length >= ws.length * 0.5; };
  const tabularMemo = new Map<Line, boolean>();
  const tabular = (l: Line) => {
    let v = tabularMemo.get(l);
    // (A cell beside it across a clear space: not a word the text layer split off, "to" at the end of a line.)
    if (v === undefined) tabularMemo.set(l, v = kept.some((o) => o !== l && Math.abs(o.y - l.y) < Math.min(o.size, l.size) * 0.35 && o.text.trim().length >= 2
      && (o.x >= l.x2 + l.size * 1.2 || o.x2 <= l.x - l.size * 1.2) && sameSpan(o, l)));
    return v;
  };
  // (A row of a table read as one line has a wide space between its cells; one set between rules is a table's too.)
  // (Wide against the line's own spacing: a scan's text layer, set word by word and justified, spaces words widely.)
  const gappy = (l: Line) => {
    const gaps = l.its.slice(1).map((it, k) => it.x - Math.max(...l.its.slice(0, k + 1).map((o) => o.x + o.w))).filter((g) => g > 0.5);
    const word = gaps.length >= 3 ? median(gaps) : l.size * 0.3;
    return gaps.some((g) => g > Math.max(l.size * 0.9, word * 2.5));
  };
  const ruleEdges = drawn.filter((d) => d[2] - d[0] > body * 2 && d[3] - d[1] < 3 && !drawing.images.has(d));
  const ruled = (l: Line) => {
    const over = (d: Region) => d[0] < l.x2 && d[2] > l.x;
    return ruleEdges.some((d) => over(d) && [d[1], d[3]].some((e) => e > l.y - l.size * 1.7 && e < l.y - l.size * 0.6))
      && ruleEdges.some((d) => over(d) && [d[1], d[3]].some((e) => e > l.y && e < l.y + l.size * 1.2));
  };
  const proseLine = (l: Line) => {
    const t = l.text.trim();
    if (t.length < 30 || l.size < body * 0.7 || l.size > body * 1.3 || CAPTION_LOOSE.test(t)) return false;
    if (!(wordy(l) && !tabular(l) && !gappy(l) && !ruled(l))) return false;
    // (Filling most of its column, in the text's own face and size, or near it: a sentence inside a diagram or a
    // table's cell does neither. The short last line of a paragraph is found from the line above it: see tail.)
    const [s0, s1] = span(l.x, l.x2);
    return l.x2 - l.x >= (s1 - s0) * 0.72 && ((l.font === bodyFont && Math.abs(l.size - body) <= body * 0.2) || Math.abs(l.size - body) <= body * 0.3);
  };
  // (Prose comes in paragraphs: a line of it has another just over or under it, at its left edge. A lone line of
  // words is more likely a cell of a table set without rules.)
  // A scan's justified line may come in pieces split at its widest spaces: the pieces of a row of words in the
  // text's size that runs across its column, with no wide gap, are a line of prose together.
  const rowStart = new Map<Line, number>();
  {
    const rows: Line[][] = [];
    for (const l of [...kept].sort((a, b) => a.y - b.y)) {
      const row = rows.find((r) => sameSpan(r[0], l) && Math.abs(r[0].y - l.y) < Math.min(r[0].size, l.size) * 0.35);
      if (row) row.push(l); else rows.push([l]);
    }
    for (const row of rows) {
      if (row.length < 2) continue;
      row.sort((a, b) => a.x - b.x);
      const [s0, s1] = span(row[0].x, row[0].x2);
      const joined = { ...row[0], text: row.map((l) => l.text).join(' ') } as Line;
      const size = median(row.map((l) => l.size));
      // (Not a table's row: no rule between its pieces, none over and under it.)
      const divided = row.slice(1).some((l, k) => drawn.some((d) => d[2] - d[0] < 3 && d[3] - d[1] > size && d[0] >= row[k].x2 - 1 && d[2] <= l.x + 1 && d[1] < l.y && d[3] > l.y - size * 0.6));
      // (Most pieces are words of the sentence, two or more in lower case: a table's row has a cell of a name or a number.)
      const lower = (l: Line) => (l.text.match(/(^|\s)[([{"'“‘]?\p{Ll}/gu) ?? []).length;
      if (row.filter((l) => lower(l) >= 2).length < row.length * 0.6) continue;
      if (wordy(joined) && Math.abs(size - body) <= body * 0.2 && row[row.length - 1].x2 - row[0].x >= (s1 - s0) * 0.72 && !divided && !row.some(ruled)
        && row.slice(1).every((l, k) => l.x - row[k].x2 < size * 3.5)) for (const l of row) rowStart.set(l, row[0].x);
    }
  }
  const proseLike = kept.filter((l) => rowStart.has(l) || proseLine(l));
  const leftOf = (l: Line) => rowStart.get(l) ?? l.x;
  const prose = new Set(proseLike.filter((l) => proseLike.some((o) => o !== l && sameSpan(o, l) && Math.abs(o.y - l.y) > l.size * 0.5 && Math.abs(o.y - l.y) < Math.max(o.size, l.size) * 1.75 && Math.abs(leftOf(o) - leftOf(l)) <= body * 3)));
  // (A table's head row reads like words, but the line under it is a row of cells and the line over it is not prose.)
  for (const l of [...prose]) {
    const near = (dir: 1 | -1) => kept.filter((o) => o !== l && sameSpan(o, l) && (o.y - l.y) * dir > l.size * 0.5 && (o.y - l.y) * dir < l.size * 1.8 && o.x < l.x2 && o.x2 > l.x);
    if (!rowStart.has(l) && near(1).some((o) => tabular(o) && !rowStart.has(o)) && !near(-1).some((o) => prose.has(o))) prose.delete(l);
  }
  // (A paragraph's last line, "ongoing work.", sits under a line of prose, at its left edge, in its type.)
  const tail = (l: Line) => !prose.has(l) && l.text.trim().length >= 2 && (!tabular(l) || rowStart.has(l)) && [...prose].some((p) => sameSpan(p, l) && l.y > p.y && l.y - p.y <= Math.max(p.size, l.size) * 1.75
    && Math.abs(l.x - p.x) <= body * 2.5 && l.font === p.font && Math.abs(l.size - p.size) < p.size * 0.15);
  const sectionHead = (l: Line) => l.size >= body * 0.95 && l.text.trim().length < 90 && /^(\d+(\.\d+)*\.?|[IVX]+\.)\s+\p{Lu}\p{Ll}/u.test(l.text.trim());
  const hardMemo = new Map<Line, boolean>();
  const hardText = (l: Line) => {
    let v = hardMemo.get(l);
    // (Code in a table's cells is the table's.)
    // (Code is not: a figure may be drawn around a listing, and keeps it. Under a caption with nothing drawn, code
    // still ends the block, see the barriers below.)
    if (v === undefined) hardMemo.set(l, v = prose.has(l) || sectionHead(l) || tail(l));
    return v;
  };
  // (Its descenders are left out: a table's top rule is often set right under its caption's baseline.)
  const lineBox = (l: Line): Region => [l.x, l.y - l.size * 0.75, l.x2, l.y + l.size * 0.12];
  const keptSet = new Set(kept);
  // Running heads, the title and authors (read apart from the body). A number alone off the page's edge that was
  // taken for a page number may be a chart's tick label: it is left to the figure.
  const tick = (l: Line) => /^[\d\s.,%+-]+$/.test(l.text.trim()) && l.y > H * 0.06 && l.y < H * 0.94;
  const outside = lines.filter((l) => !keptSet.has(l) && !tick(l)).map(lineBox);
  const ticks = lines.filter((l) => !keptSet.has(l) && tick(l)).map(lineBox);
  // What is drawn, less the rules under and over running heads (they would join a figure near the page's edge).
  const furnitureYs = lines.filter((l) => !keptSet.has(l) && (l.y < H * 0.15 || l.y > H * 0.85)).map((l) => l.y);
  const marksAll = drawn.filter((d) => {
    const w = d[2] - d[0], h = d[3] - d[1];
    if (w * h > W * H * 0.5) return false; // page backgrounds and frames
    if (d[3] < H * 0.05 || d[1] > H * 0.95) return false; // header and footer rules
    if (h <= 2.5 && w > W * 0.25 && (d[1] < H * 0.15 || d[1] > H * 0.85) && furnitureYs.some((y) => Math.abs(y - d[1]) < body * 1.6)) return false;
    return w > 0.5 || h > 0.5;
  });
  const figs: Region[] = [];
  const isImage = (r: Region) => drawing.images.has(r);
  {
    // Cluster boxes that touch or nearly touch, until nothing merges. On two-column pages a cluster never
    // crosses the gutter unless one of its drawings does (a full-width figure).
    const pad = body * 0.9;
    const twoColGuess = drawnTwoCol(items, W);
    const side = (r: Region) => (!twoColGuess ? 'F' : r[2] <= mid + 2 ? 'L' : r[0] >= mid - 2 ? 'R' : 'F');
    type Cluster = { box: Region; members: Region[]; side: string };
    let clusters: Cluster[] = marksAll.map((b) => ({ box: [...b] as Region, members: [b], side: side(b) }));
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
    for (const cl of clusters.flatMap(split)) {
      const c = cl.box;
      const w = c[2] - c[0], h = c[3] - c[1];
      // (A picture is a figure even when it is a flat strip: a row of sample images.)
      const picture = cl.members.some((m) => isImage(m) && area(m) >= w * h * 0.5) && h >= body * 1.2 && w >= body * 4;
      if (!picture && (w < body * 4 || h < body * 3 || w * h < body * body * 30)) continue; // a rule, an underline, a bullet
      // (A flat picture with text set over it is a band behind a caption or a heading, not a figure.)
      if (h < body * 3 && kept.some((l) => l.y - l.size / 2 > c[1] && l.y - l.size / 2 < c[3] && l.x < c[2] && l.x2 > c[0])) continue;
      if (h > w * 4 && w < W * 0.2) continue; // a tall strip: a sidebar rule, the edge of a scanned page
      if (c[2] < W * 0.08 || c[0] > W * 0.92) continue; // in the side margin (binding marks, scan edges)
      const centre = (c[1] + c[3]) / 2;
      if (centre < H * 0.07 || centre > H * 0.93) continue; // decorations in the top or bottom margin (publisher bands)
      const inside = kept.filter((l) => l.y - l.size / 2 >= c[1] - 2 && l.y - l.size / 2 <= c[3] + 2 && l.x >= c[0] - 4 && l.x2 <= c[2] + 4);
      // A box around an algorithm listing (its frame or rules, little else drawn) is the listing, read as text. A
      // drawing with a listing in it (code beside arrows and boxes) stays a picture, the listing with it.
      const inListing = inside.filter((l) => listingOf.has(l));
      if (inListing.length) {
        const marksIn = drawn.filter((d) => d[0] >= c[0] - 1 && d[2] <= c[2] + 1 && d[1] >= c[1] - 1 && d[3] <= c[3] + 1
          && d[2] - d[0] > 2 && d[3] - d[1] > 2 && (d[2] - d[0]) * (d[3] - d[1]) < w * h * 0.6).length;
        if (chars(inListing) >= chars(inside) * 0.6 && marksIn <= 6) continue;
        for (const l of inListing) { const lst = listingOf.get(l); if (lst) dropListing(lst); }
      }
      // Prose is judged loosely by size: the text layer of a scan gives each line a slightly different size.
      // Code counts too: a boxed listing reads better as text than as a picture of small type.
      const proseIn = (l: Line) => (l.text.trim().length > 30 && l.size > body * 0.75 && l.size < body * 1.25 && !CAPTION_LOOSE.test(l.text.trim()))
        || (mono(l) && l.text.trim().length >= 12);
      const bodyChars = inside.filter(proseIn).reduce((n, l) => n + l.text.length, 0);
      if (bodyChars > 700) continue; // a boxed block of prose (summary boxes, algorithms): keep it as text
      // Most of the page drawn in pieces with a lot of text over it: a scanned page under its own text layer.
      if (w * h > W * H * 0.5 && inside.reduce((n, l) => n + l.text.length, 0) > 1000) continue;
      figs.push([Math.max(0, c[0] - 3), Math.max(0, c[1] - 3), Math.min(W, c[2] + 3), Math.min(H, c[3] + 3)]);
    }
    // A chart's labels (tick values, axis titles, legends) sit just outside what is drawn: take them into the figure,
    // so the picture shows them and they do not turn up in the text as stray numbers.
    // (A panel's own caption, "(b) Small cache, 219 traces", is a label too.)
    // (A line of tick values may be long and in the text's size; it is a label unless it reads as words.)
    const label = (l: Line) => !(isBody(l) && wordy(l)) && !hardText(l) && !CAPTION_LOOSE.test(l.text.trim()) && l.size <= body * 1.25
      && !/^(\d+(\.\d+)*\.?|[IVX]+\.)\s+[A-Z][a-z]/.test(l.text.trim())
      && (l.text.trim().length <= 40 || (l.text.match(/[A-Za-z]/g) ?? []).length < l.text.length * 0.4 || (/^\([a-z]\)\s/.test(l.text.trim()) && l.text.trim().length <= 100));
    const labels = kept.filter(label);
    // Each label goes to the nearest figure within reach (two passes: tick values first, then the axis title beyond
    // them), and a figure grows by a few lines at most, so neighbouring charts never swallow each other.
    const orig = figs.map((r) => [...r] as Region);
    const reach = body * 2.2, most = body * 4.5;
    const gap = (r: Region, l: Line) => Math.max(0, r[0] - l.x2, l.x - r[2]) + Math.max(0, r[1] - (l.y + l.size * 0.25), l.y - l.size - r[3]);
    const taken = new Set<Line>();
    // (A line the box would take part of counts: never grow so the edge cuts through prose or a caption.)
    const meets = (b: Region, x: Line) => { const lb = lineBox(x); return lb[0] < b[2] - 1 && lb[2] > b[0] + 1 && lb[1] < b[3] - 1 && lb[3] > b[1] + 1; };
    const blocker = (x: Line) => hardText(x) || CAPTION_LOOSE.test(x.text.trim()) || (isBody(x) && wordy(x));
    for (let pass = 0; pass < 2; pass++) {
      for (const l of labels) {
        if (taken.has(l)) continue;
        let best = -1, bestD = reach;
        figs.forEach((r, k) => {
          const side = twoColGuess && r[2] <= mid + 2 ? 'L' : twoColGuess && r[0] >= mid - 2 ? 'R' : 'F';
          if ((side === 'L' && l.x2 > mid + 2) || (side === 'R' && l.x < mid - 2)) return;
          const d = gap(r, l);
          if (d < bestD || (d === 0 && bestD === 0)) { best = k; bestD = d; }
        });
        if (best < 0) continue;
        const r = figs[best], o = orig[best];
        const grown: Region = [Math.min(r[0], l.x - 2), Math.min(r[1], l.y - l.size - 2), Math.max(r[2], l.x2 + 2), Math.max(r[3], l.y + l.size * 0.3 + 2)];
        if (grown[0] < o[0] - most || grown[1] < o[1] - most || grown[2] > o[2] + most || grown[3] > o[3] + most) continue;
        // Never grow over prose: a line of body text that the larger box would take in, or cut, stops it.
        if (kept.some((x) => blocker(x) && meets(grown, x) && !meets(r, x))) continue;
        figs[best] = [Math.max(0, grown[0]), Math.max(0, grown[1]), Math.min(W, grown[2]), Math.min(H, grown[3])];
        taken.add(l);
      }
    }
    // An axis title set sideways beside a chart joins it the same way.
    for (const b of rotated) {
      let best = -1, bestD = reach;
      figs.forEach((r, k) => {
        const d = Math.max(0, r[0] - b[2], b[0] - r[2]) + Math.max(0, r[1] - b[3], b[1] - r[3]);
        if (d < bestD) { best = k; bestD = d; }
      });
      if (best < 0) continue;
      const r = figs[best], o = orig[best], grown = join(r, b);
      if (grown[0] < o[0] - most || grown[1] < o[1] - most || grown[2] > o[2] + most || grown[3] > o[3] + most) continue;
      if (kept.some((x) => blocker(x) && meets(grown, x) && !meets(r, x))) continue;
      figs[best] = [Math.max(0, grown[0] - 1), Math.max(0, grown[1]), Math.min(W, grown[2] + 1), Math.min(H, grown[3])];
    }
  }

  // Captions: "Figure 3:"-style lines, and their following lines in the same span (until size or spacing changes).
  // A sentence can start "Figure 3. shows…": a caption has a colon, or a label set apart (smaller, bold or italic).
  // (The same caption drawn twice a point apart, a shadow or a fake bold, is one caption: the copy is not read.)
  const copies = new Set(kept.filter((l, k) => CAPTION_LOOSE.test(l.text.trim()) && kept.slice(0, k).some((o) => o.text.trim() === l.text.trim() && Math.abs(o.y - l.y) < 2.5 && Math.abs(o.x - l.x) < 2.5)));
  const captions = kept.filter((l) => {
    const t = l.text.trim();
    if (!CAPTION_LOOSE.test(t) || copies.has(l)) return false;
    const styled = l.runs[0].b || l.runs[0].i || l.size < body * 0.97;
    // (A plain label with a dash, "Table 1 – Amount of …", is a caption when the line is centred in its column.)
    const [s0, s1] = span(l.x, l.x2);
    const centred = Math.abs((l.x + l.x2) / 2 - (s0 + s1) / 2) < body * 2 && l.x - s0 > body * 2 && l.x2 - l.x < (s1 - s0) * 0.8 && t.length < 140;
    return /^\S+\.?\s*(\d+[A-Za-z]?|[IVXL]{1,6})\s*:/.test(t) || (CAPTION.test(t) && (styled || centred)) || (styled && t.length < 200);
  });
  // The figure a line sits in (its middle inside the drawn box), if any.
  const figOf = (l: Line) => figs.findIndex((r) => l.y - l.size * 0.35 > r[1] + 3 && l.y - l.size * 0.35 < r[3] - 3 && l.x >= r[0] - 2 && l.x2 <= r[2] + 2);
  const captionLines = new Set<Line>();
  const captionEnd = new Map<Line, Line>();
  for (const c of captions) {
    const [x0, x1] = span(c.x, c.x2);
    let last = c, step = 0;
    captionLines.add(c);
    const home = figOf(c);
    // (IEEE's "TABLE IV" on a line of its own is followed by its title in small capitals, a little smaller.)
    const bare = /^TABLE\s+[IVXL]+\.?$/.test(c.text.trim());
    for (const l of kept) {
      if (!(l.x < x1 - 2 && l.x2 > x0 + 2 && l.y > last.y)) continue;
      const gap = l.y - last.y;
      const sizeOk = Math.abs(l.size - c.size) <= c.size * (bare && last === c ? 0.25 : 0.06);
      // A row with several cells side by side is a table, not more caption; so is a line inside a drawn figure
      // the caption is not in (the head row of a table under its caption).
      const tabular = kept.some((o) => o !== l && Math.abs(o.y - l.y) < l.size * 0.3 && o.x < x1 - 2 && o.x2 > x0 + 2 && (o.x >= l.x2 + l.size * 1.2 || o.x2 <= l.x - l.size * 1.2));
      const inFig = figOf(l);
      // (A caption's last line ends a sentence short of the column's edge: what follows is the text.)
      // (Or, set flush left, it ends a sentence and the next line is indented: a paragraph starts.)
      const stop = /[.!?]["”)]?$/.test(last.text.trim());
      const ended = stop && ((last !== c && last.x2 - last.x < (x1 - x0) * 0.85) || (Math.abs(last.x - c.x) < 1.5 && l.x - c.x > body * 0.6 && l.x - c.x < body * 3));
      if (ended || gap > c.size * (bare && last === c ? 2.2 : 1.6) || !sizeOk || (step && gap > step * 1.3) || captions.includes(l) || tabular || gappy(l) || listingOf.has(l) || (inFig >= 0 && inFig !== home)) break;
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
  const captionFig = new Map<Line, number>();
  // Pairs are made nearest first over the whole page (not caption by caption), so a caption does not take its
  // neighbour's figure when its own is further: a caption over a table prefers the table under it, others the
  // figure above them.
  const hardLines = kept.filter((l) => hardText(l) || captionLines.has(l));
  const pairs: [number, Line, number][] = [];
  for (const c of captions) {
    const [x0, x1] = span(c.x, c.x2);
    const end = captionEnd.get(c)!;
    const table = /^tab/i.test(c.text.trim());
    figs.forEach((r, k) => {
      if (!(r[0] < x1 - 4 && r[2] > x0 + 4)) return;
      // A caption drawn inside the figure's frame belongs to it; otherwise the nearest figure above, then below.
      const inside = c.y >= r[1] && c.y - c.size <= r[3];
      const above = c.y - c.size - r[3], below = r[1] - end.y;
      // (A figure that does not stand over or under the caption's own words is further: captions set side by side.)
      const off = r[0] < c.x2 && r[2] > c.x ? 0 : body * 4;
      const d = (inside ? 0 : above >= -c.size ? above + (table ? body : 0) : below >= -c.size ? below + (table ? 0 : body * 3) : Infinity) + off;
      if (d < body * 8) pairs.push([d, c, k]);
    });
  }
  pairs.sort((p, q) => p[0] - q[0]);
  for (const [, c, k] of pairs) if (!captionFig.has(c) && !usedFigs.has(k)) { captionFig.set(c, k); usedFigs.add(k); }
  const cutsHard = (r: Region, except: Region[] = []) => hardLines.some((l) => { const b = lineBox(l); return !!meet(b, [r[0] + 1, r[1] + 1, r[2] - 1, r[3] - 1]) && !except.some((e) => meet(b, e)); });
  for (const c of captions) {
    const k = captionFig.get(c);
    if (k === undefined) continue;
    // The panels of one figure ((a), (b), … side by side or stacked) under one caption: the caption takes them all,
    // when they sit on its side, next to one another, and nothing of the text lies between them.
    const [x0, x1] = span(c.x, c.x2), end = captionEnd.get(c)!;
    const sideOf = (r: Region) => (r[3] <= c.y - c.size + 3 ? 'above' : r[1] >= end.y - 3 ? 'below' : 'inside');
    let u = figs[k];
    const side = sideOf(u);
    for (let grew = side !== 'inside'; grew;) {
      grew = false;
      figs.forEach((f, j) => {
        if (usedFigs.has(j) || sideOf(f) !== side) return;
        const vOver = Math.min(u[3], f[3]) - Math.max(u[1], f[1]), hOver = Math.min(u[2], f[2]) - Math.max(u[0], f[0]);
        // (A panel beside may reach past the caption's column, when the two stand level: a caption under the left of
        // two panels set across both columns.)
        const level = Math.abs(f[1] - u[1]) < body * 2 && Math.abs(f[3] - u[3]) < body * 2;
        const beside = vOver > Math.min(u[3] - u[1], f[3] - f[1]) * 0.5 && Math.max(f[0] - u[2], u[0] - f[2]) <= Math.max(body * 4, (x1 - x0) * 0.25)
          && ((f[0] < x1 - 4 && f[2] > x0 + 4) || level);
        const stacked = hOver > Math.min(u[2] - u[0], f[2] - f[0]) * 0.4 && Math.max(f[1] - u[3], u[1] - f[3]) <= body * 2.5 && f[0] < x1 - 4 && f[2] > x0 + 4;
        const v = join(u, f);
        if (!(beside || stacked) || cutsHard(v, [u, f])) return;
        u = v;
        usedFigs.add(j);
        grew = true;
      });
    }
    captionRegion.set(c, u);
  }
  // Soft text: what may belong to a figure (labels, cells, legends), and rotated text (axis titles).
  // (A chart's legend at the very top of a page may have been taken for a running head: inside a drawing, it is
  // the drawing's.)
  const inDrawing = (b: Region) => figs.some((r) => within(b, r, 1));
  const softBoxes = [...kept.filter((l) => !hardText(l) && !captionLines.has(l)).map(lineBox), ...rotated, ...ticks, ...outside.filter(inDrawing)];
  const hardBoxes = [...hardLines.map(lineBox), ...outside.filter((b) => !inDrawing(b))];
  // (A drawing under prose is a background, not a figure: the strips of a scanned page, a shaded box behind text.)
  // (Nor is a strip of a scanned page as wide as the page, with the text layer's lines over it.)
  const scanStrip = (d: Region) => drawing.images.has(d) && d[2] - d[0] >= W * 0.75 && kept.some((l) => !!meet(lineBox(l), d));
  const figureMarks = marksAll.filter((d) => (area(d) < body * body * 4 || !hardBoxes.some((h) => meet(h, d))) && !scanStrip(d));
  const parts: FitParts = { drawn: figureMarks, soft: softBoxes, hard: hardBoxes, body, W, H };
  const halves = !twoCol && !colEdges.length && drawnTwoCol(items, W);
  for (const c of captions) {
    // (An algorithm or listing with no box drawn around it is read as text.)
    if (captionFig.has(c) || LISTING_CAPTION.test(c.text.trim())) continue;
    // (On a page whose columns the reading order did not split, a caption within one half keeps to that half.)
    let [x0, x1] = halves && c.x2 <= mid + W * 0.02 ? [minX, mid] : halves && c.x >= mid - W * 0.02 ? [mid, maxX] : span(c.x, c.x2);
    // (Captions side by side on one row share the width between them: two tables set next to each other.)
    for (const o of captions) {
      if (o === c || Math.abs(o.y - c.y) > c.size) continue;
      if (o.x >= c.x2) x1 = Math.min(x1, (c.x2 + o.x) / 2); else if (o.x2 <= c.x) x0 = Math.max(x0, (o.x2 + c.x) / 2);
    }
    const end = captionEnd.get(c)!;
    // Nothing drawn nearby: the figure is the block of content between the caption and the text (prose, a heading,
    // another caption) above or below it. Tables are usually captioned on top, so look below them first.
    // Code is text too: a listing under its caption stays as text rather than becoming a picture.
    // (A wide line of words in the text's size ends the block too, even spaced unevenly: a scan's justified prose.)
    const barrier = (l: Line) => hardText(l) || listingOf.has(l) || (mono(l) && l.text.trim().length >= 12 && !tabular(l)) || (wordy(l) && Math.abs(l.size - body) <= body * 0.2 && !tabular(l) && l.x2 - l.x >= (span(l.x, l.x2)[1] - span(l.x, l.x2)[0]) * 0.6);
    const barriers = [...kept.filter((l) => l.x < x1 - 2 && l.x2 > x0 + 2 && barrier(l)), ...captions.filter((o) => o !== c)];
    const aboveLine = barriers.filter((l) => l.y < c.y - c.size * 1.2).map((l) => (captions.includes(l) ? captionEnd.get(l)! : l)).sort((a, b) => b.y - a.y)[0];
    const belowLine = barriers.filter((l) => l.y > end.y + c.size * 0.8).sort((a, b) => a.y - b.y)[0];
    const top = aboveLine ? aboveLine.y + aboveLine.size * 0.3 : H * 0.055;
    const bottom = belowLine ? belowLine.y - belowLine.size * 0.9 : H * 0.95;
    // (What another caption's figure already holds is not this one's.)
    const held = [...captionRegion.values()];
    // (Rotated text, a margin's stamp as often as an axis title, does not start a block; it can complete one.)
    const pieces = [...figureMarks, ...softBoxes.filter((b) => !rotated.includes(b))].filter((p) => !held.some((r) => within(p, r, 2)));
    const block = (space: Region, from: 'top' | 'bottom') => {
      if (space[3] - space[1] < body * 1.5) return null;
      const b = nearestBlock(space, pieces, from, body);
      // An empty stretch (nothing drawn, or under three lines of text) is not a figure: a blank picture helps no one.
      if (!b || b[2] - b[0] < body * 3 || b[3] - b[1] < body * 1.2) return null;
      // (Something drawn that is more than a rule; or a table's rules with rows between them; or three lines.)
      const inB = figureMarks.filter((d) => meet([d[0], d[1], Math.max(d[2], d[0] + 0.6), Math.max(d[3], d[1] + 0.6)], b));
      const shapes = inB.filter((d) => d[2] - d[0] > 3 && d[3] - d[1] > 3).length, rules = inB.length - shapes;
      const linesIn = softBoxes.filter((s) => meet(s, b)).length;
      // (Text alone is a figure when it is set as a table, in cells and numbers: a listing or a block of formulas
      // set line by line reads better as text.)
      const rows = kept.filter((l) => !captionLines.has(l) && meet(lineBox(l), b));
      const cells = rows.filter((l) => tabular(l) || gappy(l) || (l.text.match(/\p{N}/gu) ?? []).length >= l.text.replace(/\s/g, '').length * 0.3).length;
      return shapes > 0 || (rules >= 2 && linesIn >= 2) || (linesIn >= 3 && cells >= rows.length * 0.3) ? b : null;
    };
    const up = block([x0 - 4, top, x1 + 4, c.y - c.size * 0.95], 'bottom');
    const down = block([x0 - 4, end.y + c.size * 0.12, x1 + 4, bottom], 'top');
    const pick = /^tab/i.test(c.text.trim()) ? down ?? up : up ?? down;
    if (pick) captionRegion.set(c, pick);
  }
  // A listing's own caption shows the listing as text, not a picture of it.
  // (A drawing it had taken that is not the listing's box goes back to being a figure of its own.)
  for (const lst of new Set(listingOf.values())) {
    if (!lst.caption || !captionRegion.has(lst.caption)) continue;
    captionRegion.delete(lst.caption);
    const k = captionFig.get(lst.caption), r = k === undefined ? null : figs[k], b = lst.box;
    const shared = r ? Math.max(0, Math.min(r[2], b[2]) - Math.max(r[0], b[0])) * Math.max(0, Math.min(r[3], b[3]) - Math.max(r[1], b[1])) : 0;
    if (k !== undefined && shared < (b[2] - b[0]) * (b[3] - b[1]) * 0.3) usedFigs.delete(k);
  }
  // Every crop fitted to its figure (see fitRegion): complete, clear of the text, tight.
  for (const [c, r] of captionRegion) { const f = fitRegion(r, parts); if (f) captionRegion.set(c, f); else captionRegion.delete(c); }
  // Two crops that overlap (a figure drawn close under a table): the one whose caption is further from the overlap
  // gives it up, and is fitted again with the other crop as a bound.
  const capList = [...captionRegion.keys()];
  for (const a of capList) for (const b of capList) {
    const ra = captionRegion.get(a), rb = captionRegion.get(b);
    if (a === b || !ra || !rb) continue;
    const o = meet(ra, rb);
    if (!o || area(o) < Math.min(area(ra), area(rb)) * 0.1) continue;
    const cx = (o[0] + o[2]) / 2, cy = (o[1] + o[3]) / 2, dist = (c: Line) => Math.hypot((c.x + c.x2) / 2 - cx, c.y - c.size / 2 - cy);
    if (dist(a) < dist(b)) continue;
    // (a gives up the overlap: one of its edges moves past the other crop, the one that keeps most of it.)
    const t = ([[rb[2] + 1, ra[1], ra[2], ra[3]], [ra[0], ra[1], rb[0] - 1, ra[3]], [ra[0], rb[3] + 1, ra[2], ra[3]], [ra[0], ra[1], ra[2], rb[1] - 1]] as Region[])
      .filter((q) => q[2] - q[0] > body && q[3] - q[1] > body).sort((p, q) => area(q) - area(p))[0];
    const f = t ? fitRegion(t, { ...parts, hard: [...parts.hard, rb] }) : null;
    if (f) captionRegion.set(a, f);
  }
  // A crop that is mostly prose (a boxed summary, a diagram of paragraphs) is read as text, as before it is drawn.
  const proseChars = (r: Region) => kept.filter((l) => l.text.trim().length > 30 && l.size > body * 0.75 && l.size < body * 1.25 && !CAPTION_LOOSE.test(l.text.trim())
    && l.x >= r[0] - 2 && l.x2 <= r[2] + 2 && l.y - l.size / 2 > r[1] && l.y - l.size / 2 < r[3]).reduce((n, l) => n + l.text.length, 0);
  for (const [c, r] of captionRegion) if (proseChars(r) > 700) captionRegion.delete(c);
  const notes = (r: Region) => lines.some((l) => BOILER.test(l.text.trim()) || /creative ?commons|licensed under/i.test(l.text)
    ? !!meet(lineBox(l), [r[0] - body * 2, r[1] - body * 2, r[2] + body * 2, r[3] + body * 2]) : false);
  // A figure with no caption that is the shading behind a code listing (most of its lines in a typewriter face, and
  // nothing drawn for itself: no picture, no shape without text over it) is the listing, read as text.
  const holdsLine = (d: Region) => kept.some((l) => { const b = lineBox(l); return b[0] >= d[0] - 1 && b[2] <= d[2] + 1 && b[1] >= d[1] - 1 && b[3] <= d[3] + 1; });
  const covered = (d: Region) => kept.reduce((n, l) => n + l.its.reduce((m, it) => m + area(meet([it.x, it.y - it.size * 0.75, it.x + it.w, it.y + it.size * 0.15], d) ?? [0, 0, 0, 0]), 0), 0) > area(d) * 0.2;
  // (So is a table of contents: lines that end in page numbers, with only leaders or link boxes drawn among them.)
  const drawnFor = (r: Region) => {
    const linesIn = kept.filter((l) => within(lineBox(l), r, 2));
    const contents = linesIn.length >= 6 && linesIn.filter((l) => /\p{L}.*\s\d{1,4}$/u.test(l.text.trim())).length >= linesIn.length * 0.6;
    if (!linesIn.length || (linesIn.filter(mono).length < linesIn.length * 0.5 && !contents)) return true;
    return figureMarks.some((d) => within(d, r, 1) && (drawing.images.has(d) || (Math.min(d[2] - d[0], d[3] - d[1]) > 3 && Math.max(d[2] - d[0], d[3] - d[1]) > body * 1.2 && !holdsLine(d) && !covered(d))));
  };
  const looseFigs = figs.filter((_, k) => !usedFigs.has(k)).map((r) => fitRegion(r, parts)).filter((r): r is Region => !!r)
    // (Nor one that holds a caption: whatever it is, the caption is not its own, and would be lost inside it.)
    .filter((r) => r[2] - r[0] >= body * 3 && r[3] - r[1] >= body * 1.5 && drawnFor(r) && !captions.some((c) => within(lineBox(c), r, 1)))
    // (A badge or logo by a licence or copyright note is part of the note, not a figure.)
    .filter((r) => !notes(r) && proseChars(r) <= 700)
    // (One that a captioned figure mostly covers is shown there already.)
    .filter((r) => ![...captionRegion.values()].some((o) => area(meet(r, o) ?? [0, 0, 0, 0]) > area(r) * 0.6));
  const regions = [...captionRegion.values(), ...looseFigs];
  // Large type over a picture is a title on a banner, not a figure label: keep it.
  const inFigure = (l: Line) => l.size < body * 1.4 && regions.some(([x0, y0, x1, y1]) => l.y - l.size / 2 > y0 && l.y - l.size / 2 < y1 && l.x >= x0 - 2 && l.x2 <= x1 + 2);
  // Leftovers of a chart next to a figure: a line that is mostly numbers (tick values, data labels) just around it.
  // A listing still covered by a picture (a figure drawn around it) is shown in the picture, not twice.
  for (const lst of new Set(listingOf.values())) if ([...lst.lines].filter(inFigure).length >= lst.lines.size * 0.5) dropListing(lst);
  const chartResidue = (l: Line) => (l.text.match(/\p{L}/gu) ?? []).length < l.text.replace(/\s/g, '').length * 0.3
    && regions.some(([x0, y0, x1, y1]) => l.x < x1 + body * 3 && l.x2 > x0 - body * 3 && l.y > y0 - body * 3 && l.y - l.size < y1 + body * 3);

  // Reading order.
  let ordered: Line[];
  if (twoCol) {
    const inCol = new Set([...left, ...right]);
    const full = kept.filter((l) => !inCol.has(l));
    const colTop = Math.min(...[...left, ...right].map((l) => l.y));
    const colBottom = Math.max(...[...left, ...right].map((l) => l.y));
    ordered = [...full.filter((l) => l.y < colTop), ...left, ...right, ...full.filter((l) => l.y >= colTop && l.y <= colBottom), ...full.filter((l) => l.y > colBottom)];
  } else if (colEdges.length) {
    const cols = colEdges.slice(1).map((_, k) => kept.filter((l) => colOf(l.x, l.x2) === k));
    const inCol = cols.flat();
    const full = kept.filter((l) => colOf(l.x, l.x2) < 0);
    const colTop = Math.min(...inCol.map((l) => l.y)), colBottom = Math.max(...inCol.map((l) => l.y));
    ordered = [...full.filter((l) => l.y < colTop), ...inCol, ...full.filter((l) => l.y >= colTop && l.y <= colBottom), ...full.filter((l) => l.y > colBottom)];
  } else ordered = kept;

  const leftX = left.length ? Math.min(...left.map((x) => x.x)) : minX, rightX = right.length ? Math.min(...right.map((x) => x.x)) : mid;
  const colLefts = colEdges.slice(1).map((_, k) => Math.min(...kept.filter((l) => colOf(l.x, l.x2) === k).map((l) => l.x), colEdges[k + 1]));
  const colLeftOf = (l: Line) => (colEdges.length ? (colOf(l.x, l.x2) >= 0 ? colLefts[colOf(l.x, l.x2)] : minX)
    : twoCol ? (l.x2 <= mid + W * 0.02 ? leftX : l.x >= mid - W * 0.02 ? rightX : minX) : median(kept.map((x) => x.x)));
  const lineGap = median(ordered.slice(1).map((l, i) => l.y - ordered[i].y).filter((g) => g > 0 && g < body * 3)) || body * 1.2;

  const blocks: Block[] = front ? [...front.blocks] : [];
  /** Appends a line's runs to a block, keeping bold and italic as style ranges and rejoining hyphenated words. */
  const pushRuns = (blk: Block, runs: Run[]) => {
    let text = blk.text;
    const styles = blk.styles ?? [];
    runs.forEach((r, k) => {
      let piece = clean(r.text);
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

  // Footnotes and copyright blocks: smaller type at the foot of a column. They gather into one note at the end of the
  // page instead of breaking into the text. Only the run of small lines that ends the column counts, and only when
  // it starts in the lower part of the page: a reference list set small fills whole columns and stays text.
  const smallLine = (l: Line) => l.size < body * 0.9 && !captionLines.has(l) && !inFigure(l) && !listingOf.has(l);
  const footLines = new Set<Line>();
  {
    const cols = new Map<string, Line[]>();
    for (const l of kept) { const k = span(l.x, l.x2).join(','); if (!cols.has(k)) cols.set(k, []); cols.get(k)!.push(l); }
    for (const col of cols.values()) {
      col.sort((a, b) => a.y - b.y);
      const run: Line[] = [];
      for (let k = col.length - 1; k >= 0 && smallLine(col[k]); k--) run.push(col[k]);
      if (!run.length) continue;
      const top = run[run.length - 1];
      if (top.y > H * 0.62 && !run.some((l) => REF_START.test(l.text.trim()))) run.forEach((l) => footLines.add(l));
    }
  }
  const footnote = (l: Line) => footLines.has(l) && l.y > H * 0.6;
  let codeLeft = 0;
  const titles = new Set<Block>(front ? blocks.filter((b) => b.type === 'h') : []);
  // Notes gather at the end of the page: the footnotes together, each permission or copyright box on its own.
  const noteGroups: Line[][] = [];
  let footGroup: Line[] | null = null, boiler: Line[] | null = null;
  let prev: Line | null = null;
  const placed = new Set<Region>();
  for (const l of ordered) {
    if (copies.has(l)) continue;
    // Uncaptioned figures go where their top edge falls in the reading order (in the same column).
    const [sx0, sx1] = span(l.x, l.x2);
    for (const r of looseFigs) if (!placed.has(r) && r[1] <= l.y && r[0] < sx1 && r[2] > sx0) { blocks.push({ type: 'figure', text: '', region: r }); placed.add(r); prev = null; }
    // An algorithm listing: the whole listing where its first line falls in the reading order.
    const lst = listingOf.get(l);
    if (lst) {
      if (!lst.emitted) { lst.emitted = true; blocks.push(lst.block); }
      prev = null;
      continue;
    }
    const text = clean(l.text).trim();
    if (!text || ((inFigure(l) || (chartResidue(l) && !mono(l))) && !captionLines.has(l))) continue;
    if (mono(l) && !captionLines.has(l)) {
      // Code: one line per line, indented by how far it sits from the listing's left edge.
      const last = blocks[blocks.length - 1];
      const code = l.text.replace(/[\uE000-\uF8FF]/g, (c) => PUA[c] ?? '').trim();
      if (last?.type === 'code' && prev && mono(prev) && l.y > prev.y && l.y - prev.y < lineGap * 2.5) {
        const cw = (l.x2 - l.x) / Math.max(1, l.text.length);
        codeLeft = Math.min(codeLeft, l.x);
        last.text += `\n${' '.repeat(Math.min(24, Math.max(0, Math.round((l.x - codeLeft) / Math.max(1, cw)))))}${code}`;
      } else {
        codeLeft = l.x;
        blocks.push({ type: 'code', text: code });
      }
      prev = l;
      continue;
    }

    // Glyphs from fonts without a character map come out as symbols or replacement characters: unreadable, skip.
    const readable = (text.match(/[\p{L}\p{N}]/gu) ?? []).length;
    if (/\uFFFD/.test(text) || readable < text.replace(/\s/g, '').length * 0.45) continue;
    // Permission and copyright boxes, reference-format blocks and banners on the first pages: the box's first line
    // and the lines that follow it closely in the same column.
    if (pageNo <= 2 && !captionLines.has(l)) {
      const lastB = boiler?.[boiler.length - 1];
      // (A reference-format block may run on into the next column until its page count and DOI.)
      const unfinished = !!boiler && /reference format/i.test(boiler[0].text) && !/doi\.org|\bpages\b/i.test(boiler.map((b) => b.text).join(' '));
      const below = !!lastB && ((l.y > lastB.y && span(l.x, l.x2)[0] === span(lastB.x, lastB.x2)[0]) || (unfinished && span(l.x, l.x2)[0] !== span(lastB.x, lastB.x2)[0]));
      // (A cover banner's lines step down in size: the venue, then its dates and place.)
      const cover = !!boiler && COVER.test(boiler[0].text);
      const cont = !!lastB && below && (l.y < lastB.y || l.y - lastB.y < Math.max(lineGap, lastB.size * 1.1) * 1.6) && (Math.abs(l.size - lastB.size) < body * 0.12 || cover)
        && !/^(\d{1,2}(\.\d+)*\.?|[IVX]+\.)\s+[A-Z]/.test(text) && !REF_START.test(text);
      // A publisher's cover page sets its banner large ("This paper is included in the Proceedings of …"): any size.
      if (cont || (BOILER.test(text) && (l.size <= body * 1.1 || COVER.test(text)))) {
        if (!cont) noteGroups.push(boiler = []);
        boiler!.push(l);
        continue;
      }
    }
    if (footnote(l)) { if (!footGroup) noteGroups.push(footGroup = []); footGroup.push(l); continue; }

    if (captionLines.has(l)) {
      const last = blocks[blocks.length - 1];
      if (captions.includes(l) || last?.type !== 'caption') blocks.push({ type: 'caption', text: '', region: captionRegion.get(l) });
      pushRuns(blocks[blocks.length - 1], l.runs);
      prev = l;
      continue;
    }
    // (Text ends a permission or reference-format box; a footnote or a caption read in between does not.)
    boiler = null;
    // Reference lists: an entry starts "[12]" or "[Lam78]"; inside a list nothing is a heading or a byline.
    const refStart = REF_START.test(text);
    const lastBlock = blocks[blocks.length - 1];
    const inRefs = refStart || blocks.some((b) => b.type === 'h' && /^(\d+\.?\s+|[IVX]+\.\s+)?(references|bibliography|works cited|literature cited)\b/i.test(b.text))
      || (lastBlock?.type === 'p' && REF_START.test(lastBlock.text));
    const allBold = l.runs.every((r) => r.b || !r.text.trim());
    // A numbered line set wholly in italic is a heading too ("2.5.1 Address Translation Concepts"), but only past its number.
    const allItalic = l.runs.filter((r) => /[A-Za-z]/.test(r.text)).every((r) => r.i) && l.runs.some((r) => r.i);
    // The number of a heading is often set plain while its words are bold ("2.1 Relative Neighborhood Graphs").
    const wordRuns = l.runs.filter((r) => /[A-Za-z]/.test(r.text));
    const boldWords = wordRuns.length > 0 && wordRuns.every((r) => r.b);
    const letters = text.replace(/[^A-Za-z]/g, '');
    const caps = letters.length >= 4 && letters === letters.toUpperCase() && text.length < 60 && !refStart && (text.match(/,/g) ?? []).length < 2;
    const otherFont = l.font !== bodyFont && Math.abs(l.size - body) < body * 0.25;
    const gapAbove = prev ? l.y - prev.y : Infinity;
    const startsBlock = !prev || gapAbove < 0 || gapAbove > lineGap * 1.25;
    // A numbered heading is a title, not a list item that runs on into a sentence ("4. VP-tree. A general…").
    const afterNumber = text.replace(/^\S+\s/, '');
    const numbered = /^(\d+(\.\d+)*\.?|[IVX]+\.|[A-Z]\.)\s+\S/.test(text) && text.length < 90 && !/[.:]$/.test(afterNumber)
      && !/[.;]\s+[A-Za-z]/.test(afterNumber) && (allBold || boldWords || allItalic || otherFont || caps || l.size >= body * 1.05);
    // A bold line that runs to the column's edge, or breaks a word there, is a bold sentence wrapping, not a heading.
    const toEdge = l.x2 > span(l.x, l.x2)[1] - body * 2 && text.length >= 40;
    // Large type is a heading, but not a line of prose that a scan's text layer sized a little large: one that starts
    // in lower case mid-sentence, or fills the column without being much larger.
    const big = l.size >= body * 1.15 && text.length < 160 && !refStart
      && !(/^\p{Ll}/u.test(text) && text.split(/\s+/).length >= 4) && !(toEdge && l.size < body * 1.4);
    const boldLine = allBold && text.length < 80 && startsBlock && !/[,;]$/.test(text) && !/\.\s\S/.test(text) && !refStart && !toEdge && !/[a-z]-$/.test(text);
    // Under the title, before the abstract or first section: authors and affiliations, not headings. The title is
    // the first large heading on one of the first pages.
    const titleSeen = blocks.some((b) => titles.has(b));
    const beforeBody = !blocks.some((b) => b.type === 'p' || (b.type === 'h' && /^(abstract|\d|[IVX]+\.)/i.test(b.text)));
    // The title's second line continues the title.
    if (lastBlock && titles.has(lastBlock) && prev && Math.abs(prev.size - l.size) < body * 0.08 && l.y > prev.y && l.y - prev.y < l.size * 1.8) {
      lastBlock.text += ` ${text}`;
      prev = l;
      continue;
    }
    if (!front && titleSeen && beforeBody && l.y < H * 0.45 && !numbered && !/^abstract\b/i.test(text) && (big || boldLine || allBold || otherFont)
      && !/[a-z]-$/.test(text) && !(lastBlock?.type === 'byline' && lastBlock.text.length > 600)) {
      const last = blocks[blocks.length - 1];
      if (last?.type === 'byline' && prev && l.y - prev.y < l.size * 2.2) last.text += ` · ${text}`;
      else blocks.push({ type: 'byline', text });
      prev = l;
      continue;
    }
    // A heading has words: a row of numbers is a chart's axis, not a title.
    const wordy = (text.match(/\p{L}/gu) ?? []).length >= Math.max(2, text.replace(/\s/g, '').length * 0.5);
    // A run-in label opens a paragraph ("Abstract—The web today…", IEEE's bold abstract): not a heading.
    const runInLabel = /^(abstract|index terms|keywords|key words)\s*[—–:.-]+\s*\S/i.test(text) && text.length > 24;
    if (wordy && !runInLabel && (big || (!inRefs && (numbered || (caps && startsBlock && !/[.,;]$/.test(text) && !/[a-z]-$/.test(text)) || boldLine)))) {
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
      else {
        const h: Block = { type: 'h', text, level };
        if (pageNo <= 2 && l.size >= body * 1.3 && !blocks.some((b) => b.type === 'p' || b.type === 'h')) titles.add(h);
        blocks.push(h);
      }
      prev = l;
      continue;
    }
    const last = blocks[blocks.length - 1];
    const gap = prev ? l.y - prev.y : 0;
    const jumped = prev ? gap < 0 || gap > lineGap * 1.55 : true;
    // A sentence that ends before a wider gap than the line spacing ends its paragraph (half-line paragraph spacing).
    const spaced = prev ? gap < 0 || gap > lineGap * 1.3 : true;
    const indent = l.x - colLeftOf(l);
    const indented = indent > body * 0.8 && indent < body * 4;
    const shortLine = colEdges.length ? ((maxX - minX) / (colEdges.length - 1)) * 0.72 : twoCol ? W * 0.36 : W * 0.6;
    const prevShort = prev ? prev.x2 - colLeftOf(prev) < shortLine && /[.!?:]["”)]?$/.test(prev.text.trim()) : false;
    const listItem = /^([•◦▪●‣–➢✓]|\(?\d{1,2}[.)]|\([a-z]\))\s/.test(text) || refStart;
    // A run-in head: a short bold or italic phrase ending in "." or ":" that opens a paragraph ("Leader election.
    // Raft uses…"). It becomes a minor heading and the paragraph follows it.
    // A numbered run-in head may set its number plain ("2.2.1" then an italic "Data Loss During Failover").
    const numRun = /^\d+(\.\d+)+\.?$/.test(l.runs[0].text.trim()) && l.runs.length > 2 && (l.runs[1].b || l.runs[1].i);
    const runs = numRun ? [{ ...l.runs[1], text: `${l.runs[0].text.trim()} ${l.runs[1].text.trim()} ` }, ...l.runs.slice(2)] : l.runs;
    const first = runs[0], lead = first.text.trim();
    const numberedLead = /^\d+(\.\d+)+\.?\s+\S/.test(lead);
    // The head may also end at a dash that opens the text ("Decoupled Data and Metadata—Ceph maximizes…").
    const dashed = !/[.:]$/.test(lead) && /^\s*[—–]/.test(runs[1]?.text ?? '');
    const runIn = (first.b || first.i) && runs.length > 1 && lead.length >= 3 && lead.length <= 70 && lead.split(/\s+/).length <= 9
      && (/[.:]$/.test(lead) || dashed || numberedLead) && !/^(e\.g|i\.e|et al|cf|vs)\.?$/i.test(lead) && runs.slice(1).some((r) => !r.b && r.text.trim())
      && (!prev || startsBlock || /[.!?:]["”)]?$/.test(prev.text.trim()))
      // not an abbreviated journal or venue in a reference ("Comput. Syst.", "Proc. VLDB Endow.")
      && !inRefs && !/[A-Za-z]{2}\.\s/.test(lead);
    if (runIn) {
      blocks.push({ type: 'h', text: lead.replace(/[.:]$/, ''), level: 4 });
      const b: Block = { type: 'p', text: '' };
      pushRuns(b, dashed ? [{ ...runs[1], text: runs[1].text.replace(/^\s*[—–]\s*/, '') }, ...runs.slice(2)] : runs.slice(1));
      blocks.push(b);
      prev = l;
      continue;
    }
    // Author-year references hang: an entry starts at the margin after an indented line that ended one.
    const prevIndent = prev ? prev.x - colLeftOf(prev) : 0;
    const hanging = inRefs && !indented && prevIndent > body * 0.8 && prevIndent < body * 4 && /[.]["”)]?$/.test(last?.text ?? '');
    // On a first page, the classification and keyword lines after the abstract start paragraphs of their own.
    const frontLabel = pageNo <= 2 && /^(categories and subject descriptors|general terms|additional key words|key words|keywords|index terms|ccs concepts)\b/i.test(text);
    const continues = !listItem && !hanging && !frontLabel && last?.type === 'p' && !(spaced && /[.!?]["”)]?$/.test(last.text)) && !(indented && prevShort) && !(jumped && indented);
    if (continues) pushRuns(last, l.runs);
    else { const b: Block = { type: 'p', text: '' }; pushRuns(b, l.runs); blocks.push(b); }
    prev = l;
  }
  for (const r of looseFigs) if (!placed.has(r)) blocks.push({ type: 'figure', text: '', region: r });
  if (front?.notes.length) noteGroups.push(front.notes);
  for (const g of noteGroups) {
    const n: Block = { type: 'note', text: '' };
    for (const l of g) pushRuns(n, l.runs);
    // An ACM reference format split by the column break ends in the other column ("…ACM, New York, NY, USA,
    // 18 pages. https://doi.org/…"), often below a figure or a table: that paragraph joins it.
    if (/^acm reference format/i.test(n.text) && !/doi\.org|\bpages\b/i.test(n.text)) {
      const k = blocks.findIndex((b) => b.type === 'p' && b.text.length < 1500 && /\bACM, New York, NY, USA\b|\d+ pages\.\s*h?t?tps?:\/\/(dx\.)?doi\.org/.test(b.text));
      if (k >= 0) { n.text += ` ${blocks[k].text}`; blocks.splice(k, 1); }
    }
    blocks.push(n);
  }
  return blocks.filter((b) => b.type === 'figure' || b.text.trim().length > 1);
}

/**
 * True when a page's text layer is usable. Scans have none or almost none; fonts without a character map give text
 * that is not words at all ("TQmZmD'edÑ[FIHD"): most of its tokens do not look like words, numbers or acronyms.
 */
export function hasText(blocks: Block[]) {
  const all = blocks.map((b) => b.text).join(' ');
  // Little text: a scan, unless the page was read as figures with their captions.
  if (all.length <= 200) return all.trim().length > 0 && blocks.some((b) => b.region);
  const tokens = all.split(/\s+/).filter((t) => t.length >= 3);
  if (tokens.length < 40) return true;
  const wordy = tokens.filter((t) => /^[([{"'“‘]*(\p{L}\p{Ll}+([-'’]\p{L}+)*|\p{Lu}{2,}s?|\p{N}[\p{N}.,%]*)[)\]}"'”’.,;:!?]*$/u.test(t)).length;
  return wordy >= tokens.length * 0.35;
}
