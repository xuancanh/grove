/**
 * The reading popovers shared by the paper reader and the library article reader: a floating panel that points at
 * the text (a bottom sheet on phones), the menu for a new selection (tags, note, Ask AI, look up), and the editor
 * for an existing highlight (tag, note, delete).
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { I } from '../icons';
import { fieldStyle, linkBtn, primaryBtn } from '../ui';
import { PAPER_TAGS, type Annotation, type PaperTag } from '../../lib/papers/store';

const TAGS = Object.keys(PAPER_TAGS) as PaperTag[];

/** Where a popover points: x centre, y just below the target, top of the target (to flip above when there is no room). */
export type At = { x: number; y: number; top?: number };

/**
 * A popover that points at something in the reader. On wide screens it sits under its target, measured so it stays
 * on screen (it flips above when there is no room below). On phones it is a bottom sheet; `modal` adds a backdrop
 * that closes it (left out for the selection menu, so the selection and its handles stay usable).
 */
export function Floating({ at, width, label, phone, modal = true, onClose, children, keepSelection, onPointerEnter, onPointerLeave }: {
  at: At; width: number; label: string; phone: boolean; modal?: boolean; onClose: () => void; children: ReactNode; keepSelection?: boolean;
  /** Hover cards: the pointer moving into the card keeps it open. */
  onPointerEnter?: () => void; onPointerLeave?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (phone || !el) return;
    const place = () => {
      const h = el.offsetHeight, vw = window.innerWidth, vh = window.innerHeight;
      const left = Math.max(8, Math.min(at.x - width / 2, vw - width - 8));
      let top = at.y + 8;
      if (top + h > vh - 8) {
        const above = (at.top ?? at.y - 24) - h - 8;
        top = above >= 8 ? above : Math.max(8, vh - h - 8);
      }
      setPos((p) => (p && p.left === left && p.top === top ? p : { left, top }));
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [at.x, at.y, at.top, phone, width]);
  const hold = keepSelection ? (e: React.PointerEvent) => e.preventDefault() : undefined;
  if (phone) {
    return (
      <>
        {modal && <div aria-hidden onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 69, background: 'rgba(0,0,0,0.28)', animation: 'groveFadeIn .2s both' }} />}
        <div data-popover role="dialog" aria-label={label} className="pr-sheet" onPointerDown={hold} onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}
          style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 70, maxHeight: '80dvh', overflowY: 'auto', overscrollBehavior: 'contain',
            background: 'var(--surface)', borderTop: '1px solid var(--line-2)', borderRadius: '18px 18px 0 0', boxShadow: '0 -16px 40px -18px rgba(0,0,0,0.45)',
            padding: '6px 14px calc(14px + env(safe-area-inset-bottom, 0px))', animation: 'groveSheetUp .26s cubic-bezier(.2,.8,.2,1) both' }}>
          <Grabber />
          {children}
        </div>
      </>
    );
  }
  return (
    <div ref={box} data-popover role="dialog" aria-label={label} className={pos ? 'pr-pop' : undefined} onPointerDown={hold} onPointerEnter={onPointerEnter} onPointerLeave={onPointerLeave}
      style={{ position: 'fixed', left: pos?.left ?? 0, top: pos?.top ?? 0, opacity: pos ? 1 : 0, pointerEvents: pos ? undefined : 'none', width, zIndex: 70, maxHeight: 'calc(100vh - 16px)', overflowY: 'auto',
        background: 'var(--surface)', border: '1px solid var(--line-2)', borderRadius: 12, boxShadow: '0 16px 40px -14px rgba(0,0,0,0.45)', padding: 8,
        animation: pos ? 'groveScaleIn .14s both' : undefined }}>
      {children}
    </div>
  );
}

export const Grabber = () => <div aria-hidden style={{ width: 36, height: 5, borderRadius: 3, background: 'var(--line-2)', margin: '2px auto 10px' }} />;

