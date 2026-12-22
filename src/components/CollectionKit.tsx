/**
 * The building blocks every list screen in Discover shares (the six collection pages, your own collections, the
 * glossary): an app-style header with a compact sticky top bar on phones, a search bar, chip rails, result rows that
 * collapse their actions into a bottom sheet on phones, skeleton rows, error and empty states, and "load more".
 *
 * Styles that need media queries or :active live in one <style> block (KIT_CSS), scoped by `gk-` class names.
 */
import { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { I } from './icons';
import { BackLink, ScreenHead, card, useIsPhone, wrap } from './ui';
import { CollectPanel } from './AddToList';
import type { ListItem } from '../lib/papers/store';

export { useIsPhone };

const KIT_CSS = `
.gk-row-meta { -webkit-user-select: none; user-select: none; }
.gk-chip:hover:not([aria-pressed="true"]) { border-color: var(--ink-3) !important; }

.gk-search { position: relative; display: flex; align-items: center; }
.gk-search input { width: 100%; height: 42px; padding: 0 38px 0 38px; border-radius: 12px; border: 1px solid var(--line-2);
  background: var(--page); color: var(--ink); font-size: 14.5px; outline: none; -webkit-appearance: none; appearance: none; }
.gk-search input:focus { border-color: var(--accent); }
.gk-select { height: 42px; padding: 0 30px 0 12px; border-radius: 12px; border: 1px solid var(--line-2); background-color: var(--page);
  color: var(--ink); font-size: 14px; outline: none; min-width: 0; max-width: 100%; -webkit-appearance: none; appearance: none;
  background-image: linear-gradient(45deg, transparent 50%, var(--ink-3) 50%), linear-gradient(135deg, var(--ink-3) 50%, transparent 50%);
  background-position: calc(100% - 17px) 18px, calc(100% - 12px) 18px; background-size: 5px 5px; background-repeat: no-repeat; }
.gk-select:focus { border-color: var(--accent); }


.gk-row { display: flex; align-items: center; gap: 12px; padding: 0 12px 0 0; min-height: 64px; }
.gk-row + .gk-details, .gk-item { border-top: 1px solid var(--line); }
.gk-list > .gk-item:first-child, .gk-list > :first-child > .gk-item:first-child { border-top: none; }
.gk-row-main { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; align-self: stretch; padding: 10px 0 10px 16px;
  border: none; background: none; color: inherit; text-align: left; font: inherit; cursor: pointer; transition: background .15s; }
.gk-row-main:hover { background: color-mix(in srgb, var(--surface-2) 55%, transparent); }
.gk-row-main:active { background: var(--surface-2); }
.gk-row-title { font-family: var(--read); font-size: 16px; line-height: 1.3; color: var(--ink);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.gk-row-meta { font-size: 12.5px; color: var(--ink-3); margin-top: 3px; display: flex; align-items: center; gap: 6px; min-width: 0; }
.gk-row-meta > .gk-meta-text { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.gk-actions { display: flex; align-items: center; gap: 6px; flex: none; }
.gk-more { display: none !important; }
.gk-chev { color: var(--ink-3); flex: none; transition: transform .15s; }

/* The sidebar can leave a tablet with less room for book titles than a phone in landscape. */
.gk-list-responsive { container: gk-results / inline-size; }
@container gk-results (max-width: 740px) {
  .gk-actions > :not(.gk-keep) { display: none !important; }
  .gk-actions > .gk-more { display: inline-flex !important; }
}

.gk-sheet-backdrop { position: fixed; inset: 0; z-index: 120; background: rgba(0,0,0,0.36); animation: groveFadeIn .2s both; }
.gk-sheet { position: fixed; z-index: 121; background: var(--surface); color: var(--ink); border: 1px solid var(--line);
  box-shadow: 0 24px 60px -24px rgba(0,0,0,0.55); display: flex; flex-direction: column; overscroll-behavior: contain;
  left: 50%; top: min(14vh, 120px); transform: translateX(-50%); width: min(440px, calc(100vw - 32px)); max-height: 76vh;
  border-radius: 18px; animation: groveScaleIn .2s both; }
.gk-sheet-body { overflow-y: auto; overscroll-behavior: contain; padding: 0 8px 10px; }
.gk-sheet-handle { display: none; }
.gk-sheet-item { display: flex; align-items: center; gap: 12px; width: 100%; min-height: 46px; padding: 0 12px; border: none;
  background: none; color: var(--ink); font-size: 15px; text-align: left; border-radius: 10px; text-decoration: none; cursor: pointer; }
.gk-sheet-item:hover { background: var(--surface-2); }
.gk-sheet-item:active { background: var(--line); }

@media (max-width: 640px) {
  .gk-page { padding-bottom: calc(96px + env(safe-area-inset-bottom)) !important; }
  .gk-desk { display: none !important; }
  .gk-page > .grove-head { margin-bottom: 16px !important; }
  .gk-page > .grove-head p { font-size: 13.5px !important; margin-top: 8px !important;
    display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
  .gk-page > .grove-head .grove-head-right { display: none !important; }
  .gk-sheet input, .gk-sheet select, .gk-sheet textarea { font-size: 16px !important; }
  .gk-chip { min-height: 36px; }
  .gk-list { margin: 0 -16px; border-radius: 0 !important; border-left: none !important; border-right: none !important; }
  .gk-row { padding-right: 4px; min-height: 68px; }
  .gk-row-main { padding-left: 16px; }
  .gk-actions > :not(.gk-keep) { display: none !important; }
  .gk-actions > .gk-keep.gk-primary { height: 34px; padding: 0 12px !important; min-width: 0 !important; }
  .gk-actions > .gk-keep.gk-primary svg { display: none; }
  .gk-more { display: inline-flex !important; }
  .gk-chev { display: none !important; }
  .gk-search { flex: 1 1 160px !important; max-width: none !important; }
  .gk-sheet { left: 0; right: 0; top: auto; bottom: 0; transform: none; width: auto; max-height: 86dvh; border-radius: 18px 18px 0 0;
    border-bottom: none; padding-bottom: env(safe-area-inset-bottom); animation: groveSheetUp .26s cubic-bezier(.2,.7,.2,1) both; }
  .gk-sheet-handle { display: block; width: 38px; height: 5px; border-radius: 3px; background: var(--line-2); margin: 8px auto 2px; }
  .gk-sheet-item { min-height: 50px; font-size: 16px; }
  .gk-ui ::-webkit-scrollbar { display: none; }
  .gk-sheet-body::-webkit-scrollbar { display: none; }
}
@media (min-width: 641px) { .gk-phone { display: none !important; } }
@media (prefers-reduced-motion: reduce) {
  .gk-sheet, .gk-sheet-backdrop { animation: none !important; }
  .gk-row-main { transition: none !important; }
}
`;

/** Rendered once per screen; identical style blocks from several mounts are harmless. */
export function KitStyle() {
  return <style>{KIT_CSS}</style>;
}

/** The page frame every list screen uses: same width and gutters, phone padding that clears the bottom tabs. */
export function ListPage({ children, width = 1240 }: { children: ReactNode; width?: number }) {
  return (
    <div className="grove-enter grove-page gk-ui gk-page" style={{ ...wrap, maxWidth: width, paddingTop: 'clamp(22px, 4vw, 40px)' }}>
      <KitStyle />
      {children}
    </div>
  );
}

/**
 * Header: on desktop a small back link above the ScreenHead; on phones the shared app bar (back, the title once the
 * large title has scrolled under it, one action) above a smaller large title.
 */
export function ListHeader({ back, eyebrow, title, sub, right, phoneAction, source }: {
  back?: { label: string; to: string };
  eyebrow?: string; title: string; sub?: string;
  right?: ReactNode; phoneAction?: ReactNode;
  source?: { label: string; url: string };
}) {
  const navigate = useNavigate();
  const sourceLink = source && (
    <a href={source.url} target="_blank" rel="noreferrer" className="press"
      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 36, fontSize: 12.5, color: 'var(--ink-3)', textDecoration: 'none', whiteSpace: 'nowrap' }}>
      {source.label} <span aria-hidden>↗</span>
    </a>
  );
  const goBack = back ? { label: back.label, onClick: () => navigate(back.to) } : undefined;
  return (
    <>
      {back && <span className="gk-desk"><BackLink label={back.label} onClick={goBack!.onClick} style={{ marginBottom: 6 }} /></span>}
      <ScreenHead bar back={goBack} barAction={phoneAction} eyebrow={eyebrow} title={title} sub={sub}
        right={(right || sourceLink) ? <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', justifyContent: 'flex-end' }}>{sourceLink}{right}</div> : undefined} />
      {source && <div className="gk-phone" style={{ marginTop: -14, marginBottom: 6 }}>{sourceLink}</div>}
    </>
  );
}

