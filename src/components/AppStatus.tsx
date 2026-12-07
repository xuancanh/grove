/**
 * App-level status for the installed (PWA) version: a prompt when a new version is ready, a note when the device
 * is offline, and an Install button where the browser supports installing.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { useLocation } from 'react-router-dom';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { I } from './icons';

export function AppStatus() {
  // Check for a new version on start, whenever the app comes back to the foreground (iOS suspends installed apps
  // instead of running timers) and every hour while it stays open.
  const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) {
      if (!reg) return;
      const check = () => { if (navigator.onLine !== false) reg.update().catch(() => undefined); };
      check();
      window.setInterval(check, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
      window.addEventListener('pageshow', check);
    },
  });
  // A new version applies itself when that cannot interrupt anyone: in the first seconds after opening, while the
  // app is in the background, or outside the readers. Inside a reader the prompt waits for the reader to accept it.
  const location = useLocation();
  const reading = /^\/(paper|lib|book)\//.test(location.pathname);
  useEffect(() => {
    if (!needRefresh) return;
    const quiet = performance.now() < 8000 || document.visibilityState === 'hidden' || !reading;
    if (quiet) { updateServiceWorker(true); return; }
    const onHide = () => { if (document.visibilityState === 'hidden') updateServiceWorker(true); };
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [needRefresh, reading, updateServiceWorker]);
  const offline = useOffline();
  // The offline note can be put away; it comes back the next time the connection drops.
  const [seenAt, setSeenAt] = useState(-1);
  const offlineSeen = seenAt === offlineCount;
  const setOfflineSeen = (v: boolean) => setSeenAt(v ? offlineCount : -1);

  const showOffline = offline && !offlineSeen;
  if (!needRefresh && !showOffline) return null;
  return (
    <div role="status" className="grove-chrome" style={{
      position: 'fixed', left: 0, right: 0, margin: '0 auto', width: 'fit-content', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 76px)', zIndex: 95,
      display: 'flex', alignItems: 'center', gap: 8, padding: '6px 6px 6px 14px', borderRadius: 14, maxWidth: 'calc(100vw - 24px)',
      background: 'var(--surface)', color: 'var(--ink)', border: '1px solid var(--line-2)', boxShadow: '0 14px 36px -14px rgba(0,0,0,0.45)', fontSize: 13.5,
      animation: 'groveFade 0.3s both',
    }}>
      {needRefresh ? (
        <>
          <I.refresh size={16} style={{ color: 'var(--accent)', flex: 'none' }} />
          <span>A new version of Grove is ready.</span>
          <button onClick={() => updateServiceWorker(true)} style={{ border: 'none', borderRadius: 9, height: 34, padding: '0 13px', background: 'var(--accent)', color: 'var(--accent-ink)', fontWeight: 600, fontSize: 13, flex: 'none' }}>Reload</button>
          <button aria-label="Later" onClick={() => setNeedRefresh(false)} style={closeBtn}><I.close size={15} /></button>
        </>
      ) : (
        <>
          <span style={{ width: 8, height: 8, borderRadius: 4, background: 'var(--ink-3)', flex: 'none' }} />
          <span style={{ lineHeight: 1.4 }}>You're offline. Papers you've opened, your library and your notes still work.</span>
          <button aria-label="Dismiss" onClick={() => setOfflineSeen(true)} style={closeBtn}><I.close size={15} /></button>
        </>
      )}
    </div>
  );
}

const closeBtn: CSSProperties = { border: 'none', background: 'none', color: 'var(--ink-3)', width: 36, height: 36, borderRadius: 9, display: 'grid', placeItems: 'center', padding: 0, flex: 'none' };

/** Online state for the whole app; offlineCount ticks each time the connection drops. */
let offlineCount = 0;
function useOffline() {
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine);
  useEffect(() => {
    const on = () => setOffline(false), off = () => { offlineCount++; setOffline(true); };
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return offline;
}

interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }

/** iPhone, and iPad (which reports itself as a Mac with touch). */
const isIOS = () => typeof navigator !== 'undefined' && (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
const isInstalled = () => typeof window !== 'undefined' && (window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

/** The browser's install prompt, when it offers one (Chrome, Edge, Android). Captured once for the whole app. */
let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as InstallEvent; listeners.forEach((f) => f()); });
  window.addEventListener('appinstalled', () => { deferred = null; listeners.forEach((f) => f()); });
}
/** Whether Grove can be installed here: 'prompt' (the browser's own dialog), 'ios' (Share, then Add to Home Screen) or null. */
export function useInstall() {
  const [, bump] = useState(0);
  useEffect(() => { const f = () => bump((x) => x + 1); listeners.add(f); return () => { listeners.delete(f); }; }, []);
  const installed = isInstalled();
  const mode: 'prompt' | 'ios' | null = installed ? null : deferred ? 'prompt' : isIOS() ? 'ios' : null;
  const install = async () => { if (deferred) { await deferred.prompt(); await deferred.userChoice; deferred = null; listeners.forEach((f) => f()); } };
  return { mode, install };
}

