/** Sideways swipes with one finger, for turning pages; other drags do nothing, so the page never slides. Leaves selections, pinches and things that scroll sideways alone. */
import { useEffect, useRef, type RefObject } from 'react';

export interface Swipe {
  enabled: boolean;
  /** The page follows the finger; `null` when it lets go without turning. */
  onDrag: (dx: number | null) => void;
  onTurn: (dir: 1 | -1) => void;
}

/** Returns a check for "this tap is the end of a swipe". */
export function useSwipe(ref: RefObject<HTMLElement | null>, swipe: Swipe): () => boolean {
  const latest = useRef(swipe);
  useEffect(() => { latest.current = swipe; });
  const state = useRef({ dragging: false, endedAt: 0 });
  const { enabled } = swipe;
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let start: { x: number; y: number; t: number } | null = null;
    let dx = 0;
    // A drag that is not a turn is held for its whole length: iOS would otherwise move the page or the window.
    let held = false;
    const zoomed = () => (window.visualViewport?.scale ?? 1) > 1.01;
    const s = state.current;
    const selecting = () => window.getSelection()?.isCollapsed === false;
    const cancel = () => { if (s.dragging) latest.current.onDrag(null); start = null; s.dragging = false; };
    const down = (e: TouchEvent) => {
      held = false;
      if (e.touches.length !== 1) { cancel(); return; }
      if (selecting() || zoomed() || ownsGesture(e.target as Element, el)) return;
      start = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp };
      dx = 0;
    };
    const move = (e: TouchEvent) => {
      if (held && !selecting() && e.cancelable) e.preventDefault();
      if (!start) return;
      dx = e.touches[0].clientX - start.x;
      const dy = e.touches[0].clientY - start.y;
      if (!s.dragging) {
        if (Math.hypot(dx, dy) < 9) return;
        // A slow start is a long press (selecting words); a steep one is not a page turn.
        if (e.timeStamp - start.t > 450 || selecting()) { start = null; return; }
        if (Math.abs(dx) < Math.abs(dy) * 1.2) { start = null; held = true; if (e.cancelable) e.preventDefault(); return; }
        s.dragging = true;
      }
      if (e.cancelable) e.preventDefault();
      latest.current.onDrag(dx);
    };
    const up = (e: TouchEvent) => {
      if (!start || !s.dragging) { start = null; return; }
      const speed = Math.abs(dx) / Math.max(1, e.timeStamp - start.t);
      const turn = Math.abs(dx) > 70 || (Math.abs(dx) > 22 && speed > 0.35);
      start = null;
      s.dragging = false;
      s.endedAt = performance.now();
      if (turn) latest.current.onTurn(dx < 0 ? 1 : -1); else latest.current.onDrag(null);
    };
    el.addEventListener('touchstart', down, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', up);
    el.addEventListener('touchcancel', cancel);
    return () => {
      el.removeEventListener('touchstart', down);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', up);
      el.removeEventListener('touchcancel', cancel);
    };
  }, [ref, enabled]);
  return () => state.current.dragging || performance.now() - state.current.endedAt < 350;
}

/** A dialog, a field, or a block that scrolls sideways itself (code, a wide table) keeps the gesture. */
export function ownsGesture(target: Element, root: Element): boolean {
  if (target.closest('[role="dialog"], input, textarea, select')) return true;
  for (let n: Element | null = target; n && n !== root; n = n.parentElement) {
    if (n.scrollWidth > n.clientWidth + 4 && /(auto|scroll)/.test(getComputedStyle(n).overflowX)) return true;
  }
  return false;
}

/** Which way a tap turns the page: the left quarter back, the right third on, the middle neither. */
export const tapZone = (x: number, width: number): 1 | -1 | 0 => (x < width * 0.25 ? -1 : x > width * 0.67 ? 1 : 0);