/** An icon-only button for top bars and rows: 40x40 tap target, label for screen readers. */
export function IconButton({ label, onClick, children, style, className = '' }: { label: string; onClick: () => void; children: ReactNode; style?: CSSProperties; className?: string }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className={`press ${className}`}
      style={{ width: 40, height: 40, flex: 'none', display: 'inline-grid', placeItems: 'center', border: 'none', borderRadius: 11, background: 'transparent', color: 'var(--ink-2)', padding: 0, ...style }}>
      {children}
    </button>
  );
}

/** App-style search bar: rounded, leading icon, clear button, 16px text on phones so iOS does not zoom. */
export function SearchBar({ value, onChange, onSubmit, placeholder, label, style }: {
  value: string; onChange: (v: string) => void; onSubmit?: (v: string) => void; placeholder: string; label: string; style?: CSSProperties;
}) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <form role="search" className="gk-search" style={{ flex: '1 1 320px', maxWidth: 520, ...style }}
      onSubmit={(e) => { e.preventDefault(); input.current?.blur(); onSubmit?.(value); }}>
      <I.search size={17} style={{ position: 'absolute', left: 13, color: 'var(--ink-3)', pointerEvents: 'none' }} />
      <input ref={input} type="search" className="grove-search" enterKeyHint="search" autoComplete="off" spellCheck={false} aria-label={label}
        placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape' && value) { e.preventDefault(); onChange(''); } }} />
      {value && (
        <button type="button" aria-label="Clear search" className="press" onClick={() => { onChange(''); input.current?.focus(); }}
          style={{ position: 'absolute', right: 4, width: 36, height: 36, border: 'none', background: 'none', color: 'var(--ink-3)', display: 'grid', placeItems: 'center', padding: 0, borderRadius: 10 }}>
          <span style={{ width: 18, height: 18, borderRadius: 9, background: 'var(--ink-3)', color: 'var(--page)', display: 'grid', placeItems: 'center' }}><I.close size={11} /></span>
        </button>
      )}
    </form>
  );
}