/** The menu for a fresh selection: highlight with a tag, highlight and write a note, ask AI, look a short phrase up. */
export function NewHighlight({ at, short, phone, onPick, onCancel, onAsk, onLookup, onTranslate, onTrace, onSpace, onListen }: {
  at: At; short: boolean; phone: boolean; onPick: (t: PaperTag, note?: boolean) => void; onCancel: () => void; onAsk: () => void; onLookup: () => void; onTranslate?: () => void;
  /** Papers: where the term is used, room to write under the passage, and reading aloud from it. */
  onTrace?: () => void; onSpace?: () => void; onListen?: () => void;
}) {
  const big = phone ? { minHeight: 44, fontSize: 14 } : {};
  const more = !!(onTrace || onSpace || onListen);
  const act: CSSProperties = { ...tagBtn, ...big, color: 'var(--accent)', whiteSpace: 'nowrap' };
  const cancel = <button onClick={onCancel} aria-label="Cancel" title="Cancel (Esc)" style={{ ...tagBtn, ...big, marginLeft: 'auto', color: 'var(--ink-3)', width: phone ? 44 : 32, justifyContent: 'center', padding: 0 }}><I.close size={15} /></button>;
  return (
    <Floating at={at} width={more ? 404 : 372} label="Highlight selection" phone={phone} modal={false} onClose={onCancel} keepSelection>
      <div className="grove-chrome" style={{ display: 'grid', gridTemplateColumns: more ? 'repeat(4, 1fr) auto' : 'repeat(4, 1fr)', gap: 2 }}>
        {TAGS.map((t) => (
          <button key={t} onClick={() => onPick(t)} title={`Highlight as ${PAPER_TAGS[t].label.toLowerCase()}`}
            style={{ ...tagBtn, ...big, justifyContent: 'center', whiteSpace: 'nowrap', flexDirection: phone ? 'column' : 'row', gap: phone ? 4 : 6, padding: phone ? '8px 2px' : '7px 4px' }}>
            <span style={{ width: 12, height: 12, borderRadius: 6, background: PAPER_TAGS[t].color, flex: 'none' }} />{PAPER_TAGS[t].label}
          </button>
        ))}
        {more && cancel}
      </div>
      <div className="grove-chrome" style={{ display: more ? 'grid' : 'flex', gridTemplateColumns: 'repeat(3, 1fr)', alignItems: 'center', gap: 2, borderTop: '1px solid var(--line)', marginTop: 4, paddingTop: 4 }}>
        <button onClick={() => onPick('key', true)} style={act}><I.note size={15} />Note</button>
        <button onClick={onAsk} style={act}><I.ask size={15} />Ask AI</button>
        {short && <button onClick={onLookup} style={act}><I.search size={15} />Look up</button>}
        {onTranslate && <button onClick={onTranslate} style={act}><I.translate size={15} />Translate</button>}
        {onTrace && <button onClick={onTrace} title="Where it is defined, and everywhere it is used" style={act}><I.trace size={15} />Where used</button>}
        {onSpace && <button onClick={onSpace} title="Open blank space under this passage to work in" style={act}><I.space size={15} />Open space</button>}
        {onListen && <button onClick={onListen} title="Read aloud from here" style={act}><I.headphones size={15} />Listen</button>}
        {!more && cancel}
      </div>
    </Floating>
  );
}

/** Edits a highlight: its tag, its note (saved on blur, on Done and when the editor closes) or deletes it. */
export function EditHighlight({ ann, at, phone, focus, onClose, onTag, onNote, onDelete }: {
  ann: Annotation; at: At; phone: boolean; focus?: boolean; onClose: () => void;
  onTag: (t: PaperTag) => void; onNote: (note: string) => void; onDelete: () => void;
}) {
  const [note, setNote] = useState(ann.note);
  const saved = useRef(ann.note);
  const save = () => { if (note !== saved.current) { saved.current = note; onNote(note); } };
  const latest = useRef(save);
  useEffect(() => { latest.current = save; });
  useEffect(() => () => latest.current(), []);
  return (
    <Floating at={at} width={372} label="Edit highlight" phone={phone} onClose={() => { save(); onClose(); }}>
      <div className="grove-chrome" style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 2, marginBottom: 6 }}>
        {TAGS.map((t) => (
          <button key={t} onClick={() => onTag(t)} aria-pressed={ann.tag === t}
            style={{ ...tagBtn, justifyContent: 'center', whiteSpace: 'nowrap', padding: '6px 4px', minHeight: phone ? 40 : undefined, background: ann.tag === t ? 'var(--surface-2)' : 'transparent', fontWeight: ann.tag === t ? 650 : 500 }}>
            <span style={{ width: 10, height: 10, borderRadius: 5, background: PAPER_TAGS[t].color, flex: 'none' }} />{PAPER_TAGS[t].label}
          </button>
        ))}
      </div>
      <blockquote style={{ fontFamily: 'var(--read)', fontSize: 14, color: 'var(--ink-2)', maxHeight: 76, overflow: 'auto', margin: '0 0 8px', padding: '0 4px 0 10px', borderLeft: `3px solid ${PAPER_TAGS[ann.tag].color}`, lineHeight: 1.45 }}>{ann.text}</blockquote>
      <textarea autoFocus={!phone || !!focus} aria-label="Note" value={note} placeholder="Your note on this passage" rows={phone ? 3 : 4}
        onChange={(e) => setNote(e.target.value)} onBlur={save}
        style={{ ...fieldStyle, fontSize: 13.5, resize: 'vertical', lineHeight: 1.45, padding: '9px 11px' }} />
      <div className="grove-chrome" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
        <button style={{ ...linkBtn, color: 'var(--ink-3)', fontWeight: 500, minHeight: 36, padding: '0 6px' }} onClick={() => { saved.current = note; onDelete(); onClose(); }}><I.trash size={14} />Delete</button>
        <button style={{ ...primaryBtn, padding: '8px 16px', fontSize: 13 }} onClick={() => { save(); onClose(); }}>Done</button>
      </div>
    </Floating>
  );
}

export const tagBtn: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 9px', borderRadius: 8, border: 'none',
  background: 'transparent', color: 'var(--ink)', fontSize: 12.5, fontWeight: 500,
};
