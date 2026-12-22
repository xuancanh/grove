/** What the reader has added inside a printed page: drawings, opened space, and the page itself cut to make room. */
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { I } from '../icons';
import { INK_COLOURS, bounds, replayPlan, strokePath, type Sketch } from '../../lib/papers/ink';
import { cutAt, gapBox, pieces, pushed, shownHeight, shownY, type Cut } from '../../lib/papers/space';
import type { Gap } from '../../lib/papers/store';
import { MIN_SPACE } from './useInk';

export interface Replay { id: number; page: number; sketch?: string }

export const MARGIN_CSS = `
@keyframes prInk { from { stroke-dashoffset: 1; opacity: 1 } to { stroke-dashoffset: 0; opacity: 1 } }
.paper-scroller[data-ink] [data-page], .paper-scroller[data-ink] [data-page] * { user-select: none; -webkit-user-select: none; }
.paper-scroller[data-ink] [data-page] > *:not([data-gap-ui]) { pointer-events: none !important; }
.paper-scroller[data-ink] { cursor: crosshair; }
.paper-scroller[data-ink="eraser"] { cursor: cell; }
.paper-scroller[data-ink="space"] { cursor: row-resize; }
.pr-gap-note { resize: none; border: none; outline: none !important; box-shadow: none !important; overflow: hidden; background: transparent; font-family: var(--read); line-height: 1.5; padding: 0; width: 100%; height: 100%; }
.grove-root textarea.pr-gap-note:focus-visible { outline: none !important; }
.pr-gap-note::placeholder { color: rgba(128,128,128,0.85); }
.paper-scroller[data-ink] .pr-gap-note { pointer-events: none !important; }
.pr-gap-tools { opacity: 0.55; transition: opacity .15s; }
[data-gap-ui]:hover .pr-gap-tools, [data-gap-ui]:focus-within .pr-gap-tools { opacity: 1; }
@media (hover: none) { .pr-gap-tools { opacity: 1; } }
.pr-gap-tools button { height: 28px; min-width: 28px; padding: 0 8px; border: none; border-radius: 7px; background: var(--surface); color: var(--ink-2); font-size: 12px; font-weight: 600; box-shadow: 0 1px 3px rgba(0,0,0,0.2); display: inline-flex; align-items: center; justify-content: center; gap: 4px; }
.pr-gap-grip { position: absolute; left: 50%; bottom: -9px; width: 64px; height: 18px; margin-left: -32px; cursor: ns-resize; display: grid; place-items: center; touch-action: none; }
.pr-gap-grip::before { content: ''; width: 36px; height: 5px; border-radius: 3px; background: rgba(128,128,128,0.55); }
.pr-gap-grip:hover::before, .pr-gap-grip:focus-visible::before { background: var(--accent); }
`;

/** The drawings on a page. `ratio` is the printed page's height over its width. */
export function InkLayer({ sketches, cuts, ratio, dark, replay, flash }: { sketches: Sketch[]; cuts: Cut[]; ratio: number; dark: boolean; replay: Replay | null; flash: string | null }) {
  const view = `0 0 1000 ${(1000 * ratio * shownHeight(cuts)).toFixed(2)}`;
  const down = (s: Sketch): number | null => {
    if (s.gap) return cuts.some((c) => c.id === s.gap) ? gapBox(cuts, s.gap).top * ratio : null;
    const b = bounds(s.strokes);
    return pushed(cuts, b.x + b.w / 2, (b.y + b.h / 2) / ratio) * ratio;
  };
  const placed = sketches.map((s) => ({ s, d: down(s) })).filter((x): x is { s: Sketch; d: number } => x.d != null);
  // In a replay the strokes are drawn again one after another, in the order they were made.
  const again = replay ? placed.filter((x) => !replay.sketch || x.s.id === replay.sketch).flatMap((x) => x.s.strokes) : [];
  const plan = replayPlan(again);
  const when = new Map(again.map((k, i) => [k.id, plan[i]]));
  const layer = (tool: 'pen' | 'marker') => (
    <svg key={tool} aria-hidden viewBox={view} preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none', zIndex: 5, mixBlendMode: tool === 'pen' ? undefined : dark ? 'screen' : 'multiply' }}>
      {placed.map(({ s, d }) => (
        <g key={s.id} transform={`translate(0 ${(d * 1000).toFixed(2)})`} style={flash === s.id ? { filter: 'drop-shadow(0 0 5px var(--accent))' } : undefined}>
          {s.strokes.filter((k) => k.tool === tool).map((k) => {
            const at = when.get(k.id);
            return (
              <path key={at ? `${k.id}-${replay!.id}` : k.id} d={strokePath(k.points)} fill="none" stroke={dark ? INK_COLOURS[k.colour].dark : INK_COLOURS[k.colour].light} strokeWidth={k.width * 1000} strokeLinecap="round" strokeLinejoin="round"
                strokeOpacity={tool === 'marker' ? (dark ? 0.45 : 0.4) : 1} pathLength={at ? 1 : undefined}
                style={at ? { strokeDasharray: '1 2', strokeDashoffset: 1, opacity: 0, animation: `prInk ${at.ms}ms linear ${at.at}ms forwards` } : undefined} />
            );
          })}
        </g>
      ))}
    </svg>
  );
  return (
    <>
      {layer('marker')}{layer('pen')}
      {/* The stroke under the pen is added here by useInk; React leaves its contents alone. */}
      <svg data-live aria-hidden viewBox={view} preserveAspectRatio="none" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none', zIndex: 5 }} />
    </>
  );
}