/** The row of controls under a header: search first, then selects or buttons. */
export function Toolbar({ children }: { children: ReactNode }) {
  return <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>{children}</div>;
}

/** Chips wrap on desktop and become one horizontally scrolling rail on phones. */
export function ChipRail({ children, label, style }: { children: ReactNode; label: string; style?: CSSProperties }) {
  // Phones scroll the row sideways: start with the chosen chip in view, also when it came from a link.
  const row = useCallback((el: HTMLDivElement | null) => {
    const chosen = el?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (el && chosen && el.scrollWidth > el.clientWidth) el.scrollLeft = chosen.offsetLeft - el.offsetLeft - (el.clientWidth - chosen.offsetWidth) / 2;
  }, []);
  return <div ref={row} className="grove-chiprow" role="group" aria-label={label} style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 12, ...style }}>{children}</div>;
}

export function Chip({ on, onClick, count, children, title }: { on: boolean; onClick: () => void; count?: number; children: ReactNode; title?: string }) {
  return (
    <button type="button" className="gk-chip press" aria-pressed={on} onClick={onClick} title={title}
      style={{
        padding: '6px 13px', borderRadius: 30, fontSize: 12.5, fontWeight: 500, whiteSpace: 'nowrap',
        border: `1px solid ${on ? 'var(--accent)' : 'var(--line-2)'}`, background: on ? 'var(--accent)' : 'transparent',
        color: on ? 'var(--accent-ink)' : 'var(--ink-2)', display: 'inline-flex', alignItems: 'center', gap: 5,
      }}>
      {children}{count !== undefined && <span style={{ opacity: 0.7 }}>{count}</span>}
    </button>
  );
}

