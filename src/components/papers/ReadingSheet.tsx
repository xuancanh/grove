/**
 * Reading options for the paper reader: how the text view looks (font, size, spacing, width, theme, justification,
 * paragraph style), the page view's zoom and dark pages, and every action the phone toolbar has no room for.
 * A bottom sheet on phones, a popover under the toolbar on wider screens.
 */
import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { I } from '../icons';

export interface TextPrefs {
  font: 'newsreader' | 'literata' | 'spectral' | 'lora' | 'sans';
  size: number;
  lineHeight: number;
  width: 'narrow' | 'medium' | 'wide';
  theme: 'app' | 'paper' | 'sepia' | 'white' | 'night';
  justify: boolean;
  paragraphs: 'spaced' | 'indented';
}

export const TEXT_FONTS: Record<TextPrefs['font'], { label: string; family: string }> = {
  newsreader: { label: 'Newsreader', family: "'Newsreader', Georgia, serif" },
  literata: { label: 'Literata', family: "'Literata', Georgia, serif" },
  spectral: { label: 'Spectral', family: "'Spectral', Georgia, serif" },
  lora: { label: 'Lora', family: "'Lora', Georgia, serif" },
  sans: { label: 'Hanken (sans)', family: "'Hanken Grotesk', system-ui, sans-serif" },
};
/** Page colours for the text view; `app` follows Grove's own theme. */
export const TEXT_THEMES: Record<TextPrefs['theme'], { label: string; bg: string; ink: string; ink2: string; line: string }> = {
  app: { label: 'App', bg: 'var(--surface-2)', ink: 'var(--ink)', ink2: 'var(--ink-2)', line: 'var(--line)' },
  paper: { label: 'Paper', bg: '#FBF7EE', ink: '#2B2620', ink2: '#5C544A', line: '#E4DCCB' },
  sepia: { label: 'Sepia', bg: '#F1E5CC', ink: '#4A3826', ink2: '#6E5A44', line: '#DCCBA8' },
  white: { label: 'White', bg: '#FFFFFF', ink: '#1B1B1B', ink2: '#4A4A4A', line: '#E6E6E6' },
  night: { label: 'Night', bg: '#14171B', ink: '#E6E0D4', ink2: '#B4AC9E', line: '#2A2F36' },
};
export const TEXT_WIDTHS: Record<TextPrefs['width'], number> = { narrow: 560, medium: 680, wide: 820 };

const KEY = 'grove.papers.textPrefs';
export const DEFAULT_TEXT_PREFS: TextPrefs = { font: 'newsreader', size: 1, lineHeight: 1.65, width: 'medium', theme: 'app', justify: false, paragraphs: 'spaced' };
export function loadTextPrefs(): TextPrefs {
  try { return { ...DEFAULT_TEXT_PREFS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return DEFAULT_TEXT_PREFS; }
}
export function saveTextPrefs(p: TextPrefs) {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* storage blocked */ }
}

export interface SheetActions {
  /** Papers switch between the printed page and the text view; library articles are text only (left out). */
  view?: 'page' | 'text';
  onView?: (v: 'page' | 'text') => void;
  zoom?: number;
  onZoom?: (z: number) => void;
  darkPages?: boolean;
  onDarkPages?: (on: boolean) => void;
  hasGuide: boolean;
  showGuide: boolean;
  onShowGuide: () => void;
  onPanel: (tab: 'guide' | 'marks' | 'ask' | 'paper') => void;
  highlights: number;
  downloadHref?: string;
  collect: ReactNode;
  /** A table of contents (library articles). */
  onContents?: () => void;
  /** The same text elsewhere (library articles: the interview site). */
  original?: { label: string; href: string };
}

