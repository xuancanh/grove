/**
 * Blank space opened inside a printed page (the endless margin): where the page is cut, and how places on the page
 * as printed map to places on the page as shown.
 *
 * Everything the reader stores (highlights, headings, ink) is a fraction of the page as printed. Opening space pushes
 * what is below the cut down, so anything that draws or measures on a page goes through `shownY` and `flatPoint`.
 * Lengths are in page heights: a gap of 0.2 is a fifth of the printed page, at any zoom.
 *
 * A page set in two columns is cut in each half at its own row, because the lines of the two columns rarely line up.
 */
export interface Cut {
  id: string;
  /** The row the left half is cut at, and the right half when it differs (page fractions). */
  y: number;
  y2?: number;
  /** How much space is open, in page heights. */
  h: number;
}

export const cutAt = (c: Pick<Cut, 'y' | 'y2'>, x: number) => (x >= 0.5 ? c.y2 ?? c.y : c.y);
const inOrder = (cuts: Cut[], x: number) => (cuts.length < 2 ? cuts : [...cuts].sort((a, b) => cutAt(a, x) - cutAt(b, x)));

/** How far a place on the printed page has been pushed down. */
export function pushed(cuts: Cut[], x: number, y: number): number {
  let d = 0;
  for (const c of cuts) if (cutAt(c, x) <= y) d += c.h;
  return d;
}
export const shownY = (cuts: Cut[], x: number, y: number) => y + pushed(cuts, x, y);
/** The shown page's height, in printed page heights. */
export const shownHeight = (cuts: Cut[]) => cuts.reduce((n, c) => n + c.h, 1);

/** Where a gap starts on the shown page (its lower edge in the two halves), and how much of it is clear across. */
export function gapBox(cuts: Cut[], id: string): { top: number; height: number } {
  const c = cuts.find((k) => k.id === id);
  if (!c) return { top: 0, height: 0 };
  // The cut itself pushes what sits on its row, so take its own space back off.
  const tops = [0, 0.5].map((x) => cutAt(c, x) + pushed(cuts, x, cutAt(c, x)) - c.h);
  return { top: Math.max(...tops), height: Math.max(0, c.h - Math.abs(tops[0] - tops[1])) };
}

/** A shown place as one on the printed page, or inside a gap (`gap`, and how far below its top). */
export function flatPoint(cuts: Cut[], x: number, shown: number): { y: number; gap?: string; by?: number } {
  let acc = 0;
  for (const c of inOrder(cuts, x)) {
    const top = cutAt(c, x) + acc;
    if (shown < top) break;
    if (shown < top + c.h) return { y: cutAt(c, x), gap: c.id, by: shown - gapBox(cuts, c.id).top };
    acc += c.h;
  }
  return { y: shown - acc };
}

/**
 * The pieces a page is cut into: for each, the rows it covers in the left and right halves and how far each half is
 * pushed down.
 */
export function pieces(cuts: Cut[]): { from: [number, number]; to: [number, number]; push: [number, number] }[] {
  const L = inOrder(cuts, 0).map((c) => ({ y: cutAt(c, 0), h: c.h })), R = inOrder(cuts, 1).map((c) => ({ y: cutAt(c, 1), h: c.h }));
  const out: { from: [number, number]; to: [number, number]; push: [number, number] }[] = [];
  let l = 0, r = 0;
  for (let i = 0; i <= cuts.length; i++) {
    out.push({ from: [i ? L[i - 1].y : 0, i ? R[i - 1].y : 0], to: [L[i]?.y ?? 1, R[i]?.y ?? 1], push: [l, r] });
    l += L[i]?.h ?? 0; r += R[i]?.h ?? 0;
  }
  return out;
}

// ── where to cut ──