export function SelectField({ label, value, onChange, children, style, className = '' }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode; style?: CSSProperties; className?: string }) {
  return <select aria-label={label} className={`gk-select ${className}`} value={value} onChange={(e) => onChange(e.target.value)} style={style}>{children}</select>;
}

/** A download arrow for sheet rows. */
export function DownloadGlyph() {
  return <I.upload size={18} style={{ transform: 'rotate(180deg)' }} />;
}

/** A count or status line above a list ("392 papers"). */
export function ListCount({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 28, marginBottom: 6 }}>
      <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }} aria-live="polite">{children}</span>
      {right && <span style={{ marginLeft: 'auto' }}>{right}</span>}
    </div>
  );
}

/** The card that holds rows; full bleed on phones like a native list. */
export function ResultList({ children, label, collapseActions }: { children: ReactNode; label: string; collapseActions?: boolean }) {
  return <div className={collapseActions ? 'gk-list gk-list-responsive' : 'gk-list'} role="list" aria-label={label} style={{ ...card, padding: 0, overflow: 'hidden' }}>{children}</div>;
}

export function GroupHeader({ children, first }: { children: ReactNode; first?: boolean }) {
  return (
    <div role="presentation" className="eyebrow" style={{ padding: '12px 16px 6px', fontSize: 10, background: 'var(--surface-2)', borderTop: first ? 'none' : '1px solid var(--line)' }}>
      {children}
    </div>
  );
}

// ── rows ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface SheetAction {
  label: string;
  icon?: ReactNode;
  onSelect?: () => void;
  href?: string;
  download?: boolean;
  external?: boolean;
  checked?: boolean;
  /** Keep the sheet open after choosing (e.g. a status toggle). */
  stay?: boolean;
  tone?: 'danger';
}
export type SheetGroup = { title?: string; actions: SheetAction[] };

/**
 * One result row. Desktop: the main area (thumb, title, meta) toggles `details` (or runs `onOpen` when there are no
 * details), with `actions` and the primary button on the right. Phones: tapping the row runs `onOpen` (read), and
 * every other action moves into a bottom sheet behind the trailing "more" button, with `details` shown at its top.
 */
