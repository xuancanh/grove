/**
 * Reading options for papers and library articles: how the text looks (shared with books, see ReadingOptions), the page
 * view's zoom and dark pages, and every action the phone toolbar has no room for.
 * A bottom sheet on phones, a popover under the toolbar on wider screens.
 */
import { useEffect, type CSSProperties, type ReactNode } from 'react';
import { I } from '../icons';
import { ReadingOptions, Row, Seg, Toggle } from '../ReadingOptions';
import { LanguageSelect } from '../Translate';
import type { ReadingPrefs } from '../../lib/reading-prefs';

export interface SheetActions {
  /** Papers switch between the reading guide, the text view and the printed page; library articles are text only (left out). */
  view?: 'guide' | 'page' | 'text';
  views?: ('guide' | 'page' | 'text')[];
  onView?: (v: 'guide' | 'page' | 'text') => void;
  zoom?: number;
  onZoom?: (z: number) => void;
  darkPages?: boolean;
  onDarkPages?: (on: boolean) => void;
  hasGuide: boolean;
  showGuide: boolean;
  onShowGuide: () => void;
  onPanel: (tab: 'marks' | 'ask' | 'paper') => void;
  highlights: number;
  downloadHref?: string;
  collect: ReactNode;
  /** A table of contents (library articles). */
  onContents?: () => void;
  /** Papers: draw on the printed page; read aloud from here. */
  onDraw?: () => void;
  onListen?: () => void;
  /** Papers: a translation under each paragraph of the text view. */
  translated?: boolean;
  onTranslated?: (on: boolean) => void;
  /** The same text elsewhere (library articles: the interview site). */
  original?: { label: string; href: string };
}

const VIEWS = { guide: 'Guide', text: 'Text', page: 'Printed page' };

/** Page-by-page reading of papers and articles is for phones and tablets; wide screens scroll. */
export const PAGED_MAX = 1100;

