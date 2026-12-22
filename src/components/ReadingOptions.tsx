/** The reading choices shared by every reader and by Settings: layout, theme, font, size, spacing, width. */
import type { CSSProperties, ReactNode } from 'react';
import { DEFAULT_PREFS, FONTS, LINE, PALETTES, SIZE, THEMES, clampSize, themeLabel, type ReadingFont, type ReadingPrefs } from '../lib/reading-prefs';

export function ReadingOptions({ prefs, onPrefs, layouts, phone, book, before }: {
  prefs: ReadingPrefs; onPrefs: (p: ReadingPrefs) => void;
  /** Layouts this reader can show; left out, it only scrolls. */
  layouts?: ReadingPrefs['layout'][];
  phone: boolean;
  /** Books can dim all but one paragraph. */
  book?: boolean;
  before?: ReactNode;
}) {
  const set = <K extends keyof ReadingPrefs>(k: K, v: ReadingPrefs[K]) => onPrefs({ ...prefs, [k]: v });
  const names = { scroll: 'Scroll', page: phone ? 'Page by page' : 'One page', spread: 'Two pages' };
  // A spread chosen on a wide screen reads as single pages here.
  const layout = layouts && !layouts.includes(prefs.layout) ? 'page' : prefs.layout;
  return (
    <>
      {before}
      {layouts && (
        <Row label="Layout">
          <Seg label="Layout" options={layouts.map((l) => [l, names[l]])} value={layout} onChange={(v) => set('layout', v as ReadingPrefs['layout'])} />
        </Row>
      )}
      <Row label="Theme">
        <div role="radiogroup" aria-label="Theme" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '8px 4px', flex: 1 }}>
          {THEMES.map((t) => {
            const on = prefs.theme === t;
            const p = t === 'app' ? null : PALETTES[t];
            return (
              <button key={t} type="button" role="radio" aria-checked={on} aria-label={t === 'app' ? "Auto: follows Grove's theme" : themeLabel(t)} onClick={() => set('theme', t)}
                style={{ display: 'grid', justifyItems: 'center', gap: 4, border: 'none', background: 'none', padding: 0, color: on ? 'var(--ink)' : 'var(--ink-2)', fontSize: 11, fontWeight: on ? 650 : 500 }}>
                <span aria-hidden style={{ width: 40, height: 40, borderRadius: 20, display: 'grid', placeItems: 'center', boxShadow: on ? '0 0 0 2px var(--surface), 0 0 0 4px var(--accent)' : 'inset 0 0 0 1px var(--line-2)',
                  background: p ? p.page : `linear-gradient(135deg, ${PALETTES.paper.page} 50%, ${PALETTES.night.page} 50%)`, color: p?.ink, fontFamily: FONTS[prefs.font].family, fontSize: 15 }}>{p ? 'Aa' : ''}</span>
                {themeLabel(t)}
              </button>
            );
          })}
        </div>
      </Row>
      <Row label="Font" top>
        <div role="radiogroup" aria-label="Font" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 6, flex: 1 }}>
          {(Object.keys(FONTS) as ReadingFont[]).map((f) => {
            const on = prefs.font === f;
            return (
              <button key={f} type="button" role="radio" aria-checked={on} aria-label={`${FONTS[f].label}: ${FONTS[f].note}`} title={FONTS[f].note} onClick={() => set('font', f)}
                style={{ border: `1px solid ${on ? 'var(--accent)' : 'var(--line-2)'}`, boxShadow: on ? '0 0 0 1px var(--accent)' : 'none', borderRadius: 9, padding: '0 10px', minHeight: 40, textAlign: 'left', background: 'transparent', color: 'var(--ink)', fontFamily: FONTS[f].family, fontSize: 15.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {FONTS[f].label}
              </button>
            );
          })}
        </div>
      </Row>
      <Row label="Size">
        <button type="button" aria-label="Smaller text" style={stepBtn} onClick={() => set('size', clampSize(prefs.size - SIZE.step))}><span style={{ fontSize: 13 }}>A</span></button>
        <input aria-label="Text size" aria-valuetext={`${Math.round(prefs.size * 100)}%`} type="range" min={SIZE.min} max={SIZE.max} step={SIZE.step} value={prefs.size} onChange={(e) => set('size', +e.target.value)} style={range} />
        <button type="button" aria-label="Larger text" style={stepBtn} onClick={() => set('size', clampSize(prefs.size + SIZE.step))}><span style={{ fontSize: 19 }}>A</span></button>
        <span style={value}>{Math.round(prefs.size * 100)}%</span>
      </Row>
      <Row label="Line spacing">
        <input aria-label="Line spacing" type="range" min={LINE.min} max={LINE.max} step={LINE.step} value={prefs.lineHeight} onChange={(e) => set('lineHeight', +e.target.value)} style={range} />
        <span style={value}>{prefs.lineHeight.toFixed(2)}</span>
      </Row>
      <Row label={phone ? 'Margins' : 'Line length'}>
        <Seg label={phone ? 'Margins' : 'Line length'} options={phone ? [['wide', 'Slim'], ['medium', 'Normal'], ['narrow', 'Wide']] : [['narrow', 'Short'], ['medium', 'Medium'], ['wide', 'Long']]} value={prefs.width} onChange={(v) => set('width', v as ReadingPrefs['width'])} />
      </Row>
      <Row label="Paragraphs">
        <Seg label="Paragraphs" options={[['spaced', 'Spaced'], ['indented', 'Indented']]} value={prefs.paragraphs} onChange={(v) => set('paragraphs', v as ReadingPrefs['paragraphs'])} />
      </Row>
      <Row label="Justify"><Toggle on={prefs.justify} onChange={(on) => set('justify', on)} label="Justify text, with hyphenation" /></Row>
      {book && <Row label="Focus"><Toggle on={prefs.dim} onChange={(on) => set('dim', on)} label="Dim everything but the paragraph you are on" /><span style={{ fontSize: 12, color: 'var(--ink-3)' }}>Dims other paragraphs</span></Row>}
      <button type="button" onClick={() => onPrefs({ ...DEFAULT_PREFS, layout: prefs.layout, sidebar: prefs.sidebar })}
        style={{ border: 'none', background: 'none', color: 'var(--accent)', fontSize: 13, fontWeight: 600, padding: 0, minHeight: 40 }}>Reset to defaults</button>
    </>
  );
}