/** A drawn page shown in pieces, each moved down by the space opened above it. `tick` changes when it is redrawn. */
export function CutSheet({ source, cuts, width, height, tick, filter }: { source: RefObject<HTMLCanvasElement | null>; cuts: Cut[]; width: number; height: number; tick: string | number; filter?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const halves = cuts.some((c) => c.y2 != null && c.y2 !== c.y);
  const mid = Math.round(width / 2);
  const parts = pieces(cuts).flatMap((p) => (halves ? [0, 1] : [0]).map((k) => ({
    left: k ? mid : 0, width: halves ? (k ? width - mid : mid) : width,
    from: Math.round(p.from[k] * height), to: Math.round(p.to[k] * height), top: Math.round((p.from[k] + p.push[k]) * height),
  }))).filter((p) => p.to > p.from);
  const sig = JSON.stringify(parts);
  useLayoutEffect(() => {
    const src = source.current;
    if (!src || src.width < 2 || !box.current) return;
    const k = src.width / width, list = JSON.parse(sig) as typeof parts;
    [...box.current.querySelectorAll('canvas')].forEach((c, i) => {
      const p = list[i];
      if (!p) return;
      c.width = Math.max(1, Math.round(p.width * k));
      c.height = Math.max(1, Math.round((p.to - p.from) * k));
      c.getContext('2d')?.drawImage(src, Math.round(p.left * k), Math.round(p.from * k), c.width, c.height, 0, 0, c.width, c.height);
    });
  }, [sig, tick, width, source]);
  return (
    <div ref={box} aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', filter }}>
      {parts.map((p, i) => <canvas key={i} width={1} height={1} style={{ position: 'absolute', left: p.left, top: p.top, width: p.width, height: p.to - p.from }} />)}
    </div>
  );
}

/** One opened space: somewhere to type and draw, with a grip to make it taller, and ways to fold it or take it out. */
export function GapSpace({ gap, cuts, width, height, dark, used, focus, onChange, onRemove }: {
  gap: Gap; cuts: Cut[]; width: number; height: number; dark: boolean;
  /** It holds a drawing (so removing it asks first). */
  used: boolean; focus: boolean;
  onChange: (patch: Partial<Gap>, undo: 'new' | 'merge' | 'none') => void; onRemove: () => void;
}) {
  const [text, setText] = useState(gap.note);
  const [sure, setSure] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const saved = useRef(gap.note);
  const change = useRef(onChange);
  useEffect(() => { change.current = onChange; });
  // Typed words are kept a moment after the typing stops, and when the space goes off screen.
  const pending = useRef(text);
  useEffect(() => { pending.current = text; });
  const keep = () => { if (pending.current !== saved.current) { saved.current = pending.current; change.current({ note: pending.current }, 'none'); } };
  useEffect(() => { const t = window.setTimeout(keep, 500); return () => window.clearTimeout(t); }, [text]);
  useEffect(() => () => keep(), []);
  useEffect(() => { if (focus) area.current?.focus({ preventScroll: true }); }, [focus]);
  useEffect(() => { if (!sure) return; const t = window.setTimeout(() => setSure(false), 4000); return () => window.clearTimeout(t); }, [sure]);
  const g = gapBox(cuts, gap.id);
  // Typing past the end makes the space taller.
  useEffect(() => {
    const el = area.current;
    if (!el || el.scrollHeight <= el.clientHeight + 2) return;
    change.current({ h: gap.h + (el.scrollHeight - el.clientHeight + 20) / height }, 'none');
  }, [text, gap.h, height]);
  const paper = dark ? '#1f2022' : '#fbfaf6', dot = dark ? 'rgba(255,255,255,0.13)' : 'rgba(40,50,70,0.16)', step = Math.max(12, width / 42);
  const halves = (gap.y2 != null && gap.y2 !== gap.y ? [0, 1] : [null]).map((k) => {
    const x = k ? 0.75 : 0.25;
    return { key: k ?? 2, left: k ? '50%' : 0, width: k == null ? '100%' : '50%', top: (shownY(cuts, x, cutAt(gap, x)) - gap.h) * height };
  });
  const pull = (e: React.PointerEvent) => {
    e.preventDefault(); e.stopPropagation();
    const y0 = e.clientY, h0 = gap.h, grip = e.currentTarget as HTMLElement, k = grip.closest('[data-page]')!.getBoundingClientRect().height / (shownHeight(cuts) * height);
    let first = true;
    grip.setPointerCapture(e.pointerId);
    const move = (m: PointerEvent) => { change.current({ h: Math.max(MIN_SPACE, h0 + (m.clientY - y0) / (height * k)) }, first ? 'new' : 'merge'); first = false; };
    const end = () => { grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', end); grip.removeEventListener('pointercancel', end); };
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  };
  return (
    <>
      {halves.map((h) => (
        <div key={h.key} aria-hidden data-gap style={{ position: 'absolute', left: h.left, width: h.width, top: h.top, height: gap.h * height, background: `radial-gradient(${dot} 1px, transparent 1.4px) 0 0 / ${step}px ${step}px ${paper}`, boxShadow: `inset 0 6px 8px -8px rgba(0,0,0,${dark ? 0.9 : 0.35}), inset 0 -6px 8px -8px rgba(0,0,0,${dark ? 0.9 : 0.35})`, pointerEvents: 'none' }} />
      ))}
      <div data-gap data-gap-ui data-gap-id={gap.id} data-popover style={{ position: 'absolute', left: 0, right: 0, top: g.top * height, height: g.height * height, zIndex: 4, pointerEvents: 'none' }}>
        <div style={{ position: 'absolute', inset: `10px ${Math.max(16, width * 0.08)}px 12px`, pointerEvents: 'none' }}>
          <textarea ref={area} className="pr-gap-note" aria-label={`Notes in the space on page ${gap.page}`} placeholder={used ? '' : 'Work it out here: type, or draw with the pen'} value={text}
            onChange={(e) => setText(e.target.value)} onBlur={keep} onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); } }}
            style={{ fontSize: Math.max(13, width * 0.0185), color: dark ? '#eceae4' : '#22262b', pointerEvents: 'auto' }} />
        </div>
        <div className="pr-gap-tools grove-chrome" style={{ position: 'absolute', right: 6, top: 6, display: 'flex', gap: 4, pointerEvents: 'auto' }}>
          <button onClick={() => { keep(); onChange({ folded: true }, 'new'); }} title="Fold this space away; what is in it is kept">Fold</button>
          <button aria-label={sure ? 'Remove it and what is in it' : 'Remove this space'} title="Remove this space and what is in it" onClick={() => { if ((used || text.trim()) && !sure) setSure(true); else onRemove(); }} style={sure ? { color: '#c4352b' } : undefined}>
            {sure ? 'Remove with contents?' : <I.trash size={14} />}
          </button>
        </div>
        <div className="pr-gap-grip" role="slider" tabIndex={0} aria-label="Height of the space" aria-orientation="vertical" aria-valuenow={Math.round(gap.h * 100)} aria-valuemin={MIN_SPACE * 100} title="Drag to make more or less room"
          onPointerDown={pull} style={{ pointerEvents: 'auto' }}
          onKeyDown={(e) => { const d = e.key === 'ArrowDown' ? 0.03 : e.key === 'ArrowUp' ? -0.03 : 0; if (d) { e.preventDefault(); onChange({ h: Math.max(MIN_SPACE, gap.h + d) }, 'new'); } }} />
      </div>
    </>
  );
}

