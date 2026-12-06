/**
 * Pinch to zoom inside the reader, the way native readers do it: two fingers scale the content around their
 * midpoint (a CSS transform while the fingers move, so it stays smooth), and on release the zoom is committed once,
 * the content re-renders at the new size, and the scroll position is restored so the spot under the fingers stays
 * under them. Double-tap toggles between fit and 2× (printed pages only). A trackpad pinch (ctrl + wheel) does the
 * same on laptops. The browser's own page zoom is suppressed inside the reader so the toolbar stays put.
 */
import { useEffect, useRef } from 'react';

export interface PinchOptions {
  /** The scroll container that receives the gestures. */
  scroller: React.RefObject<HTMLDivElement | null>;
  /** The element to scale visually during the gesture (the pages, or the text column). */
  target: () => HTMLElement | null;
  zoom: number;
  min: number;
  max: number;
  /** Commit a new zoom. `anchor` is the gesture's midpoint in the scroller's viewport. */
  onZoom: (zoom: number, anchor: { x: number; y: number }) => void;
  /** Double-tap toggles between 1 and this zoom (omit to leave double-tap to the browser, e.g. word selection). */
  doubleTapZoom?: number;
  enabled: boolean;
}

const dist = (a: Touch, b: Touch) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);

export function usePinchZoom({ scroller, target, zoom, min, max, onZoom, doubleTapZoom, enabled }: PinchOptions) {
  // The latest values, read by listeners that are attached once.
  const live = useRef({ zoom, min, max, onZoom, target, doubleTapZoom, enabled });
  useEffect(() => { live.current = { zoom, min, max, onZoom, target, doubleTapZoom, enabled }; });

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    let pinch: { d0: number; scale: number; mx: number; my: number; node: HTMLElement } | null = null;
    // pdf.js moves its text-layer helper while a selection changes; a touch that landed on it loses its end
    // event. So a pinch also commits once the fingers have been still briefly, and a pinch that carries on after
    // that simply starts again.
    let settle: number | undefined;
    const begin = (e: TouchEvent) => {
      const node = live.current.target();
      if (!node) return false;
      const [a, b] = [e.touches[0], e.touches[1]];
      pinch = { d0: dist(a, b) || 1, scale: 1, mx: (a.clientX + b.clientX) / 2, my: (a.clientY + b.clientY) / 2, node };
      return true;
    };
    const commit = () => {
      window.clearTimeout(settle);
      if (!pinch) return;
      const p = pinch;
      pinch = null;
      finish(p.node, p.scale, p.mx, p.my);
    };
    let lastTap = { t: 0, x: 0, y: 0 };
    let wheelTimer: number | undefined;
    let wheelScale = 1;
    let wheelAt = { x: 0, y: 0 };

    const clampScale = (s: number) => {
      const { zoom: z, min: lo, max: hi } = live.current;
      return Math.min(hi / z, Math.max(lo / z, s));
    };
    /** Scale the target visually around a viewport point, without re-rendering anything. */
    const preview = (node: HTMLElement, scale: number, x: number, y: number) => {
      const box = node.getBoundingClientRect();
      node.style.transformOrigin = `${x - box.left}px ${y - box.top}px`;
      node.style.transform = `scale(${scale})`;
      node.style.willChange = 'transform';
    };
    const finish = (node: HTMLElement, scale: number, x: number, y: number) => {
      node.style.transform = '';
      node.style.willChange = '';
      const r = el.getBoundingClientRect();
      const next = +(live.current.zoom * scale).toFixed(2);
      if (Math.abs(next - live.current.zoom) > 0.01) live.current.onZoom(next, { x: x - r.left, y: y - r.top });
    };

    const onStart = (e: TouchEvent) => {
      if (!live.current.enabled) return;
      if (e.touches.length === 2) {
        if (begin(e)) { e.preventDefault(); window.getSelection()?.removeAllRanges(); }
        return;
      }
      // Double-tap: two quick taps close together.
      if (e.touches.length === 1 && live.current.doubleTapZoom) {
        const t = e.touches[0], now = Date.now();
        if (now - lastTap.t < 300 && Math.hypot(t.clientX - lastTap.x, t.clientY - lastTap.y) < 30) {
          e.preventDefault();
          const r = el.getBoundingClientRect();
          const { zoom: z, doubleTapZoom: dz } = live.current;
          live.current.onZoom(z > 1.05 ? 1 : dz!, { x: t.clientX - r.left, y: t.clientY - r.top });
          lastTap = { t: 0, x: 0, y: 0 };
        } else lastTap = { t: now, x: t.clientX, y: t.clientY };
      }
    };
    const onMove = (e: TouchEvent) => {
      if (e.touches.length < 2 || !live.current.enabled) return;
      if (!pinch && !(el.contains(e.target as Node) && begin(e))) return;
      e.preventDefault();
      const [a, b] = [e.touches[0], e.touches[1]];
      pinch!.scale = clampScale(dist(a, b) / pinch!.d0);
      preview(pinch!.node, pinch!.scale, pinch!.mx, pinch!.my);
      window.clearTimeout(settle);
      settle = window.setTimeout(commit, 400);
    };
    const onEnd = (e: TouchEvent) => { if (pinch && e.touches.length < 2) commit(); };
    // iOS Safari zooms the page on its own gesture events unless they are cancelled.
    const stopGesture = (e: Event) => { if (live.current.enabled) e.preventDefault(); };
    // Trackpad pinch arrives as ctrl + wheel: preview while it moves, commit when it pauses.
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey || !live.current.enabled) return;
      const node = live.current.target();
      if (!node) return;
      e.preventDefault();
      wheelScale = clampScale(wheelScale * Math.exp(-e.deltaY / 120));
      wheelAt = { x: e.clientX, y: e.clientY };
      preview(node, wheelScale, wheelAt.x, wheelAt.y);
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(() => { finish(node, wheelScale, wheelAt.x, wheelAt.y); wheelScale = 1; }, 180);
    };

    // Moves and ends are watched on the document: a touch that starts on the PDF text layer keeps its original
    // target, and pdf.js may move that element mid-gesture, so those events would never bubble to the reader.
    el.addEventListener('touchstart', onStart, { passive: false });
    document.addEventListener('touchmove', onMove, { passive: false });
    document.addEventListener('touchend', onEnd);
    document.addEventListener('touchcancel', onEnd);
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', stopGesture);
    el.addEventListener('gesturechange', stopGesture);
    return () => {
      el.removeEventListener('touchstart', onStart);
      document.removeEventListener('touchmove', onMove);
      document.removeEventListener('touchend', onEnd);
      document.removeEventListener('touchcancel', onEnd);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('gesturestart', stopGesture);
      el.removeEventListener('gesturechange', stopGesture);
      window.clearTimeout(wheelTimer);
      window.clearTimeout(settle);
    };
  }, [scroller]);
}
