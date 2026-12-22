/**
 * "Where used": a small card that stays beside the paper while the reader steps through every place a symbol or term
 * appears, with the sentence that introduces it at the top.
 */
import { useEffect, useRef, type CSSProperties } from 'react';
import { I } from '../icons';
import { isUnnamed, showable, type Trace, type Use } from '../../lib/papers/trace';

export function TraceCard({ trace, at, phone, loading, onGo, onClose, onAsk, onLookup }: {
  trace: Trace | null; term: string; at: number; phone: boolean; loading: boolean;
  onGo: (i: number) => void; onClose: () => void; onAsk: () => void; onLookup?: () => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { list.current?.querySelector(`[data-use="${at}"]`)?.scrollIntoView({ block: 'nearest' }); }, [at]);
  if (!trace) return null;
  const { uses, definition, term } = trace;
  const pages = new Set(uses.map((u) => u.page)).size;
  const step: CSSProperties = { width: 32, height: 32, border: 'none', borderRadius: 8, background: 'var(--surface-2)', color: 'var(--ink-2)', display: 'grid', placeItems: 'center', padding: 0 };
  const go = (d: number) => { if (uses.length) onGo((Math.max(0, at) + d + uses.length) % uses.length); };
  return (
    <div data-popover role="dialog" aria-label={isUnnamed(term) ? 'Where this symbol is used' : `Where ${term} is used`} className="pr-trace grove-scroll" style={{ maxHeight: phone ? '46dvh' : 'min(560px, calc(100dvh - 140px))' }}>
      <div className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '10px 10px 8px 14px' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: 'var(--read)', fontSize: 20, lineHeight: 1.2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{isUnnamed(term) ? 'This symbol' : term}</div>
          <div aria-live="polite" style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 1 }}>
            {loading ? 'Reading the paper…' : uses.length ? `${uses.length} ${uses.length === 1 ? 'sentence' : 'sentences'} on ${pages} ${pages === 1 ? 'page' : 'pages'}` : 'Not found in the paper’s text'}
          </div>
        </div>
        {uses.length > 1 && <><button aria-label="Previous use" title="Previous use" style={step} onClick={() => go(-1)}><I.chevron size={15} style={{ transform: 'rotate(-90deg)' }} /></button><button aria-label="Next use" title="Next use" style={step} onClick={() => go(1)}><I.chevron size={15} style={{ transform: 'rotate(90deg)' }} /></button></>}
        <button aria-label="Close" title="Close (Esc)" onClick={onClose} style={{ ...step, background: 'transparent' }}><I.close size={15} /></button>
      </div>
      <div ref={list} className="grove-scroll" style={{ overflowY: 'auto', overscrollBehavior: 'contain', padding: '0 8px 8px' }}>
        {!loading && uses.length > 0 && (
          definition ? (
            <button className="pr-row" onClick={() => onGo(uses.indexOf(definition))} style={{ ...row, background: 'color-mix(in srgb, var(--accent) 9%, transparent)', marginBottom: 8, padding: '10px 12px' }}>
              <span className="grove-chrome" style={{ ...cap, color: 'var(--accent)' }}>{definition.score >= 5 ? 'Introduced here' : 'Possibly introduced here'} · p. {definition.page}</span>
              <Quote use={definition} full />
            </button>
          ) : <p style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.5, margin: '2px 6px 10px' }}>No sentence clearly defines it. The first use is below.</p>
        )}
        {isUnnamed(term) && uses.length > 0 && <p style={{ fontSize: 12, color: 'var(--ink-3)', lineHeight: 1.45, margin: '0 6px 8px' }}>This PDF does not say which letter this is, so it shows as ▯ here.</p>}
        {uses.map((u, i) => (
          <button key={i} data-use={i} aria-current={i === at || undefined} className="pr-row" onClick={() => onGo(i)} style={{ ...row, background: i === at ? 'var(--surface-2)' : 'transparent' }}>
            <span className="grove-chrome" style={cap}>p. {u.page}</span>
            <Quote use={u} />
          </button>
        ))}
        {!loading && !uses.length && <p style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.5, margin: '2px 6px 10px' }}>Some formulas are drawn rather than typed, so their symbols cannot be read. Ask AI can still explain it.</p>}
      </div>
      <div className="grove-chrome" style={{ display: 'flex', gap: 6, padding: '8px 10px 10px', borderTop: '1px solid var(--line)' }}>
        <button onClick={onAsk} style={act}><I.ask size={14} />Ask AI what it means</button>
        {onLookup && <button onClick={onLookup} style={act}><I.search size={14} />Look up</button>}
      </div>
    </div>
  );
}

/** A use with the term picked out; long sentences are cut around it. */
function Quote({ use, full }: { use: Use; full?: boolean }) {
  const a = full ? Math.max(0, use.from - 220) : Math.max(0, use.from - 60), b = use.to + (full ? 260 : 80);
  return (
    <span style={{ display: 'block', fontFamily: 'var(--read)', fontSize: full ? 15 : 14, lineHeight: 1.42, color: 'var(--ink)' }}>
      {a > 0 ? '…' : ''}{showable(use.text.slice(a, use.from))}<mark style={{ background: 'rgba(214,158,46,0.42)', color: 'inherit', borderRadius: 2 }}>{showable(use.text.slice(use.from, use.to))}</mark>{showable(use.text.slice(use.to, b))}{b < use.text.length ? '…' : ''}
    </span>
  );
}
const row: CSSProperties = { display: 'block', width: '100%', textAlign: 'left', border: 'none', borderRadius: 10, padding: '8px 10px', cursor: 'pointer' };
const cap: CSSProperties = { display: 'block', fontSize: 11, color: 'var(--ink-3)', fontWeight: 600, marginBottom: 2 };
const act: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 34, padding: '0 11px', border: 'none', borderRadius: 8, background: 'var(--surface-2)', color: 'var(--accent)', fontSize: 12.5, fontWeight: 600 };