/** Where a folded space is: a thin line and a tab that opens it again. */
export function GapFold({ gap, cuts, height, onOpen }: { gap: Gap; cuts: Cut[]; height: number; onOpen: () => void }) {
  const y = gap.y2 ?? gap.y;
  const what = gap.note.trim().replace(/\s+/g, ' ');
  return (
    <button data-gap-ui data-popover onClick={onOpen} aria-label="Open the folded space here" title={what ? `Folded space: ${what.slice(0, 90)}` : 'Folded space: open it'}
      style={{ position: 'absolute', right: -4, top: shownY(cuts, 0.75, y) * height - 11, height: 22, width: 34, zIndex: 4, border: 'none', borderRadius: 11, background: 'var(--accent)', color: 'var(--accent-ink)', display: 'grid', placeItems: 'center', padding: 0, boxShadow: '0 1px 4px rgba(0,0,0,0.25)' }}>
      <I.space size={13} />
    </button>
  );
}

/** A small picture of a sketch, for lists. */
export function SketchThumb({ sketch, dark, size = 56 }: { sketch: Sketch; dark: boolean; size?: number }) {
  const b = bounds(sketch.strokes), pad = 0.012;
  const w = Math.max(b.w, 0.04) + 2 * pad, h = Math.max(b.h, 0.04) + 2 * pad;
  return (
    <svg aria-hidden width={size} height={size} viewBox={`${((b.x + b.w / 2 - w / 2) * 1000).toFixed(1)} ${((b.y + b.h / 2 - h / 2) * 1000).toFixed(1)} ${(w * 1000).toFixed(1)} ${(h * 1000).toFixed(1)}`} style={{ flex: 'none', borderRadius: 8, background: 'var(--surface-2)' }}>
      {sketch.strokes.map((k) => <path key={k.id} d={strokePath(k.points)} fill="none" stroke={dark ? INK_COLOURS[k.colour].dark : INK_COLOURS[k.colour].light} strokeWidth={Math.max(k.width, Math.max(w, h) * 0.018) * 1000} strokeOpacity={k.tool === 'marker' ? 0.4 : 1} strokeLinecap="round" strokeLinejoin="round" />)}
    </svg>
  );
}
