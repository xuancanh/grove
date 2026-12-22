/**
 * Drawing on the printed page with a pen, a finger or a mouse. A pen always draws. A finger draws until a pen has
 * been used, then scrolls (the ink bar can change that), so a hand resting on a tablet does not leave marks.
 *
 * The stroke being drawn goes straight into the page's own drawing, outside React, so it keeps up with the hand; it
 * becomes part of a sketch when the pen lifts.
 */
import { useEffect, useRef, type RefObject } from 'react';
import { INK_COLOURS, MARKER_SCALE, bounds, joins, strokePath, thin, touches, type InkColour, type InkTool, type Sketch, type Stroke } from '../../lib/papers/ink';
import { cutsOf, findCut, flatPoint, gapBox, pushed, shownHeight } from '../../lib/papers/space';
import type { Margin } from './useMargin';
import type { Gap } from '../../lib/papers/store';

export type Tool = InkTool | 'eraser' | 'space';
export interface InkSettings { tool: Tool; colour: InkColour; markerColour: InkColour; width: number; finger: boolean }

const now = () => new Date().toISOString();
const newId = () => crypto.randomUUID();
/** The least a space can be, and what a click opens, in page heights. */
export const MIN_SPACE = 0.05;
export const NEW_SPACE = 0.14;
const ERASER = 0.011;

/** The words nearest a place on screen: those it touches, else the closest line. */
export function wordsNear(page: Element, box: { left: number; top: number; right: number; bottom: number }): string {
  const spans = [...page.querySelectorAll<HTMLElement>('.textLayer span')].filter((s) => !s.querySelector(':scope > span') && !s.classList.contains('pr-cite') && s.textContent?.trim())
    .map((s) => ({ t: s.textContent!, r: s.getBoundingClientRect() }));
  const dist = (r: DOMRect) => Math.hypot(Math.max(r.left - box.right, box.left - r.right, 0), Math.max(r.top - box.bottom, box.top - r.bottom, 0) * 2);
  let hit = spans.filter((s) => dist(s.r) < 1);
  if (!hit.length) {
    let best: (typeof spans)[number] | null = null, d = Infinity;
    for (const s of spans) { const k = dist(s.r); if (k < d) { best = s; d = k; } }
    if (!best) return '';
    const mid = best.r.top + best.r.height / 2, half = page.getBoundingClientRect().left + page.getBoundingClientRect().width / 2;
    hit = spans.filter((s) => s.r.top < mid && s.r.bottom > mid && (s.r.left < half) === (best.r.left < half));
  }
  return hit.map((s) => s.t.trim()).join(' ').replace(/\s+/g, ' ').slice(0, 220);
}

/** Opens a new space at the clean row nearest a printed row (`x` says which column was meant). */
export function newGap(page: HTMLElement, paperId: string, x: number, y: number, h = NEW_SPACE): Gap {
  const canvas = page.querySelector<HTMLCanvasElement>('canvas[data-sheet]');
  let cut: { y: number; y2?: number } = { y };
  if (canvas && canvas.width > 1) {
    const w = Math.min(1000, canvas.width), k = w / canvas.width, hh = Math.round(canvas.height * k);
    const small = document.createElement('canvas');
    small.width = w; small.height = hh;
    const ctx = small.getContext('2d', { willReadFrequently: true });
    if (ctx) {
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, w, hh);
      ctx.drawImage(canvas, 0, 0, w, hh);
      try { cut = findCut(ctx.getImageData(0, 0, w, hh).data, w, hh, y, x); } catch { /* the row asked for will do */ }
    }
  }
  const r = page.getBoundingClientRect(), cuts = cutsOf(page), H = r.height / shownHeight(cuts);
  const at = x >= 0.5 ? cut.y2 ?? cut.y : cut.y;
  const line = r.top + (at + pushed(cuts, x, at - 0.001) - 0.008) * H;
  const near = wordsNear(page, { left: r.left + x * r.width - 40, right: r.left + x * r.width + 40, top: line - 4, bottom: line });
  return { id: newId(), paperId, page: +page.dataset.page!, ...cut, h, folded: false, note: '', near, createdAt: now(), updatedAt: now() };
}

