/**
 * Page-by-page reading for text that is laid out as one long scroll (papers as text, library articles). A turn moves the
 * scroll to the first line that did not fit; covers over the top and bottom edges hide the lines cut there, so a page
 * always starts and ends on a whole line, whatever the text holds (figures, tables, pages still being prepared).
 * The scroller itself must be `overflow: hidden` while enabled: only turns and jumps move it, never a finger or wheel.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { ownsGesture, tapZone, useSwipe } from './useSwipe';

const TOP = 16;
const BOTTOM = 40;
const ATOMIC = 'img, svg, canvas, video, math, tr, [data-page-whole]';

interface Line { top: number; bottom: number }

/** The line of text, or the whole picture or table row, that a horizontal cut at `y` would go through. */
export function lineAt(node: Node, y: number): Line | null {
  if (node.nodeType === Node.TEXT_NODE) {
    if (!(node as Text).data.trim()) return null;
    const range = document.createRange();
    range.selectNodeContents(node);
    return union([...range.getClientRects()].filter((r) => r.top < y - 1 && r.bottom > y + 1));
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return null;
  const r = (node as Element).getBoundingClientRect();
  if (r.top >= y - 1 || r.bottom <= y + 1) return null;
  if ((node as Element).matches(ATOMIC)) return { top: r.top, bottom: r.bottom };
  return union([...node.childNodes].map((c) => lineAt(c, y)).filter((l): l is Line => !!l));
}
const union = (ls: Line[]): Line | null => (ls.length ? { top: Math.min(...ls.map((l) => l.top)), bottom: Math.max(...ls.map((l) => l.bottom)) } : null);

let safeTopPx: number | null = null;
function safeTop() {
  if (safeTopPx === null) {
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top,0px)';
    document.body.append(probe);
    safeTopPx = parseFloat(getComputedStyle(probe).paddingTop) || 0;
    probe.remove();
  }
  return safeTopPx;
}