export function Row({ title, meta, badges, thumb, onOpen, details, actions, primary, sheet, collect }: {
  title: ReactNode; meta?: ReactNode; badges?: ReactNode; thumb?: ReactNode;
  onOpen: () => void;
  details?: ReactNode;
  actions?: ReactNode;
  primary?: ReactNode;
  sheet: SheetGroup[];
  /** The item "Add to a collection" saves; adds that action to the sheet. */
  collect?: Omit<ListItem, 'addedAt'>;
}) {
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [collecting, setCollecting] = useState(false);
  const detailsId = useId();
  const groups: SheetGroup[] = collect
    ? [...sheet.slice(0, 1), { actions: [{ label: 'Add to a collection', icon: <I.folderPlus size={18} />, stay: true, onSelect: () => setCollecting(true) }] }, ...sheet.slice(1)]
    : sheet;
  const expandable = !!details && !phone;
  return (
    <div role="listitem" className="gk-item">
      <div className="gk-row">
        <button type="button" className="gk-row-main"
          aria-expanded={expandable ? open : undefined} aria-controls={expandable && open ? detailsId : undefined}
          onClick={() => (expandable ? setOpen((o) => !o) : onOpen())}>
          {details && <span className="gk-chev" aria-hidden style={{ display: 'inline-flex', transform: open ? 'rotate(90deg)' : 'none' }}><I.chevron size={14} /></span>}
          {thumb}
          <span style={{ flex: 1, minWidth: 0, display: 'block' }}>
            <span className="gk-row-title">{title}</span>
            {(meta || badges) && <span className="gk-row-meta">{badges}<span className="gk-meta-text">{meta}</span></span>}
          </span>
        </button>
        <div className="gk-actions">
          {actions}
          {primary}
          <IconButton label="More actions" className="gk-more gk-keep" onClick={() => setSheetOpen(true)}><I.more size={20} /></IconButton>
        </div>
      </div>
      {open && expandable && (
        <div id={detailsId} className="gk-details" style={{ padding: '12px 16px 14px 42px', fontSize: 13.5, lineHeight: 1.55, color: 'var(--ink-2)', background: 'color-mix(in srgb, var(--surface-2) 35%, transparent)' }}>
          {details}
        </div>
      )}
      <Sheet open={sheetOpen} onClose={() => { setSheetOpen(false); setCollecting(false); }}
        title={collecting ? 'Add to a collection' : undefined}
        onBack={collecting ? () => setCollecting(false) : undefined}>
        {collecting && collect ? <CollectPanel item={collect} /> : (
          <>
            <div style={{ padding: '0 12px 12px', borderBottom: '1px solid var(--line)', marginBottom: 6, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
              {thumb}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--read)', fontSize: 18, lineHeight: 1.3 }}>{title}</div>
                {meta && <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 4, lineHeight: 1.45 }}>{meta}</div>}
              </div>
            </div>
            <SheetActions groups={groups} onDone={() => setSheetOpen(false)} />
            {details && (
              <div style={{ borderTop: '1px solid var(--line)', marginTop: 6, padding: '6px 12px 4px' }}>
                <div className="eyebrow" style={{ fontSize: 10, padding: '6px 0 8px' }}>About</div>
                <div style={{ fontSize: 14, lineHeight: 1.55, color: 'var(--ink-2)' }}>{details}</div>
              </div>
            )}
          </>
        )}
      </Sheet>
    </div>
  );
}

export function SheetActions({ groups, onDone }: { groups: SheetGroup[]; onDone: () => void }) {
  return (
    <>
      {groups.filter((g) => g.actions.length).map((g, gi) => (
        <div key={gi} role="group" aria-label={g.title} style={{ paddingTop: gi ? 6 : 0, marginTop: gi ? 6 : 0, borderTop: gi ? '1px solid var(--line)' : 'none' }}>
          {g.title && <div className="eyebrow" style={{ fontSize: 10, padding: '6px 12px 4px' }}>{g.title}</div>}
          {g.actions.map((a) => {
            const inner = (
              <>
                <span style={{ width: 22, display: 'grid', placeItems: 'center', color: a.tone === 'danger' ? 'var(--tag-beautiful)' : 'var(--ink-2)' }}>
                  {a.checked !== undefined ? (a.checked ? <I.check size={18} style={{ color: 'var(--accent)' }} /> : null) : a.icon}
                </span>
                <span style={{ flex: 1, color: a.tone === 'danger' ? 'var(--tag-beautiful)' : undefined, fontWeight: a.checked ? 600 : 400 }}>{a.label}</span>
                {a.external && <span aria-hidden style={{ color: 'var(--ink-3)' }}>↗</span>}
              </>
            );
            return a.href ? (
              <a key={a.label} className="gk-sheet-item" href={a.href} download={a.download || undefined}
                target={a.external ? '_blank' : undefined} rel={a.external ? 'noreferrer' : undefined} onClick={onDone}>{inner}</a>
            ) : (
              <button key={a.label} type="button" className="gk-sheet-item" aria-pressed={a.checked} onClick={() => { a.onSelect?.(); if (!a.stay) onDone(); }}>{inner}</button>
            );
          })}
        </div>
      ))}
    </>
  );
}

