/**
 * App-level status for the installed (PWA) version: a prompt when a new version is ready, a note when the device
 * is offline, and an Install button where the browser supports installing.
 */
import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { I } from './icons';

export function AppStatus() {
  // Check for a new version every hour while the app stays open.
  const { needRefresh: [needRefresh, setNeedRefresh], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, reg) { if (reg) window.setInterval(() => { reg.update().catch(() => undefined); }, 60 * 60 * 1000); },
  });
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && !navigator.onLine);
  useEffect(() => {
    const on = () => setOffline(false), off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);

  if (!needRefresh && !offline) return null;
  return (
    <div role="status" style={{
      position: 'fixed', left: '50%', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 84px)', transform: 'translateX(-50%)', zIndex: 95,
      display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderRadius: 14, maxWidth: 'calc(100vw - 24px)',
      background: 'var(--surface)', border: '1px solid var(--line-2)', boxShadow: '0 14px 36px -14px rgba(0,0,0,0.45)', fontSize: 13.5,
    }}>
      {needRefresh ? (
        <>
          <I.refresh size={16} style={{ color: 'var(--accent)', flex: 'none' }} />
          <span>A new version of Grove is ready.</span>
          <button onClick={() => updateServiceWorker(true)} style={{ border: 'none', borderRadius: 8, padding: '6px 11px', background: 'var(--accent)', color: 'var(--accent-ink)', fontWeight: 600, fontSize: 13 }}>Reload</button>
          <button aria-label="Later" onClick={() => setNeedRefresh(false)} style={{ border: 'none', background: 'none', color: 'var(--ink-3)', padding: 2 }}><I.close size={14} /></button>
        </>
      ) : (
        <span>You're offline. Papers you've opened, your library and your notes still work.</span>
      )}
    </div>
  );
}

interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> }

/** Shows an Install button when the browser offers installation (Chrome, Edge, Android); nothing otherwise. */
export function InstallButton({ style }: { style?: React.CSSProperties }) {
  const [event, setEvent] = useState<InstallEvent | null>(null);
  useEffect(() => {
    const grab = (e: Event) => { e.preventDefault(); setEvent(e as InstallEvent); };
    const done = () => setEvent(null);
    window.addEventListener('beforeinstallprompt', grab);
    window.addEventListener('appinstalled', done);
    return () => { window.removeEventListener('beforeinstallprompt', grab); window.removeEventListener('appinstalled', done); };
  }, []);
  if (!event) return null;
  return (
    <button onClick={async () => { await event.prompt(); await event.userChoice; setEvent(null); }}
      style={{ display: 'flex', alignItems: 'center', gap: 8, border: '1px solid var(--line-2)', borderRadius: 10, padding: '8px 12px', background: 'var(--surface)', color: 'var(--ink)', fontSize: 13, fontWeight: 600, cursor: 'pointer', ...style }}>
      <I.upload size={15} style={{ transform: 'rotate(180deg)' }} /> Install Grove
    </button>
  );
}