export function usePagedScroll({ scroller, content, enabled, onTurn, onEdge }: {
  scroller: RefObject<HTMLElement | null>;
  /** The element holding the text; its last child marks the end. */
  content: () => HTMLElement | null;
  enabled: boolean;
  /** Before the scroll moves. */
  onTurn: () => void;
  /** A turn past the first or last page. */
  onEdge?: (dir: 1 | -1) => void;
}) {
  const [cover, setCover] = useState({ top: 0, bottom: 0 });
  // Going back, the page ends where the one just left began, so no line shows twice.
  const pinned = useRef<{ at: number; end: number } | null>(null);
  const fns = useRef({ scroller, content, onTurn, onEdge });
  useEffect(() => { fns.current = { scroller, content, onTurn, onEdge }; });

  const frame = useCallback(() => {
    const sc = fns.current.scroller.current;
    const text = fns.current.content();
    if (!sc || !text) return null;
    const box = sc.getBoundingClientRect();
    const top = box.top + safeTop() + TOP;
    const limit = box.bottom - BOTTOM;
    const page = limit - top;
    let end = limit;
    const last = text.lastElementChild?.getBoundingClientRect().bottom ?? limit;
    const atEnd = last <= limit + 1;
    const pin = pinned.current;
    if (pin && Math.abs(pin.at - sc.scrollTop) < 2) {
      end = Math.min(limit, pin.end - sc.scrollTop + box.top);
    } else if (!atEnd) {
      const cut = lineAt(text, limit);
      if (cut && cut.top > top + page * 0.2) end = cut.top - 1;
      // A heading alone at the foot of a page goes with what it heads.
      for (const h of text.querySelectorAll('h1, h2, h3, h4, h5')) {
        const r = h.getBoundingClientRect();
        if (r.height && r.bottom <= end + 1 && r.bottom > end - 44 && r.top > top + page * 0.4) { end = r.top - 1; break; }
      }
    }
    return { sc, text, box, top, page, end, atEnd: atEnd && end >= last - 1 };
  }, []);

  const paint = useCallback(() => {
    const f = frame();
    if (!f) return;
    const next = { top: Math.ceil(f.top - f.box.top) + 1, bottom: Math.max(0, Math.floor(f.box.bottom - f.end)) };
    setCover((c) => (c.top === next.top && c.bottom === next.bottom ? c : next));
  }, [frame]);

  // Keep the covers on whole lines, and settle on a line start after a jump from elsewhere (contents, a highlight).
  useEffect(() => {
    const sc = scroller.current;
    if (!enabled || !sc) return;
    let raf = 0;
    let settle: number | undefined;
    const align = () => {
      const f = frame();
      if (!f || f.sc.scrollTop < 2) { paint(); return; }
      const cut = lineAt(f.text, f.top);
      if (cut && f.top - cut.top > 2 && f.top - cut.top < f.page * 0.3) { fns.current.onTurn(); f.sc.scrollTop -= f.top - cut.top; }
      paint();
    };
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(paint);
      window.clearTimeout(settle);
      settle = window.setTimeout(align, 180);
    };
    const ro = new ResizeObserver(() => { pinned.current = null; onScroll(); });
    ro.observe(sc);
    const text = fns.current.content();
    if (text) ro.observe(text);
    sc.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => { ro.disconnect(); sc.removeEventListener('scroll', onScroll); cancelAnimationFrame(raf); window.clearTimeout(settle); };
  }, [enabled, scroller, frame, paint]);

  const turn = useCallback((dir: 1 | -1) => {
    const f = frame();
    if (!f) return;
    const shift = (dx: number | null) => { f.text.style.transition = 'none'; f.text.style.transform = dx === null ? '' : `translateX(${dx}px)`; };
    shift(null);
    if (dir > 0 ? f.atEnd : f.sc.scrollTop <= 1) { fns.current.onEdge?.(dir); return; }
    fns.current.onTurn();
    if (dir > 0) {
      pinned.current = null;
      f.sc.scrollTop += f.end + 1 - f.top;
    } else {
      const from = f.top - f.page;
      const cut = lineAt(f.text, from);
      const start = cut && cut.bottom - from < f.page * 0.8 ? cut.bottom + 1 : from;
      const end = f.sc.scrollTop + f.top - f.box.top;
      f.sc.scrollTop += start - f.top;
      pinned.current = { at: f.sc.scrollTop, end };
    }
    paint();
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      f.text.animate([{ opacity: 0.25, transform: `translateX(${dir * 26}px)` }, { opacity: 1, transform: 'none' }], { duration: 190, easing: 'cubic-bezier(0.2,0.7,0.2,1)' });
    }
  }, [frame, paint]);

  const swiped = useSwipe(scroller, {
    enabled,
    onDrag: (dx) => {
      const el = fns.current.content();
      if (!el) return;
      el.style.transition = dx === null ? 'transform 0.2s' : 'none';
      el.style.transform = dx === null ? '' : `translateX(${dx * 0.4}px)`;
    },
    onTurn: turn,
  });

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || (e.target as Element)?.closest?.('input, textarea, select, button, [role="dialog"]')) return;
      const dir = e.key === 'ArrowRight' || e.key === 'PageDown' || (e.key === ' ' && !e.shiftKey) ? 1
        : e.key === 'ArrowLeft' || e.key === 'PageUp' || (e.key === ' ' && e.shiftKey) ? -1 : 0;
      if (dir) { e.preventDefault(); turn(dir); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [enabled, turn]);

  // A mouse wheel or trackpad turns one page per gesture; its momentum keeps sending events, so only a fresh burst counts.
  useEffect(() => {
    const sc = scroller.current;
    if (!enabled || !sc) return;
    let last = 0;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey) return;
      const sideways = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      if (sideways && ownsGesture(e.target as Element, sc)) return;
      e.preventDefault();
      const d = sideways ? e.deltaX : e.deltaY;
      const fresh = e.timeStamp - last > 320;
      last = e.timeStamp;
      if (fresh && Math.abs(d) >= 4) turn(d > 0 ? 1 : -1);
    };
    sc.addEventListener('wheel', onWheel, { passive: false });
    return () => sc.removeEventListener('wheel', onWheel);
  }, [enabled, scroller, turn]);

  const covers = (colour: string): ReactNode => enabled && (
    <>
      <div aria-hidden data-page-cover="top" style={{ position: 'absolute', top: 0, left: 0, right: 0, height: cover.top, background: colour, zIndex: 5, pointerEvents: 'none' }} />
      <div aria-hidden data-page-cover="bottom" style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: cover.bottom, background: colour, zIndex: 5, pointerEvents: 'none' }} />
    </>
  );
  return {
    covers, swiped, turn,
    /** Turns the page for a tap at the sides; false when the tap was in the middle. */
    tap: (x: number) => {
      const box = scroller.current?.getBoundingClientRect();
      const dir = enabled && box ? tapZone(x - box.left, box.width) : 0;
      if (dir) turn(dir);
      return dir !== 0;
    },
  };
}