/**
 * A sheet: slides up from the bottom on phones, a small centred dialog on larger screens. Rendered into the themed
 * root so it keeps the theme's colours; Escape and the backdrop close it, and focus returns to what opened it.
 */
export function Sheet({ open, onClose, title, onBack, children }: { open: boolean; onClose: () => void; title?: string; onBack?: () => void; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    if (!open) return;
    const before = document.activeElement as HTMLElement | null;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close.current(); } };
    window.addEventListener('keydown', esc);
    const t = window.setTimeout(() => {
      const first = panel.current?.querySelector<HTMLElement>('input, button:not([data-sheet-close]), a, select');
      (first ?? panel.current)?.focus({ preventScroll: true });
    }, 30);
    return () => { window.removeEventListener('keydown', esc); window.clearTimeout(t); before?.focus?.({ preventScroll: true }); };
  }, [open]);
  if (!open) return null;
  const host = (document.querySelector('.grove-root') as HTMLElement | null) ?? document.body;
  return createPortal(
    <>
      <KitStyle />
      <div className="gk-sheet-backdrop" onClick={onClose} />
      <div ref={panel} role="dialog" aria-modal="true" aria-labelledby={title ? titleId : undefined} aria-label={title ? undefined : 'Actions'}
        tabIndex={-1} className="gk-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="gk-sheet-handle" aria-hidden />
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 8px 6px 12px', minHeight: 44 }}>
          {onBack && <IconButton label="Back" onClick={onBack}><I.back size={18} /></IconButton>}
          <div id={titleId} style={{ flex: 1, fontSize: 15, fontWeight: 600 }}>{title}</div>
          <IconButton label="Close" onClick={onClose} style={{ background: 'var(--surface-2)', width: 32, height: 32, borderRadius: 16 }}><I.close size={15} /></IconButton>
        </div>
        <div className="gk-sheet-body grove-scroll">{children}</div>
      </div>
    </>,
    host,
  );
}

// ── buttons used in rows ────────────────────────────────────────────────────────────────────────────────────────

/** The row's one primary action (accent fill). */
export const rowPrimary: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, height: 34, padding: '0 14px', borderRadius: 10,
  border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 13, fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap',
};
/** Secondary row actions: outlined, same height as the primary button. */
export const rowSecondary: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5, height: 34, padding: '0 11px', borderRadius: 10,
  border: '1px solid var(--line-2)', background: 'transparent', color: 'var(--ink-2)', fontSize: 12.5, fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap',
};
/** Links inside an expanded row's details. */
export const detailLink: CSSProperties = { color: 'var(--ink-2)', fontWeight: 600, textDecoration: 'none' };

export function Badge({ children, title, tone }: { children: ReactNode; title?: string; tone?: 'accent' }) {
  return (
    <span title={title} style={{
      flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: tone ? 10 : 12, fontWeight: tone ? 700 : 500,
      letterSpacing: tone ? '0.06em' : undefined, color: tone ? 'var(--accent)' : 'var(--ink-3)',
      border: tone ? '1px solid color-mix(in srgb, var(--accent) 70%, transparent)' : 'none', borderRadius: 5, padding: tone ? '0 5px' : 0, lineHeight: tone ? '16px' : undefined,
    }}>{children}</span>
  );
}

// ── states ──────────────────────────────────────────────────────────────────────────────────────────────────────

export function SkeletonRows({ count = 6, thumb = true }: { count?: number; thumb?: boolean }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="gk-row" style={{ borderTop: i ? '1px solid var(--line)' : 'none', padding: '10px 16px', gap: 12 }}>
          {thumb && <span className="grove-skel" style={{ width: 40, height: 60, borderRadius: 4, flex: 'none' }} />}
          <span style={{ flex: 1, display: 'grid', gap: 8 }}>
            <span className="grove-skel" style={{ height: 14, width: `${55 + ((i * 17) % 35)}%` }} />
            <span className="grove-skel" style={{ height: 10, width: `${30 + ((i * 23) % 30)}%` }} />
          </span>
          <span className="grove-skel gk-desk" style={{ width: 74, height: 34, borderRadius: 10 }} />
        </div>
      ))}
    </div>
  );
}