/**
 * Install Grove: the browser's own prompt where there is one; on iPhone and iPad (Safari never offers one) a
 * short guide to Share, then Add to Home Screen. Renders nothing when installed or not installable.
 */
export function InstallButton({ style, label = 'Install Grove' }: { style?: CSSProperties; label?: string }) {
  const { mode, install } = useInstall();
  const [guide, setGuide] = useState(false);
  if (!mode) return null;
  return (
    <>
      <button onClick={() => (mode === 'prompt' ? install() : setGuide(true))}
        style={{ display: 'flex', alignItems: 'center', gap: 8, border: '1px solid var(--line-2)', borderRadius: 10, minHeight: 38, padding: '8px 12px', background: 'var(--surface)', color: 'var(--ink)', fontSize: 13, fontWeight: 600, cursor: 'pointer', ...style }}>
        <I.upload size={15} style={{ transform: 'rotate(180deg)' }} /> {label}
      </button>
      {guide && <IosGuide onClose={() => setGuide(false)} />}
    </>
  );
}

/** Safari's Share icon, drawn the way iOS draws it, so the step is easy to follow. */
const ShareIcon = () => (
  <svg width="18" height="22" viewBox="0 0 18 22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M9 1v13M5 5l4-4 4 4" /><path d="M6 8H3a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9a1 1 0 0 0-1-1h-3" />
  </svg>
);

function IosGuide({ onClose }: { onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <>
      <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.3)', zIndex: 120, animation: 'groveFadeIn 0.2s both' }} />
      <div role="dialog" aria-modal="true" aria-label="Install Grove on this device" style={{
        position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 121, background: 'var(--surface)', color: 'var(--ink)', borderRadius: '18px 18px 0 0',
        maxWidth: 560, margin: '0 auto', animation: 'groveSheetUp 0.3s cubic-bezier(0.2,0.7,0.2,1) both',
        padding: '18px 20px calc(env(safe-area-inset-bottom, 0px) + 22px)', boxShadow: '0 -12px 40px -12px rgba(0,0,0,0.4)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 10 }}>
          <span style={{ fontFamily: 'var(--read)', fontSize: 20, flex: 1 }}>Add Grove to your Home Screen</span>
          <button aria-label="Close" onClick={onClose} style={{ ...closeBtn, color: 'var(--ink-2)' }}><I.close size={17} /></button>
        </div>
        <ol style={{ margin: 0, paddingLeft: 20, fontSize: 15, lineHeight: 1.7, color: 'var(--ink)' }}>
          <li>Tap <span style={{ display: 'inline-flex', verticalAlign: 'middle', color: '#0A7AFF', margin: '0 2px' }}><ShareIcon /></span> <b>Share</b> in Safari's toolbar (at the bottom on iPhone, at the top on iPad).</li>
          <li>Scroll down and tap <b>Add to Home Screen</b>.</li>
          <li>Tap <b>Add</b>. Grove opens full screen from its icon, and the papers you've opened work offline.</li>
        </ol>
        <p style={{ fontSize: 12.5, color: 'var(--ink-3)', margin: '10px 0 0', lineHeight: 1.5 }}>In Chrome or another browser on iPhone, the same option is in its Share menu.</p>
      </div>
    </>
  );
}

const CARD_KEY = 'grove.installCard.dismissed';
/** On phones the sidebar is hidden: offer installing once, on Discover, until dismissed. */
export function InstallCard() {
  const { mode } = useInstall();
  const { pathname } = useLocation();
  const offline = useOffline();
  const [dismissed, setDismissed] = useState(() => { try { return localStorage.getItem(CARD_KEY) === '1'; } catch { return false; } });
  const phone = typeof window !== 'undefined' && window.innerWidth < 900;
  if (!mode || dismissed || !phone || offline || pathname !== '/discover') return null;
  const close = () => { setDismissed(true); try { localStorage.setItem(CARD_KEY, '1'); } catch { /* storage blocked */ } };
  return (
    <div role="note" className="grove-chrome" style={{
      position: 'fixed', left: 12, right: 12, bottom: 'calc(env(safe-area-inset-bottom, 0px) + 72px)', zIndex: 44,
      display: 'flex', alignItems: 'center', gap: 10, padding: '10px 6px 10px 12px', borderRadius: 16, color: 'var(--ink)', animation: 'groveFade 0.3s both',
      background: 'var(--surface)', border: '1px solid var(--line-2)', boxShadow: '0 14px 36px -14px rgba(0,0,0,0.45)',
    }}>
      <img src="/icons/icon-192.png" alt="" width={40} height={40} style={{ borderRadius: 10, flex: 'none' }} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 600 }}>Install Grove</div>
        <div style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.4 }}>Full screen, one tap away, and works offline.</div>
      </div>
      <InstallButton label="Install" style={{ padding: '7px 12px', background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none' }} />
      <button aria-label="Not now" onClick={close} style={closeBtn}><I.close size={15} /></button>
    </div>
  );
}