export function ReadingSheet({ prefs, onPrefs, actions, onClose }: { prefs: TextPrefs; onPrefs: (p: TextPrefs) => void; actions: SheetActions; onClose: () => void }) {
  const phone = typeof window !== 'undefined' && window.innerWidth < 640;
  // The toolbar drops its secondary buttons at 760px and under (pr-wide, lr-wide): only then does the sheet list them.
  const compact = typeof window !== 'undefined' && window.innerWidth <= 760;
  const set = <K extends keyof TextPrefs>(k: K, v: TextPrefs[K]) => onPrefs({ ...prefs, [k]: v });
  const zoom = actions.zoom ?? 1;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const box: CSSProperties = phone
    ? { position: 'fixed', left: 0, right: 0, bottom: 0, maxHeight: '86dvh', borderRadius: '18px 18px 0 0', paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)', borderBottom: 'none' }
    : { position: 'fixed', right: 12, top: 'calc(var(--pr-bar-h, 52px) + 6px)', width: 360, maxHeight: 'calc(100dvh - var(--pr-bar-h, 52px) - 20px)', borderRadius: 14 };

  return (
    <>
      <div aria-hidden onClick={onClose} style={{ position: 'fixed', inset: 0, background: phone ? 'rgba(0,0,0,0.28)' : 'transparent', zIndex: 84, animation: 'groveFadeIn .2s both' }} />
      <div data-popover role="dialog" aria-modal={phone || undefined} aria-label="Reading options" className="grove-scroll grove-chrome"
        style={{ ...box, zIndex: 85, overflowY: 'auto', overscrollBehavior: 'contain', background: 'var(--surface)', border: '1px solid var(--line-2)', boxShadow: '0 18px 44px -16px rgba(0,0,0,0.45)', padding: phone ? '6px 16px 12px' : '10px 16px 12px', animation: phone ? 'groveSheetUp .26s cubic-bezier(.2,.8,.2,1) both' : 'groveScaleIn .15s both' }}>
        {phone && <div aria-hidden style={{ width: 36, height: 5, borderRadius: 3, background: 'var(--line-2)', margin: '2px auto 8px' }} />}
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 4 }}>
          <span style={{ fontSize: 16, fontWeight: 600, flex: 1 }}>Reading options</span>
          <button aria-label="Close" onClick={onClose} style={iconBtn}><I.close size={16} /></button>
        </div>

        {actions.view && actions.onView && (
          <Row label="View">
            <Seg options={[['text', 'Text'], ['page', 'Printed page']]} value={actions.view} onChange={(v) => actions.onView?.(v as 'page' | 'text')} />
          </Row>
        )}

        {actions.view !== 'page' ? (
          <>
            <Row label={`Size ${Math.round(prefs.size * 100)}%`}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 0 }}>
                <button aria-label="Smaller text" style={stepBtn} onClick={() => set('size', Math.max(0.75, +(prefs.size - 0.05).toFixed(2)))}><span style={{ fontSize: 13 }}>A</span></button>
                <input aria-label="Text size" type="range" min={0.75} max={2} step={0.05} value={prefs.size} onChange={(e) => set('size', +e.target.value)} style={{ flex: 1, minWidth: 0, accentColor: 'var(--accent)' }} />
                <button aria-label="Larger text" style={stepBtn} onClick={() => set('size', Math.min(2, +(prefs.size + 0.05).toFixed(2)))}><span style={{ fontSize: 19 }}>A</span></button>
              </div>
            </Row>
            <Row label="Font">
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {(Object.keys(TEXT_FONTS) as TextPrefs['font'][]).map((f) => (
                  <button key={f} onClick={() => set('font', f)} aria-pressed={prefs.font === f}
                    style={{ ...pill(prefs.font === f), fontFamily: TEXT_FONTS[f].family }}>{TEXT_FONTS[f].label}</button>
                ))}
              </div>
            </Row>
            <Row label="Theme">
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                {(Object.keys(TEXT_THEMES) as TextPrefs['theme'][]).map((t) => (
                  <button key={t} onClick={() => set('theme', t)} aria-pressed={prefs.theme === t} aria-label={`${TEXT_THEMES[t].label} theme`} title={TEXT_THEMES[t].label}
                    style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3, border: 'none', background: 'none', padding: 0, width: 40, color: prefs.theme === t ? 'var(--ink)' : 'var(--ink-3)', fontSize: 10.5, fontWeight: prefs.theme === t ? 650 : 500 }}>
                    <span style={{ width: 38, height: 38, borderRadius: 19, display: 'grid', placeItems: 'center', border: prefs.theme === t ? '2px solid var(--accent)' : '1px solid var(--line-2)', background: TEXT_THEMES[t].bg, color: TEXT_THEMES[t].ink, fontFamily: 'var(--read)', fontSize: 15 }}>Aa</span>
                    {TEXT_THEMES[t].label}
                  </button>
                ))}
              </div>
            </Row>
            <Row label="Spacing">
              <Seg options={[['1.45', 'Tight'], ['1.65', 'Normal'], ['1.9', 'Loose']]} value={String(prefs.lineHeight)} onChange={(v) => set('lineHeight', +v)} />
            </Row>
            <Row label="Width">
              <Seg options={[['narrow', 'Narrow'], ['medium', 'Medium'], ['wide', 'Wide']]} value={prefs.width} onChange={(v) => set('width', v as TextPrefs['width'])} />
            </Row>
            <Row label="Paragraphs">
              <Seg options={[['spaced', 'Spaced'], ['indented', 'Indented']]} value={prefs.paragraphs} onChange={(v) => set('paragraphs', v as TextPrefs['paragraphs'])} />
            </Row>
            <Row label="Justify">
              <Toggle on={prefs.justify} onChange={(on) => set('justify', on)} label="Justify text" />
            </Row>
          </>
        ) : (
          <>
            <Row label="Zoom">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1 }}>
                <button aria-label="Zoom out" style={stepBtn} onClick={() => actions.onZoom?.(Math.max(0.5, +(zoom - 0.1).toFixed(2)))}><I.minus size={15} /></button>
                <button title="Fit the page to the width" style={{ ...pill(false), flex: 1, fontVariantNumeric: 'tabular-nums' }} onClick={() => actions.onZoom?.(1)}>{Math.round(zoom * 100)}%{zoom === 1 ? ' (fit)' : ', fit width'}</button>
                <button aria-label="Zoom in" style={stepBtn} onClick={() => actions.onZoom?.(Math.min(3, +(zoom + 0.1).toFixed(2)))}><I.plus size={15} /></button>
              </div>
            </Row>
            <Row label="Dark pages">
              <Toggle on={!!actions.darkPages} onChange={(on) => actions.onDarkPages?.(on)} label="Dark pages" />
            </Row>
          </>
        )}
        {actions.hasGuide && (
          <Row label="Guide notes">
            <Toggle on={actions.showGuide} onChange={() => actions.onShowGuide()} label="Show the reading guide's notes in the text" />
          </Row>
        )}

        {compact && (
          <nav aria-label="Open" style={{ borderTop: '1px solid var(--line)', marginTop: 8 }}>
            {actions.onContents && <button style={item} onClick={actions.onContents}><I.contents size={17} />Contents</button>}
            {actions.hasGuide && <button style={item} onClick={() => actions.onPanel('guide')}><I.layers size={17} />Reading guide</button>}
            <button style={item} onClick={() => actions.onPanel('marks')}><I.highlight size={17} />Highlights{actions.highlights ? <span style={{ marginLeft: 'auto', color: 'var(--ink-3)', fontVariantNumeric: 'tabular-nums' }}>{actions.highlights}</span> : null}</button>
            <button style={item} onClick={() => actions.onPanel('ask')}><I.ask size={17} />Ask AI</button>
            <button style={item} onClick={() => actions.onPanel('paper')}><I.note size={17} />Notes</button>
            {actions.downloadHref && <a href={actions.downloadHref} download style={{ ...item, textDecoration: 'none' }}><I.upload size={17} style={{ transform: 'rotate(180deg)' }} />Download PDF</a>}
            <div style={{ ...item, gap: 6, paddingLeft: 0 }}>{actions.collect}<span>Collect</span></div>
            {actions.original && <a href={actions.original.href} target="_blank" rel="noopener noreferrer" style={{ ...item, textDecoration: 'none' }}><I.link size={17} /><span style={{ flex: 1, minWidth: 0 }}>{actions.original.label}</span><span aria-hidden style={{ color: 'var(--ink-3)', display: 'inline-flex' }}><I.external size={15} /></span></a>}
          </nav>
        )}
      </div>
    </>
  );
}