export function useInk({ scroller, on, paperId, margin, settings, dark, onPen }: {
  scroller: RefObject<HTMLDivElement | null>; on: boolean; paperId: string | undefined; margin: Margin; settings: InkSettings; dark: boolean;
  /** A pen touched the page: fingers scroll from now on. */
  onPen: () => void;
}) {
  const cur = useRef({ margin, settings, dark, paperId, onPen });
  useEffect(() => { cur.current = { margin, settings, dark, paperId, onPen }; });

  useEffect(() => {
    const el = scroller.current;
    if (!el || !on) return;
    /** What the pointer that is down is doing. */
    let act: { id: number; page: HTMLElement; tool: Tool; pts: number[]; t0: number; path?: SVGPathElement; erased?: boolean; gap?: Gap; y0: number; drew?: boolean; straight?: boolean } | null = null;
    let penSeen = false;
    const before = el.style.touchAction;

    const pageUnder = (x: number, y: number) => {
      // The margins beside a page belong to it, so a note can run off its edge.
      for (const p of el.querySelectorAll<HTMLElement>('[data-page]')) { const r = p.getBoundingClientRect(); if (y >= r.top && y <= r.bottom && x > r.left - 90 && x < r.right + 90) return p; }
      return null;
    };
    const place = (page: HTMLElement, e: { clientX: number; clientY: number }) => { const r = page.getBoundingClientRect(); return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.width] as const; };
    /** Page height over width, as printed. */
    const ratioOf = (page: HTMLElement) => { const r = page.getBoundingClientRect(); return r.height / r.width / shownHeight(cutsOf(page)); };
    /** How far a sketch is moved down on the shown page, in page widths; null when its space is folded. */
    const offset = (page: HTMLElement, s: Sketch) => {
      const cuts = cutsOf(page), k = ratioOf(page);
      if (s.gap) return cuts.some((c) => c.id === s.gap) ? gapBox(cuts, s.gap).top * k : null;
      const b = bounds(s.strokes);
      return pushed(cuts, b.x + b.w / 2, (b.y + b.h / 2) / k) * k;
    };

    const erase = (page: HTMLElement, x: number, y: number) => {
      const n = +page.dataset.page!, { margin: m } = cur.current;
      for (const s of m.live.current.ink) {
        if (s.page !== n) continue;
        const d = offset(page, s);
        if (d == null) continue;
        const left = s.strokes.filter((k) => !touches(k, x, y - d, ERASER));
        if (left.length === s.strokes.length) continue;
        m.apply({ ink: { [s.id]: left.length ? { ...s, strokes: left } : null } }, act?.erased ? 'merge' : 'new');
        if (act) act.erased = true;
      }
    };

    const finish = () => {
      if (!act) return;
      const a = act;
      act = null;
      a.path?.remove();
      if (a.tool !== 'pen' && a.tool !== 'marker') return;
      const { margin: m, settings: s, paperId: pid } = cur.current;
      if (!pid || a.pts.length < 2) return;
      const cuts = cutsOf(a.page), k = ratioOf(a.page), n = +a.page.dataset.page!;
      const pts = a.straight ? [...a.pts.slice(0, 2), ...a.pts.slice(-2)] : thin(a.pts);
      const b = bounds([{ points: pts }]);
      const cx = b.x + b.w / 2, cy = (b.y + b.h / 2) / k;
      const flat = flatPoint(cuts, cx, cy);
      const down = (flat.gap ? gapBox(cuts, flat.gap).top : cy - flat.y) * k;
      const points = pts.map((v, i) => (i % 2 ? Math.round((v - down) * 1e5) / 1e5 : v));
      const marker = a.tool === 'marker';
      const stroke: Stroke = { id: newId(), tool: marker ? 'marker' : 'pen', colour: marker ? s.markerColour : s.colour, width: marker ? s.width * MARKER_SCALE : s.width, points, ms: Math.round(performance.now() - a.t0) };
      const at = { page: n, gap: flat.gap };
      const row = [...m.live.current.ink].reverse().find((x) => joins(x, at, stroke, Date.now()));
      const r = a.page.getBoundingClientRect();
      const near = flat.gap ? m.live.current.gaps.find((g) => g.id === flat.gap)?.near ?? ''
        : row?.near || wordsNear(a.page, { left: r.left + b.x * r.width, right: r.left + (b.x + b.w) * r.width, top: r.top + b.y * r.width, bottom: r.top + (b.y + b.h) * r.width });
      const sketch: Sketch = row ? { ...row, strokes: [...row.strokes, stroke], updatedAt: now() }
        : { id: newId(), paperId: pid, page: n, gap: flat.gap, strokes: [stroke], near, label: '', createdAt: now(), updatedAt: now() };
      m.apply({ ink: { [sketch.id]: sketch } });
      // The space keeps ahead of the pen: writing near its foot makes more room.
      const g = flat.gap ? m.live.current.gaps.find((x) => x.id === flat.gap) : undefined;
      if (g) {
        const foot = (bounds([stroke]).y + bounds([stroke]).h) / k, spare = Math.abs((g.y2 ?? g.y) - g.y);
        if (foot > g.h - spare - 0.035) m.apply({ gaps: { [g.id]: { ...g, h: Math.min(6, foot + spare + 0.1), updatedAt: now() } } }, 'merge');
      }
    };

    const cancel = () => { act?.path?.remove(); act = null; };

    const down = (e: PointerEvent) => {
      if (e.button > 0 || (e.target as Element).closest('[data-gap-ui], [data-popover], button, a')) return;
      if (e.pointerType === 'pen' && !penSeen) { penSeen = true; cur.current.onPen(); }
      if (e.pointerType === 'touch') {
        if (act) { if (!act.drew) cancel(); return; }
        if (!cur.current.settings.finger || !e.isPrimary) return;
      }
      const page = pageUnder(e.clientX, e.clientY);
      if (!page) return;
      cancel();
      e.preventDefault();
      const { settings: s, margin: m, paperId: pid, dark: night } = cur.current;
      // The far end of many pens is an eraser (button 32 while it is down).
      const tool: Tool = e.buttons & 32 ? 'eraser' : s.tool;
      const [x, y] = place(page, e);
      act = { id: e.pointerId, page, tool, pts: [x, y], t0: performance.now(), y0: e.clientY };
      if (tool === 'eraser') { erase(page, x, y); return; }
      if (tool === 'space') {
        if (x < 0 || x > 1 || !pid) { cancel(); return; }
        const at = flatPoint(cutsOf(page), x, y / ratioOf(page));
        if (at.gap) { cancel(); return; }
        act.gap = newGap(page, pid, x, at.y);
        m.apply({ gaps: { [act.gap.id]: act.gap } });
        return;
      }
      const live = page.querySelector<SVGSVGElement>('svg[data-live]');
      if (!live) return;
      const marker = tool === 'marker';
      const c = INK_COLOURS[marker ? s.markerColour : s.colour];
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      for (const [k, v] of Object.entries({ fill: 'none', stroke: night ? c.dark : c.light, 'stroke-width': String(s.width * (marker ? MARKER_SCALE : 1) * 1000), 'stroke-linecap': 'round', 'stroke-linejoin': 'round', opacity: marker ? '0.4' : '1' })) path.setAttribute(k, v);
      path.setAttribute('d', strokePath(act.pts));
      live.append(path);
      act.path = path;
    };
    const move = (e: PointerEvent) => {
      if (!act || e.pointerId !== act.id) return;
      e.preventDefault();
      if (act.tool === 'space') {
        // Dragging on from the click sets how much opens.
        const dy = e.clientY - act.y0, H = act.page.getBoundingClientRect().height / shownHeight(cutsOf(act.page));
        const g = cur.current.margin.live.current.gaps.find((k) => k.id === act!.gap?.id);
        if (g && dy > 12) cur.current.margin.apply({ gaps: { [g.id]: { ...g, h: Math.max(MIN_SPACE, dy / H) } } }, 'merge');
        return;
      }
      const evs = e.getCoalescedEvents?.() ?? [];
      for (const k of evs.length ? evs : [e]) {
        const [x, y] = place(act.page, k);
        if (act.tool === 'eraser') erase(act.page, x, y); else act.pts.push(x, y);
      }
      if (act.pts.length > 12) act.drew = true;
      act.straight = e.shiftKey;
      act.path?.setAttribute('d', strokePath(act.straight ? [...act.pts.slice(0, 2), ...act.pts.slice(-2)] : act.pts));
    };
    const up = (e: PointerEvent) => { if (act && e.pointerId === act.id) finish(); };
    const lost = (e: PointerEvent) => { if (act && e.pointerId === act.id) { if (act.drew) finish(); else cancel(); } };
    // Keeps a drawing finger or pen from scrolling the page. `act` is set by the pointerdown that comes first.
    const touch = (e: TouchEvent) => {
      if (e.touches.length > 1) { if (!act?.drew) cancel(); return; }
      if (act) e.preventDefault();
    };
    // Where a pen can hover, scrolling by pen is turned off before it lands.
    const hover = (e: PointerEvent) => { el.style.touchAction = e.pointerType === 'pen' ? 'none' : before; };
    const noDrag = (e: Event) => { if (act) e.preventDefault(); };

    el.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', lost);
    el.addEventListener('touchstart', touch, { passive: false });
    el.addEventListener('touchmove', touch, { passive: false });
    el.addEventListener('pointerover', hover);
    el.addEventListener('mousedown', noDrag);
    return () => {
      finish();
      el.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', lost);
      el.removeEventListener('touchstart', touch);
      el.removeEventListener('touchmove', touch);
      el.removeEventListener('pointerover', hover);
      el.removeEventListener('mousedown', noDrag);
      el.style.touchAction = before;
    };
  }, [scroller, on]);
}
