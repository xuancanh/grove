/** Shared layout primitives + style constants (ported from design groveStyles). */
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { I } from './icons';

export const wrap: CSSProperties = {
  maxWidth: 1080,
  margin: '0 auto',
  padding: 'clamp(28px, 5vw, 64px) clamp(20px, 4vw, 48px) 120px',
};
export const card: CSSProperties = {
  padding: 24,
  borderRadius: 18,
  background: 'var(--surface)',
  border: '1px solid var(--line)',
};
export const sectionH: CSSProperties = { fontFamily: 'var(--read)', fontWeight: 400, fontSize: 22, margin: 0 };
export const shelfGrid: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 28 };
export const primaryBtn: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 8, padding: '12px 20px', borderRadius: 12,
  border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap',
};
export const secondaryBtn: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 8, padding: '12px 18px', borderRadius: 12,
  border: '1px solid var(--line-2)', background: 'transparent', color: 'var(--ink)', fontSize: 14, fontWeight: 500,
};
export const linkBtn: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, background: 'none', border: 'none',
  color: 'var(--accent)', fontSize: 13.5, fontWeight: 600, padding: 0,
};
export const chip = (on: boolean): CSSProperties => ({
  padding: '8px 15px', borderRadius: 30, minHeight: 36, whiteSpace: 'nowrap',
  border: `1px solid ${on ? 'var(--accent)' : 'var(--line-2)'}`,
  background: on ? 'var(--accent)' : 'transparent',
  color: on ? 'var(--accent-ink)' : 'var(--ink-2)', fontSize: 13, fontWeight: 500,
});
export const fieldStyle: CSSProperties = {
  width: '100%', padding: '11px 13px', borderRadius: 10, border: '1px solid var(--line-2)',
  background: 'var(--page)', color: 'var(--ink)', fontSize: 14.5, outline: 'none',
};

/**
 * Page header: eyebrow, large title, one or two lines of sub, and an optional action on the right.
 * `bar` adds the phone app bar (a compact title that appears once the large title scrolls under it), with an
 * optional back button and one action. Desktop is unchanged.
 */
export function ScreenHead({ eyebrow, title, sub, right, bar, back, barAction }: {
  eyebrow?: string; title: string; sub?: string; right?: ReactNode;
  bar?: boolean; back?: { label: string; onClick: () => void }; barAction?: ReactNode;
}) {
  return (
    <>
      {(bar || back) && <AppBar title={title} back={back} action={barAction} />}
      <div className="grove-head" style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 20, marginBottom: 30, flexWrap: 'wrap' }}>
        <div style={{ minWidth: 0 }}>
          {eyebrow && <div className="eyebrow" style={{ marginBottom: 10 }}>{eyebrow}</div>}
          <h1 style={{ fontFamily: 'var(--read)', fontWeight: 400, fontSize: 'clamp(28px, 7vw, 44px)', margin: 0, letterSpacing: '-0.015em', lineHeight: 1.05 }}>{title}</h1>
          {sub && <p style={{ fontSize: 14.5, color: 'var(--ink-2)', margin: '12px 0 0', maxWidth: 520, lineHeight: 1.5 }}>{sub}</p>}
        </div>
        {right && <div className="grove-head-right">{right}</div>}
      </div>
    </>
  );
}

/** True on phone-width screens (640px and under, the breakpoint the phone CSS uses); follows resizes. */
const PHONE_QUERY = '(max-width: 640px)';
export function useIsPhone() {
  return useSyncExternalStore(
    (cb) => { const m = window.matchMedia(PHONE_QUERY); m.addEventListener('change', cb); return () => m.removeEventListener('change', cb); },
    () => window.matchMedia(PHONE_QUERY).matches,
    () => false,
  );
}

/** True once the window has scrolled past `y` pixels. */
function useScrolledPast(y: number) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const on = () => setPast(window.scrollY > y);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [y]);
  return past;
}

/**
 * Phone app bar: sticks to the top (clearing the status bar when installed), shows `title` once the page has
 * scrolled past its large title, a back button on the left and one action on the right. Hidden on wider screens.
 * Place it first inside a page that uses `wrap` (it bleeds into the 16px phone gutters).
 */