export function Row({ label, top, children }: { label: string; top?: boolean; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: top ? 'flex-start' : 'center', gap: 12, padding: '8px 0' }}>
      <span style={{ width: 78, flex: 'none', fontSize: 12.5, color: 'var(--ink-2)', paddingTop: top ? 11 : 0 }}>{label}</span>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8 }}>{children}</div>
    </div>
  );
}

export function Seg({ label, options, value: chosen, onChange }: { label?: string; options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <div role="radiogroup" aria-label={label} style={{ display: 'flex', flex: 1, background: 'var(--surface-2)', borderRadius: 10, padding: 3 }}>
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={chosen === v} onClick={() => onChange(v)}
          style={{ flex: 1, border: 'none', borderRadius: 8, padding: '0 4px', minHeight: 34, fontSize: 12.5, fontWeight: chosen === v ? 600 : 500, background: chosen === v ? 'var(--surface)' : 'transparent', color: 'var(--ink)', boxShadow: chosen === v ? '0 1px 2px rgba(0,0,0,0.16)' : 'none' }}>{l}</button>
      ))}
    </div>
  );
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (on: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)}
      style={{ width: 44, height: 26, borderRadius: 13, border: 'none', padding: 3, flex: 'none', background: on ? 'var(--accent)' : 'var(--line-2)', display: 'flex', justifyContent: on ? 'flex-end' : 'flex-start', transition: 'background .15s' }}>
      <span style={{ width: 20, height: 20, borderRadius: 10, background: '#fff', boxShadow: '0 1px 2px rgba(0,0,0,0.25)' }} />
    </button>
  );
}

const stepBtn: CSSProperties = { width: 38, height: 38, borderRadius: 9, border: '1px solid var(--line-2)', background: 'transparent', color: 'var(--ink)', display: 'grid', placeItems: 'center', padding: 0, fontFamily: 'var(--read)', flex: 'none' };
const range: CSSProperties = { flex: 1, minWidth: 0, minHeight: 30, accentColor: 'var(--accent)' };
const value: CSSProperties = { width: 38, flex: 'none', textAlign: 'right', fontSize: 12, color: 'var(--ink-2)', fontVariantNumeric: 'tabular-nums' };
