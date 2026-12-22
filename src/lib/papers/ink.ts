/**
 * Handwriting on a page. A sketch is a run of strokes made close together in time and place; it is kept with the
 * words it was written beside, so it can be found by them later.
 *
 * Points are in page widths, both ways, so a circle stays round at any zoom. A sketch on the page measures from the
 * page's top as printed; one in opened space measures from the top of that space.
 */
export type InkTool = 'pen' | 'marker';
export type InkColour = 'ink' | 'blue' | 'red' | 'green' | 'amber';
/** Each colour on a light page and on a dark one. */
export const INK_COLOURS: Record<InkColour, { label: string; light: string; dark: string }> = {
  ink: { label: 'Black', light: '#22262b', dark: '#eceae4' },
  blue: { label: 'Blue', light: '#1f5fbf', dark: '#8db8ff' },
  red: { label: 'Red', light: '#c4352b', dark: '#ff9a8d' },
  green: { label: 'Green', light: '#2f7d43', dark: '#8fd6a0' },
  amber: { label: 'Yellow', light: '#e0a100', dark: '#ffd35c' },
};
/** Pen widths, in page widths; the highlighter is wider. */
export const INK_WIDTHS = [0.0016, 0.0028, 0.005];
export const MARKER_SCALE = 7;

export interface Stroke {
  id: string;
  tool: InkTool;
  colour: InkColour;
  /** Line width in page widths. */
  width: number;
  /** x, y, x, y… in page widths. */
  points: number[];
  /** How long it took to draw, in ms, for the replay. */
  ms: number;
}

export interface Sketch {
  id: string;
  paperId: string;
  page: number;
  /** The opened space it is in, if any. */
  gap?: string;
  strokes: Stroke[];
  /** The words beside it. */
  near: string;
  /** What the reader called it, for search. */
  label: string;
  createdAt: string;
  updatedAt: string;
}

export interface Bounds { x: number; y: number; w: number; h: number }
export function bounds(strokes: Pick<Stroke, 'points'>[]): Bounds {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const { points: p } of strokes) for (let i = 0; i + 1 < p.length; i += 2) {
    x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]);
  }
  return x0 > x1 ? { x: 0, y: 0, w: 0, h: 0 } : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

const r5 = (n: number) => Math.round(n * 1e5) / 1e5;
/** Drops points that add nothing: those closer than `gap` to the last one kept. The last point always stays. */
export function thin(points: number[], gap = 0.0008): number[] {
  const out: number[] = [];
  for (let i = 0; i + 1 < points.length; i += 2) {
    const n = out.length, last = i + 3 > points.length;
    if (n && !last && Math.hypot(points[i] - out[n - 2], points[i + 1] - out[n - 1]) < gap) continue;
    out.push(r5(points[i]), r5(points[i + 1]));
  }
  return out;
}

/** A smooth SVG path through the points (quadratic curves between midpoints), scaled by `k`. */
export function strokePath(p: number[], k = 1000): string {
  const f = (n: number) => (n * k).toFixed(1);
  if (p.length < 2) return '';
  if (p.length < 6) return `M${f(p[0])} ${f(p[1])}L${f(p[p.length - 2] + (p.length < 4 ? 0.0001 : 0))} ${f(p[p.length - 1])}`;
  let d = `M${f(p[0])} ${f(p[1])}`;
  for (let i = 2; i + 3 < p.length; i += 2) d += `Q${f(p[i])} ${f(p[i + 1])} ${f((p[i] + p[i + 2]) / 2)} ${f((p[i + 1] + p[i + 3]) / 2)}`;
  return `${d}L${f(p[p.length - 2])} ${f(p[p.length - 1])}`;
}

/** Whether the eraser at (x, y) with radius r touches a stroke. */
export function touches(s: Pick<Stroke, 'points' | 'width'>, x: number, y: number, r: number): boolean {
  const p = s.points, reach = r + s.width / 2;
  if (p.length < 4) return p.length === 2 && Math.hypot(p[0] - x, p[1] - y) <= reach;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dy = p[i + 3] - p[i + 1], len = dx * dx + dy * dy;
    const t = len ? Math.max(0, Math.min(1, ((x - p[i]) * dx + (y - p[i + 1]) * dy) / len)) : 0;
    if (Math.hypot(p[i] + t * dx - x, p[i + 1] + t * dy - y) <= reach) return true;
  }
  return false;
}

/** Strokes made within this long of each other, close together, are one sketch. */
const SAME_MS = 45_000;
const SAME_GAP = 0.09;
export function joins(s: Sketch, at: { page: number; gap?: string }, stroke: Pick<Stroke, 'points'>, now: number): boolean {
  if (s.page !== at.page || s.gap !== at.gap || now - Date.parse(s.updatedAt) > SAME_MS) return false;
  const a = bounds(s.strokes), b = bounds([stroke]);
  const dx = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w), 0), dy = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h), 0);
  return Math.hypot(dx, dy) < SAME_GAP;
}

/** When each stroke starts and how long it runs in a replay: as drawn, with long pauses cut short and a cap overall. */
export function replayPlan(strokes: Pick<Stroke, 'ms'>[], cap = 12_000): { at: number; ms: number }[] {
  const raw = strokes.map((s) => Math.min(2500, Math.max(120, s.ms)));
  const total = raw.reduce((n, m) => n + m + 90, 0);
  const k = total > cap ? cap / total : 1;
  let at = 0;
  return raw.map((ms) => { const row = { at: Math.round(at), ms: Math.round(ms * k) }; at += (ms + 90) * k; return row; });
}
