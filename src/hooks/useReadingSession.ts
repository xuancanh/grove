/** Small things every reader needs while it is open. */
import { useEffect, useRef } from 'react';
import { PALETTES, type ReadingTheme } from '../lib/reading-prefs';

const IDLE = 5 * 60_000;

/** Calls `onMinute` for each minute spent reading: the page is visible and was touched in the last few minutes. */
export function useReadingMinutes(onMinute: () => void) {
  const latest = useRef(onMinute);
  useEffect(() => { latest.current = onMinute; });
  useEffect(() => {
    let active = Date.now();
    const seen = () => { active = Date.now(); };
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove'] as const;
    events.forEach((e) => window.addEventListener(e, seen, { passive: true }));
    const t = window.setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - active < IDLE) latest.current();
    }, 60_000);
    return () => { events.forEach((e) => window.removeEventListener(e, seen)); window.clearInterval(t); };
  }, []);
}

/** Keeps a phone's screen on while someone is reading; a phone put down goes to sleep after a few minutes. */
export function useKeepAwake() {
  useEffect(() => {
    if (!('wakeLock' in navigator) || !window.matchMedia('(pointer: coarse)').matches) return;
    let lock: WakeLockSentinel | null = null;
    let idle: number | undefined;
    let live = true;
    let asking = false;
    const release = () => { lock?.release().catch(() => {}); lock = null; };
    const hold = async () => {
      window.clearTimeout(idle);
      idle = window.setTimeout(release, IDLE);
      if (asking || (lock && !lock.released) || document.visibilityState !== 'visible') return;
      asking = true;
      try { lock = await navigator.wakeLock.request('screen'); } catch { /* refused: low battery, or not allowed */ }
      asking = false;
      if (!live) release();
    };
    hold();
    window.addEventListener('pointerdown', hold, { passive: true });
    document.addEventListener('visibilitychange', hold);
    return () => {
      live = false;
      window.clearTimeout(idle);
      window.removeEventListener('pointerdown', hold);
      document.removeEventListener('visibilitychange', hold);
      release();
    };
  }, []);
}

/** The status bar and browser chrome take the page's colour. */
export function usePageColour(theme: ReadingTheme, appTheme: string) {
  useEffect(() => {
    const color = theme === 'app' ? getComputedStyle(document.querySelector('.grove-root') ?? document.body).getPropertyValue('--page').trim() : PALETTES[theme].page;
    if (!color) return;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => { m.setAttribute('content', color); });
    document.body.style.background = color;
  }, [theme, appTheme]);
}
