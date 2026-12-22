/** The drawing tools: a bar at the foot of the printed page while drawing is on. */
import { useState, type CSSProperties } from 'react';
import { I } from '../icons';
import { INK_COLOURS, INK_WIDTHS, type InkColour } from '../../lib/papers/ink';
import type { InkSettings, Tool } from './useInk';

const PREF = 'grove.papers.ink';
export const loadInk = (): InkSettings => {
  const base: InkSettings = { tool: 'pen', colour: 'ink', markerColour: 'amber', width: INK_WIDTHS[1], finger: true };
  try {
    const s = JSON.parse(localStorage.getItem(PREF) ?? '{}') as Partial<InkSettings>;
    return {
      ...base, tool: s.tool === 'marker' ? 'marker' : 'pen',
      colour: s.colour && s.colour in INK_COLOURS ? s.colour : base.colour, markerColour: s.markerColour && s.markerColour in INK_COLOURS ? s.markerColour : base.markerColour,
      width: INK_WIDTHS.includes(s.width ?? 0) ? s.width! : base.width, finger: s.finger !== false,
    };
  } catch { return base; }
};
export const saveInk = (s: InkSettings) => { try { localStorage.setItem(PREF, JSON.stringify(s)); } catch { /* storage blocked */ } };

const TOOLS: [Tool, string, keyof typeof I, string][] = [
  ['pen', 'Pen', 'pen', 'Pen (hold Shift for a straight line)'], ['marker', 'Highlighter', 'highlight', 'Highlighter (hold Shift for a straight line)'],
  ['eraser', 'Eraser', 'eraser', 'Eraser: removes whole strokes'], ['space', 'Open space', 'space', 'Open space: click between two lines, or drag down for more'],
];

export function InkBar({ settings, onSettings, dark, phone, canUndo, canRedo, onUndo, onRedo, shown, onShown, onReplay, hasInk, onDone }: {
  settings: InkSettings; onSettings: (s: InkSettings) => void; dark: boolean; phone: boolean;
  canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void;
  shown: boolean; onShown: (on: boolean) => void; onReplay: () => void; hasInk: boolean; onDone: () => void;
}) {
  const [touch] = useState(() => window.matchMedia('(any-pointer: coarse)').matches);
  const set = (p: Partial<InkSettings>) => onSettings({ ...settings, ...p });
  const draws = settings.tool === 'pen' || settings.tool === 'marker';
  const colour = settings.tool === 'marker' ? settings.markerColour : settings.colour;
  const size = phone ? 40 : 36;
  const btn: CSSProperties = { width: size, height: size, border: 'none', borderRadius: 9, background: 'transparent', color: 'var(--ink-2)', display: 'grid', placeItems: 'center', padding: 0, flex: 'none' };
  return (
    <div data-popover role="toolbar" aria-label="Drawing tools" className="pr-float grove-chrome">
      <div style={{ display: 'flex', gap: 1 }}>
        {TOOLS.map(([t, label, icon, tip]) => {
          const Icon = I[icon];
          return <button key={t} className="pr-icon" aria-label={label} title={tip} aria-pressed={settings.tool === t} onClick={() => set({ tool: t })} style={btn}><Icon size={18} /></button>;
        })}
      </div>
      {/* Always there, so the bar keeps its place under the pointer; picking one goes back to the pen. */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, opacity: draws ? 1 : 0.45 }}>
          {!phone && <i className="pr-float-sep" />}
          <div role="radiogroup" aria-label="Colour" style={{ display: 'flex', gap: phone ? 2 : 0 }}>
            {(Object.keys(INK_COLOURS) as InkColour[]).map((c) => (
              <button key={c} role="radio" aria-checked={colour === c} aria-label={dark && c === 'ink' ? 'White' : INK_COLOURS[c].label} title={dark && c === 'ink' ? 'White' : INK_COLOURS[c].label}
                onClick={() => set(settings.tool === 'marker' ? { markerColour: c } : { colour: c, tool: 'pen' })} style={{ ...btn, width: 30 }}>
                <span style={{ width: 18, height: 18, borderRadius: 9, background: dark ? INK_COLOURS[c].dark : INK_COLOURS[c].light, boxShadow: colour === c ? '0 0 0 2px var(--surface), 0 0 0 4px var(--accent)' : 'inset 0 0 0 1px rgba(128,128,128,0.4)' }} />
              </button>
            ))}
          </div>
          {!phone && <i className="pr-float-sep" />}
          <div role="radiogroup" aria-label="Thickness" style={{ display: 'flex' }}>
            {INK_WIDTHS.map((w, i) => (
              <button key={w} role="radio" aria-checked={settings.width === w} aria-label={['Thin', 'Medium', 'Thick'][i]} title={['Thin', 'Medium', 'Thick'][i]} className="pr-icon" onClick={() => set({ width: w, tool: draws ? settings.tool : 'pen' })}
                style={{ ...btn, width: 30, background: settings.width === w ? 'var(--surface-2)' : 'transparent' }}>
                <span style={{ width: 5 + i * 4, height: 5 + i * 4, borderRadius: 8, background: 'currentColor' }} />
              </button>
            ))}
          </div>
      </div>
      {!phone && <i className="pr-float-sep" />}
      <div style={{ display: 'flex', gap: 1 }}>
        <button className="pr-icon" aria-label="Undo" title="Undo (⌘Z)" disabled={!canUndo} onClick={onUndo} style={{ ...btn, opacity: canUndo ? 1 : 0.35 }}><I.undo size={17} /></button>
        <button className="pr-icon" aria-label="Redo" title="Redo (⇧⌘Z)" disabled={!canRedo} onClick={onRedo} style={{ ...btn, opacity: canRedo ? 1 : 0.35 }}><I.undo size={17} style={{ transform: 'scaleX(-1)' }} /></button>
        {hasInk && <button className="pr-icon" aria-label="Replay this page's drawing" title="Watch this page's drawing being made again" onClick={onReplay} style={btn}><I.play size={16} /></button>}
        {hasInk && <button className="pr-icon" aria-label={shown ? 'Hide drawings' : 'Show drawings'} title={shown ? 'Hide drawings' : 'Show drawings'} aria-pressed={!shown} onClick={() => onShown(!shown)} style={btn}>{shown ? <I.eye size={17} /> : <I.eyeOff size={17} />}</button>}
        {touch && <button className="pr-icon" aria-label="Draw with a finger" title={settings.finger ? 'Fingers draw. Tap to scroll with them instead.' : 'Fingers scroll. Tap to draw with them.'} aria-pressed={settings.finger} onClick={() => set({ finger: !settings.finger })} style={btn}><I.finger size={18} /></button>}
      </div>
      <button onClick={onDone} title="Stop drawing (Esc)" style={{ height: size - 4, padding: '0 14px', border: 'none', borderRadius: 9, background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 13, fontWeight: 650, flex: 'none' }}>Done</button>
    </div>
  );
}