/** The emptiest row near `target`: the middle of the nearest run of blank rows, else the row with least ink. */
export function cleanRow(ink: ArrayLike<number>, target: number, reach: number): number {
  const lo = Math.max(1, Math.round(target - reach)), hi = Math.min(ink.length - 2, Math.round(target + reach));
  let best = -1, bestDist = Infinity;
  for (let i = lo; i <= hi; i++) {
    if (ink[i] > 0) continue;
    let j = i;
    while (j + 1 < ink.length && ink[j + 1] === 0) j++;
    let a = i;
    while (a > 0 && ink[a - 1] === 0) a--;
    // Inside a wide blank band the target itself will do; between two lines, the middle of the gap.
    const at = j - a > reach ? Math.min(Math.max(target, a + 2), j - 2) : (a + j) / 2;
    const d = Math.abs(at - target);
    if (d < bestDist) { best = at; bestDist = d; }
    i = j;
  }
  if (best >= 0) return best;
  let least = Infinity;
  for (let i = lo; i <= hi; i++) if (ink[i] < least || (ink[i] === least && Math.abs(i - target) < Math.abs(best - target))) { least = ink[i]; best = i; }
  return best < 0 ? target : best;
}

/**
 * Where to open space nearest a row of a drawn page, from its pixels (RGBA, w by h). `y` and the answer are page
 * fractions. Two columns are recognised by the blank strip between them around that row.
 */
export function findCut(px: Uint8ClampedArray, w: number, h: number, y: number, side: number): { y: number; y2?: number } {
  const dark = (i: number) => px[i] + px[i + 1] + px[i + 2] < 600 && px[i + 3] > 100;
  const target = y * h, reach = Math.max(4, h * 0.022);
  const lo = Math.max(0, Math.floor(target - reach * 3)), hi = Math.min(h - 1, Math.ceil(target + reach * 3));
  const left = new Uint32Array(h), right = new Uint32Array(h);
  let gutter = 0, l = 0, r = 0;
  for (let row = lo; row <= hi; row++) {
    for (let x = 0; x < w; x++) {
      if (!dark((row * w + x) * 4)) continue;
      if (x < w / 2) { left[row]++; l++; } else { right[row]++; r++; }
      if (Math.abs(x - w / 2) < w * 0.008) gutter++;
    }
  }
  const two = gutter === 0 && l > 0 && r > 0;
  if (!two) {
    const both = left.map((v, i) => v + right[i]);
    return { y: cleanRow(both.subarray(0), target, reach) / h };
  }
  const near = side >= 0.5 ? right : left, far = side >= 0.5 ? left : right;
  const a = cleanRow(near, target, reach);
  const b = cleanRow(far, a, reach);
  const [yl, yr] = side >= 0.5 ? [b, a] : [a, b];
  return Math.abs(yl - yr) < 1 ? { y: yl / h } : { y: yl / h, y2: yr / h };
}

// ── the cuts on each page box ──

const boxes = new WeakMap<Element, Cut[]>();
const NONE: Cut[] = [];
export const setCuts = (page: Element, cuts: Cut[]) => { if (cuts.length) boxes.set(page, cuts); else boxes.delete(page); };
export const cutsOf = (page: Element): Cut[] => boxes.get(page) ?? NONE;

/** The printed page place under a point on screen (and the gap it falls in, if any). */
export function pagePoint(page: Element, clientX: number, clientY: number): { x: number; y: number; gap?: string; by?: number } {
  const r = page.getBoundingClientRect(), cuts = cutsOf(page);
  const x = (clientX - r.left) / Math.max(1, r.width);
  return { x, ...flatPoint(cuts, x, ((clientY - r.top) / Math.max(1, r.height)) * shownHeight(cuts)) };
}

/** How far down its box a printed place is shown, as a fraction of the box. */
export const boxFraction = (page: Element, y: number, x = 0.25) => shownY(cutsOf(page), x, y) / shownHeight(cutsOf(page));

type Box = { left: number; top: number; width: number; height: number };
/** Screen rectangles as they would be with every gap closed, and the page's own box closed up to match. */
export function closeUp(page: Element, rects: Box[]): { rects: Box[]; box: Box } {
  const r = page.getBoundingClientRect(), cuts = cutsOf(page);
  if (!cuts.length) return { rects, box: r };
  const H = r.height / shownHeight(cuts);
  return {
    box: { left: r.left, top: r.top, width: r.width, height: H },
    rects: rects.map((q) => {
      const x = (q.left + q.width / 2 - r.left) / r.width, mid = (q.top + q.height / 2 - r.top) / H;
      return { left: q.left, width: q.width, height: q.height, top: r.top + flatPoint(cuts, x, mid).y * H - q.height / 2 };
    }),
  };
}