export function ReadingSheet({ prefs, onPrefs, actions, onClose }: { prefs: ReadingPrefs; onPrefs: (p: ReadingPrefs) => void; actions: SheetActions; onClose: () => void }) {
  const phone = typeof window !== 'undefined' && window.innerWidth < 640;
  const zoom = actions.zoom ?? 1;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const box: CSSProperties = phone
    ? { position: 'fixed', left: 0, right: 0, bottom: 0, maxHeight: '66dvh', borderRadius: '18px 18px 0 0', paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)', borderBottom: 'none' }
    : { position: 'fixed', right: 12, top: 'calc(var(--pr-bar-h, 52px) + 6px)', width: 360, maxHeight: 'calc(100dvh - var(--pr-bar-h, 52px) - 20px)', borderRadius: 14 };

  return (
    <>
      <div aria-hidden onClick={onClose} style={{ position: 'fixed', inset: 0, background: phone ? 'rgba(0,0,0,0.12)' : 'transparent', zIndex: 84, animation: 'groveFadeIn .2s both' }} />
      <div data-popover role="dialog" aria-modal={phone || undefined} aria-label="Reading options" className="grove-scroll grove-chrome"
        style={{ ...box, zIndex: 85, overflowY: 'auto', overscrollBehavior: 'contain', background: 'var(--surface)', border: '1px solid var(--line-2)', boxShadow: '0 18px 44px -16px rgba(0,0,0,0.45)', padding: phone ? '6px 16px 12px' : '10px 16px 12px', animation: phone ? 'groveSheetUp .26s cubic-bezier(.2,.8,.2,1) both' : 'groveScaleIn .15s both' }}>
        {phone && <div aria-hidden style={{ width: 36, height: 5, borderRadius: 3, background: 'var(--line-2)', margin: '2px auto 8px' }} />}
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 4 }}>
          <span style={{ fontFamily: 'var(--read)', fontSize: 18, flex: 1 }}>Reading options</span>
          <button aria-label="Close" onClick={onClose} style={iconBtn}><I.close size={16} /></button>
        </div>

        {actions.view && actions.onView && (
          <Row label="View">
            <Seg options={(actions.views ?? ['text', 'page']).map((v) => [v, VIEWS[v]])} value={actions.view} onChange={(v) => actions.onView?.(v as keyof typeof VIEWS)} />
          </Row>
        )}

        {(actions.onDraw || actions.onListen) && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6, margin: '6px 0 8px' }}>
            {actions.onDraw && <button style={tile} onClick={actions.onDraw}><I.pen size={16} />Draw on the page</button>}
            {actions.onListen && <button style={tile} onClick={actions.onListen}><I.headphones size={16} />Listen from here</button>}
          </div>
        )}

        {actions.onTranslated && actions.view !== 'guide' && (
          <Row label="Translation">
            <LanguageSelect />
            <Toggle on={!!actions.translated} onChange={(on) => actions.onTranslated?.(on)} label="Show a translation under each paragraph" />
          </Row>
        )}

        {actions.view !== 'page' ? (
          <ReadingOptions prefs={prefs} onPrefs={onPrefs} phone={phone} layouts={window.innerWidth < PAGED_MAX ? ['scroll', 'page'] : undefined} />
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

        <div style={{ borderTop: '1px solid var(--line)', marginTop: 8, paddingTop: 10 }}>
          <div style={label}>Open</div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 6 }}>
            {actions.onContents && <button style={tile} onClick={actions.onContents}><I.contents size={16} />Contents</button>}
            <button style={tile} onClick={() => actions.onPanel('marks')}><I.highlight size={16} />{actions.onDraw ? 'Marks' : 'Highlights'}{actions.highlights ? <span style={{ marginLeft: 'auto', color: 'var(--ink-3)', fontVariantNumeric: 'tabular-nums' }}>{actions.highlights}</span> : null}</button>
            <button style={tile} onClick={() => actions.onPanel('ask')}><I.ask size={16} />Ask AI</button>
            <button style={tile} onClick={() => actions.onPanel('paper')}><I.note size={16} />Notes</button>
            {actions.downloadHref && <a href={actions.downloadHref} download style={{ ...tile, textDecoration: 'none' }}><I.upload size={16} style={{ transform: 'rotate(180deg)' }} />Download PDF</a>}
            <div style={{ ...tile, padding: '0 6px', gap: 4 }}>{actions.collect}<span>Collect</span></div>
            {actions.original && <a href={actions.original.href} target="_blank" rel="noopener noreferrer" style={{ ...tile, textDecoration: 'none' }}><I.link size={16} /><span style={{ flex: 1, minWidth: 0 }}>{actions.original.label}</span><span aria-hidden style={{ color: 'var(--ink-3)' }}>↗</span></a>}
          </div>
        </div>
      </div>
    </>
  );
}

const iconBtn: CSSProperties = { width: 40, height: 40, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--ink-2)', display: 'grid', placeItems: 'center', padding: 0 };
const stepBtn: CSSProperties = { width: 38, height: 38, borderRadius: 9, border: '1px solid var(--line-2)', background: 'var(--surface)', color: 'var(--ink)', display: 'grid', placeItems: 'center', padding: 0, fontFamily: 'var(--read)', flex: 'none' };
const pill = (on: boolean): CSSProperties => ({ border: `1px solid ${on ? 'var(--accent)' : 'var(--line-2)'}`, boxShadow: on ? '0 0 0 1px var(--accent)' : 'none', borderRadius: 9, padding: '0 10px', minHeight: 34, background: 'var(--surface)', color: 'var(--ink)', fontSize: 13.5 });
const tile: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, border: '1px solid var(--line)', borderRadius: 10, padding: '9px 10px', background: 'var(--surface)', color: 'var(--ink)', fontSize: 13, fontWeight: 500, minHeight: 40, cursor: 'pointer' };
const label: CSSProperties = { fontSize: 10.5, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)', marginBottom: 6 };