export function AppBar({ title, back, action, threshold = 64 }: {
  title: string; back?: { label: string; onClick: () => void }; action?: ReactNode; threshold?: number;
}) {
  const scrolled = useScrolledPast(threshold);
  return (
    <div className="grove-appbar grove-chrome" data-scrolled={scrolled}>
      <div style={{ minWidth: 72, display: 'flex' }}>
        {back && (
          <button onClick={back.onClick} aria-label={`Back to ${back.label}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 2, height: 44, minWidth: 44, padding: '0 8px 0 2px', border: 'none', background: 'none', color: 'var(--accent)', fontSize: 15 }}>
            <I.back size={20} /><span style={{ whiteSpace: 'nowrap', maxWidth: 110, overflow: 'hidden', textOverflow: 'ellipsis' }}>{back.label}</span>
          </button>
        )}
      </div>
      <div className="grove-appbar-title" aria-hidden>{title}</div>
      <div style={{ minWidth: 72, display: 'flex', justifyContent: 'flex-end' }}>{action}</div>
    </div>
  );
}

/** The back link above a page title on desktop: small, quiet, chevron and label. Same everywhere. */
export function BackLink({ label, onClick, style }: { label: string; onClick: () => void; style?: CSSProperties }) {
  return (
    <button onClick={onClick} className="grove-chrome" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, border: 'none', background: 'none', color: 'var(--ink-3)', fontSize: 13, padding: '4px 0', marginBottom: 10, ...style }}>
      <I.back size={15} />{label}
    </button>
  );
}

/** An app search bar: rounded, a magnifier, and a clear button once there is text. */
export function SearchField({ value, onChange, placeholder, label, style, autoFocus }: {
  value: string; onChange: (v: string) => void; placeholder?: string; label?: string; style?: CSSProperties; autoFocus?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div style={{ position: 'relative', display: 'flex', alignItems: 'center', ...style }}>
      <I.search size={17} style={{ position: 'absolute', left: 12, color: 'var(--ink-3)', pointerEvents: 'none' }} />
      <input
        ref={input} type="search" value={value} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape' && value) { e.preventDefault(); onChange(''); } }}
        placeholder={placeholder} aria-label={label ?? placeholder} enterKeyHint="search"
        className="grove-search"
        style={{ ...fieldStyle, height: 42, padding: '0 38px', borderRadius: 12, WebkitAppearance: 'none', appearance: 'none' }}
      />
      {value && (
        <button type="button" aria-label="Clear" onClick={() => { onChange(''); input.current?.focus(); }}
          style={{ position: 'absolute', right: 3, width: 36, height: 36, border: 'none', borderRadius: 10, background: 'none', color: 'var(--ink-3)', display: 'grid', placeItems: 'center', padding: 0 }}>
          <I.close size={15} />
        </button>
      )}
    </div>
  );
}

/** A shimmering placeholder block. */
export function Skeleton({ w = '100%', h = 14, r = 8, style }: { w?: number | string; h?: number | string; r?: number; style?: CSSProperties }) {
  return <span aria-hidden className="grove-skel" style={{ width: w, height: h, borderRadius: r, ...style }} />;
}

/** Placeholder list rows (a cover or icon block, a title line and a meta line), the shape of the rows to come. */
export function SkeletonRows({ count = 5, cover = true, rowHeight = 64 }: { count?: number; cover?: boolean; rowHeight?: number }) {
  return (
    <div role="status" aria-label="Loading" style={{ display: 'grid', gap: 10 }}>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} style={{ display: 'flex', alignItems: 'center', gap: 14, minHeight: rowHeight, padding: '10px 16px', borderRadius: 14, background: 'var(--surface)', border: '1px solid var(--line)' }}>
          {cover && <Skeleton w={36} h={Math.max(40, rowHeight - 14)} r={3} style={{ flex: 'none' }} />}
          <span style={{ flex: 1, display: 'grid', gap: 8 }}>
            <Skeleton w={`${62 - (i % 3) * 12}%`} h={14} />
            <Skeleton w={`${34 + (i % 2) * 10}%`} h={11} />
          </span>
        </div>
      ))}
    </div>
  );
}

/**
 * A modal: a centred card on wider screens, a bottom sheet on phones. Escape and the backdrop close it, and focus
 * moves into it and back to where it was.
 */
export function Overlay({ children, onClose, width = 560, label }: { children: ReactNode; onClose: () => void; width?: number; label?: string }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close.current(); } };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); before?.focus?.({ preventScroll: true }); };
  }, []);
  return (
    <div
      onClick={onClose}
      className="grove-overlay"
      style={{
        position: 'fixed', inset: 0, zIndex: 80, background: 'rgba(0,0,0,0.36)',
        display: 'flex', justifyContent: 'center', alignItems: 'flex-start',
        animation: 'groveFadeIn 0.22s both', padding: 16, overscrollBehavior: 'contain',
      }}
    >
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="grove-scroll grove-overlay-panel"
        style={{
          marginTop: 'min(11vh, 86px)', width: `min(${width}px, 100%)`, maxHeight: '82vh', overflowY: 'auto', outline: 'none',
          background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 20,
          boxShadow: '0 30px 80px -30px rgba(0,0,0,0.55)', animation: 'groveScaleIn 0.26s both',
        }}
      >
        {children}
      </div>
    </div>
  );
}

export function Stat({ n, l }: { n: string | number; l: string }) {
  return (
    <div>
      <div style={{ fontFamily: 'var(--read)', fontSize: 26, lineHeight: 1 }}>{n}</div>
      <div style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 6, textTransform: 'uppercase', letterSpacing: '0.06em', fontFamily: 'var(--mono)' }}>{l}</div>
    </div>
  );
}

export function Toast({ message }: { message: string }) {
  return (
    <div role="status" className="grove-toast" style={{
      position: 'fixed', left: 0, right: 0, margin: '0 auto', width: 'fit-content', maxWidth: 'calc(100vw - 32px)', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 28px)', zIndex: 90,
      display: 'flex', alignItems: 'center', gap: 9, padding: '11px 17px', borderRadius: 30,
      background: 'var(--ink)', color: 'var(--page)', fontSize: 13.5, fontWeight: 500,
      boxShadow: '0 12px 36px -10px rgba(0,0,0,0.5)', animation: 'groveFade 0.3s both',
    }}>
      {message}
    </div>
  );
}

export function Empty({ icon, title, sub, action }: { icon?: ReactNode; title: string; sub?: string; action?: ReactNode }) {
  return (
    <div style={{ ...card, textAlign: 'center', padding: '48px 24px', color: 'var(--ink-2)' }}>
      {icon && <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 14, color: 'var(--ink-3)' }}>{icon}</div>}
      <div style={{ fontFamily: 'var(--read)', fontSize: 20, color: 'var(--ink)' }}>{title}</div>
      {sub && <div style={{ fontSize: 14, marginTop: 8, lineHeight: 1.5 }}>{sub}</div>}
      {action && <div style={{ marginTop: 18, display: 'flex', justifyContent: 'center' }}>{action}</div>}
    </div>
  );
}