export function ListMessage({ title, sub, action }: { title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div style={{ padding: '36px 20px', textAlign: 'center' }}>
      <div style={{ fontFamily: 'var(--read)', fontSize: 18, color: 'var(--ink)' }}>{title}</div>
      {sub && <div style={{ fontSize: 13.5, color: 'var(--ink-2)', marginTop: 6, lineHeight: 1.5, maxWidth: 440, marginInline: 'auto' }}>{sub}</div>}
      {action && <div style={{ marginTop: 14, display: 'flex', justifyContent: 'center' }}>{action}</div>}
    </div>
  );
}

export function ErrorMessage({ message, onRetry }: { message: string; onRetry: () => void }) {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return (
    <div role="alert">
      <ListMessage
        title={offline ? 'You are offline' : 'Could not load this list'}
        sub={offline ? 'Searching this collection needs a connection. Your library and downloaded books still work.'
          : /fetch|network|load failed/i.test(message) ? 'The search did not answer. Check your connection and try again.' : message}
        action={<button type="button" className="press" onClick={onRetry} style={{ ...rowSecondary, color: 'var(--ink)' }}><I.refresh size={15} /> Try again</button>}
      />
    </div>
  );
}

/** "Load more": loads by itself when it scrolls into view, and stays a button for keyboards and slow scrolling. */
export function LoadMore({ more, loading, onMore, label = 'Load more' }: { more: boolean; loading: boolean; onMore: () => void; label?: string }) {
  const el = useRef<HTMLButtonElement>(null);
  const fire = useRef(onMore);
  useEffect(() => { fire.current = onMore; });
  useEffect(() => {
    if (!more || loading || !el.current || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) fire.current(); }, { rootMargin: '300px 0px' });
    io.observe(el.current);
    return () => io.disconnect();
  }, [more, loading]);
  if (!more) return null;
  return (
    <div style={{ display: 'flex', justifyContent: 'center', marginTop: 14 }}>
      <button ref={el} type="button" className="press" onClick={onMore} disabled={loading}
        style={{ ...rowSecondary, height: 40, padding: '0 20px', color: 'var(--ink)', minWidth: 160 }}>
        {loading ? 'Loading…' : label}
      </button>
    </div>
  );
}

/**
 * Paged search against one of Grove's book indexes. `key` names the query (search words and filters); a new key
 * starts again from the first page. Later pages append; a failed page can be retried.
 */
export interface PagedSearch<T> {
  items: T[]; more: boolean; state: 'loading' | 'ready' | 'error'; error: string; page: number; firstLoad: boolean;
  loadMore: () => void; retry: () => void;
}
export function usePagedSearch<T>(key: string, fetchPage: (page: number) => Promise<{ books: T[]; more: boolean }>): PagedSearch<T> {
  const [page, setPage] = useState(0);
  const [items, setItems] = useState<T[]>([]);
  const [more, setMore] = useState(false);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) { setLastKey(key); setPage(0); setState('loading'); }
  const fetcher = useRef(fetchPage);
  useEffect(() => { fetcher.current = fetchPage; });
  useEffect(() => {
    let live = true;
    fetcher.current(page)
      .then((r) => { if (!live) return; setItems((prev) => (page ? [...prev, ...r.books] : r.books)); setMore(r.more); setState('ready'); })
      .catch((e: Error) => { if (live) { setError(e.message || 'The search did not answer.'); setState('error'); } });
    return () => { live = false; };
  }, [key, page, attempt]);
  return {
    items, more, state, error, page,
    /** First page still loading: show skeleton rows instead of the previous results. */
    firstLoad: state === 'loading' && page === 0,
    loadMore: () => { if (state === 'ready') { setState('loading'); setPage((p) => p + 1); } },
    retry: () => { setState('loading'); setAttempt((a) => a + 1); },
  };
}