function Row({ label: l, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 0' }}>
      <span style={{ width: 82, flex: 'none', fontSize: 12.5, color: 'var(--ink-2)' }}>{l}</span>
      <div style={{ flex: 1, minWidth: 0, display: 'flex' }}>{children}</div>
    </div>
  );
}

function Seg({ options, value, onChange }: { options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <div role="radiogroup" style={{ display: 'flex', flex: 1, background: 'var(--surface-2)', borderRadius: 10, padding: 3 }}>
      {options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={value === v} onClick={() => onChange(v)}
          style={{ flex: 1, border: 'none', borderRadius: 8, padding: '0 4px', minHeight: 36, fontSize: 12.5, fontWeight: value === v ? 600 : 500, background: value === v ? 'var(--surface)' : 'transparent', color: 'var(--ink)', boxShadow: value === v ? '0 1px 2px rgba(0,0,0,0.12)' : 'none' }}>{l}</button>
      ))}
    </div>
  );
}

function Toggle({ on, onChange, label: l }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={l} onClick={() => onChange(!on)}
      style={{ height: 40, border: 'none', padding: 0, background: 'none', display: 'flex', alignItems: 'center' }}>
      <span style={{ width: 44, height: 26, borderRadius: 13, padding: 3, background: on ? 'var(--accent)' : 'var(--line-2)', display: 'flex', justifyContent: on ? 'flex-end' : 'flex-start', transition: 'background .15s' }}>
        <span style={{ width: 20, height: 20, borderRadius: 10, background: on ? 'var(--accent-ink)' : 'var(--surface)', boxShadow: '0 1px 2px rgba(0,0,0,0.25)' }} />
      </span>
    </button>
  );
}

const iconBtn: CSSProperties = { width: 40, height: 40, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--ink-2)', display: 'grid', placeItems: 'center', padding: 0 };
const stepBtn: CSSProperties = { width: 40, height: 40, borderRadius: 9, border: '1px solid var(--line-2)', background: 'var(--surface)', color: 'var(--ink)', display: 'grid', placeItems: 'center', padding: 0, fontFamily: 'var(--read)', flex: 'none' };
const pill = (on: boolean): CSSProperties => ({ border: `1px solid ${on ? 'var(--accent)' : 'var(--line-2)'}`, boxShadow: on ? '0 0 0 1px var(--accent)' : 'none', borderRadius: 9, padding: '0 10px', minHeight: 40, background: 'var(--surface)', color: 'var(--ink)', fontSize: 13.5 });
/** A plain menu row (phones and narrow windows): icon and label, hairlines between. */
const item: CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, width: '100%', border: 'none', borderBottom: '1px solid var(--line)', padding: '0 2px', background: 'none', color: 'var(--ink)', fontSize: 14.5, fontWeight: 400, minHeight: 46, cursor: 'pointer', textAlign: 'left' };