/** The list body for a paged search: skeletons, error with retry, empty message, rows, then "load more". */
export function SearchResults<T>({ search, label, empty, noun, children }: {
  search: PagedSearch<T>; label: string; empty: ReactNode; noun: string; children: (item: T) => ReactNode;
}) {
  const { items, state, firstLoad, error, page, more } = search;
  return (
    <>
      <ListCount>{firstLoad ? 'Searching…' : state === 'error' && page === 0 ? '' : `${items.length}${more ? '+' : ''} ${noun}`}</ListCount>
      <ResultList label={label}>
        {firstLoad ? <SkeletonRows /> : state === 'error' && page === 0 ? <ErrorMessage message={error} onRetry={search.retry} />
          : items.length === 0 ? empty : items.map(children)}
      </ResultList>
      {state === 'error' && page > 0
        ? <div style={{ marginTop: 10 }}><ErrorMessage message={error} onRetry={search.retry} /></div>
        : !firstLoad && <LoadMore more={more} loading={state === 'loading'} onMore={search.loadMore} />}
    </>
  );
}

/** Search text that updates the address (and so the query) a moment after typing stops, or at once on Enter. */
export function useSearchParam(value: string, commit: (v: string) => void, delay = 300) {
  const [text, setText] = useState(value);
  const timer = useRef<number | undefined>(undefined);
  const latest = useRef(commit);
  useEffect(() => { latest.current = commit; });
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const onChange = (v: string) => {
    setText(v);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => latest.current(v.trim()), v ? delay : 0);
  };
  const onSubmit = (v: string) => { window.clearTimeout(timer.current); latest.current(v.trim()); };
  return { text, setText, onChange, onSubmit };
}

/** A short message with one action (e.g. "Removed. Undo"), above the bottom tabs on phones. */
export function UndoBar({ message, action, onAction, onDismiss }: { message: string; action: string; onAction: () => void; onDismiss: () => void }) {
  const dismiss = useRef(onDismiss);
  useEffect(() => { dismiss.current = onDismiss; });
  useEffect(() => { const t = window.setTimeout(() => dismiss.current(), 6000); return () => window.clearTimeout(t); }, [message]);
  return (
    <div role="status" className="gk-ui" style={{
      position: 'fixed', left: 16, right: 16, margin: '0 auto', width: 'fit-content', bottom: 'calc(env(safe-area-inset-bottom, 0px) + 88px)', zIndex: 95,
      display: 'flex', alignItems: 'center', gap: 14, padding: '6px 6px 6px 16px', borderRadius: 14, maxWidth: 'calc(100vw - 32px)',
      background: 'var(--ink)', color: 'var(--page)', fontSize: 13.5, boxShadow: '0 12px 36px -10px rgba(0,0,0,0.5)', animation: 'groveFade .25s both',
    }}>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{message}</span>
      <button type="button" className="press" onClick={onAction}
        style={{ height: 36, padding: '0 12px', border: 'none', borderRadius: 10, background: 'color-mix(in srgb, var(--page) 16%, transparent)', color: 'var(--page)', fontWeight: 700, fontSize: 13.5 }}>
        {action}
      </button>
    </div>
  );
}

/** A sliders glyph for "Filters" (not in the shared icon set). */
export function FilterIcon({ size = 18 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" aria-hidden>
      <path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" />
    </svg>
  );
}

/** One choice list inside a filter sheet (radio rows), used instead of a small select on phones. */
export function OptionGroup({ title, value, options, onChange }: { title: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return (
    <SheetActions onDone={() => {}} groups={[{ title, actions: options.map(([v, l]) => ({ label: l, checked: value === v, stay: true, onSelect: () => onChange(v) })) }]} />
  );
}
