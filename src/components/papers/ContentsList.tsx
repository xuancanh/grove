/**
 * The paper reader's table of contents (a tab of the side panel, a bottom sheet on phones), the hook that follows
 * the section being read, and the card a section heading opens with the reading guide's summary of it.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { I } from '../icons';
import { Floating, type At } from './Popovers';
import { bare, currentEntry, entryAt, fold, guideSectionFor, type Outline, type OutlineEntry } from '../../lib/papers/outline';
import type { Guide } from '../../lib/papers/guide';

const SOURCE_NOTE: Record<Outline['source'], string> = {
  pdf: "From the PDF's bookmarks",
  guide: "The reading guide's sections",
  detected: 'Detected from the text: may be imperfect',
};

/** The guide section each entry stands for, listed under the first entry that matches it. */
function useSummaries(outline: Outline | null | undefined, guide: Guide | null | undefined) {
  return useMemo(() => {
    const out = new Map<number, { index: number; parent: boolean }>();
    if (!outline || !guide) return out;
    const used = new Set<number>();
    outline.entries.forEach((e, i) => {
      const s = e.section != null ? { index: e.section, parent: false } : guideSectionFor(guide, e.title, e.page);
      if (!s || s.parent || used.has(s.index)) return;
      used.add(s.index);
      out.set(i, s);
    });
    return out;
  }, [outline, guide]);
}

export function ContentsList({ outline, current, guide, phone, onJump, onNotes }: {
  /** undefined while it is being worked out, null when the document has none. */
  outline: Outline | null | undefined;
  current: number;
  guide: Guide | null | undefined;
  phone: boolean;
  onJump: (e: OutlineEntry, i: number) => void;
  /** Opens the reading guide at one of its sections. */
  onNotes: (section: number) => void;
}) {
  const summaries = useSummaries(outline, guide);
  const [open, setOpen] = useState<number | null>(null);
  const list = useRef<HTMLElement>(null);
  // Keep the section being read in sight as the reader scrolls the paper.
  useEffect(() => {
    if (current < 0) return;
    list.current?.querySelector<HTMLElement>(`[data-entry="${current}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [current]);

  if (outline === undefined) {
    return (
      <div aria-busy="true" aria-label="Finding the sections" style={{ padding: '14px 18px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {[70, 52, 64, 48, 58, 40].map((w, i) => <div key={i} className="grove-skel" style={{ height: 12, width: `${w}%`, marginLeft: i % 3 === 2 ? 14 : 0 }} />)}
        <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>Finding the sections…</div>
      </div>
    );
  }
  if (!outline || !outline.entries.length) {
    return (
      <div style={{ padding: '28px 22px', textAlign: 'center', color: 'var(--ink-2)' }}>
        <div style={{ display: 'flex', justifyContent: 'center', color: 'var(--ink-3)', marginBottom: 10 }}><I.contents size={24} /></div>
        <div style={{ fontFamily: 'var(--read)', fontSize: 18, color: 'var(--ink)' }}>No sections found</div>
        <p style={{ fontSize: 13.5, lineHeight: 1.55, margin: '8px 0 0' }}>This document has no bookmarks and no headings Grove could pick out. Type a page number in the toolbar to move around.</p>
      </div>
    );
  }
  return (
    <nav ref={list} aria-label="Contents" style={{ padding: '6px 8px 24px' }}>
      <div className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--ink-3)', padding: '4px 10px 6px' }}>
        <span>{SOURCE_NOTE[outline.source]}</span>
        <span style={{ marginLeft: 'auto', fontVariantNumeric: 'tabular-nums' }}>{outline.entries.length}</span>
      </div>
      {outline.entries.map((e, i) => {
        const here = i === current;
        const s = summaries.get(i);
        const summary = s ? guide?.sections[s.index]?.summary : undefined;
        const notes = s ? guide?.sections[s.index]?.notes.length ?? 0 : 0;
        const expanded = open === i && !!summary;
        const depth = Math.min(e.depth, 2);
        return (
          <div key={i} data-entry={i} style={{ position: 'relative', borderRadius: 9, background: here ? 'var(--surface-2)' : 'transparent' }}>
            <button className="pr-row" aria-current={here ? 'location' : undefined} onClick={() => onJump(e, i)}
              style={{ display: 'flex', alignItems: 'baseline', gap: 8, width: '100%', textAlign: 'left', border: 'none', background: 'transparent', borderRadius: 9,
                padding: `${depth ? 6 : 8}px ${summary ? 34 : 10}px ${depth ? 6 : 8}px ${10 + depth * 14}px`, minHeight: phone ? 42 : 34, color: here || depth === 0 ? 'var(--ink)' : 'var(--ink-2)', cursor: 'pointer' }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: depth === 0 ? 13.5 : depth === 1 ? 13 : 12.5, fontWeight: here ? 600 : depth === 0 ? 500 : 400, lineHeight: 1.35 }}>{e.title}</span>
                {summary && !expanded && (
                  <span style={{ display: 'block', fontSize: 12, lineHeight: 1.4, color: 'var(--ink-3)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{summary}</span>
                )}
              </span>
              <span style={{ fontSize: 11, color: 'var(--ink-3)', fontFamily: 'var(--mono)', fontVariantNumeric: 'tabular-nums', flex: 'none' }}>{e.page}</span>
            </button>
            {summary && (
              <button aria-label={expanded ? 'Hide the summary' : 'Show the summary'} aria-expanded={expanded} title={expanded ? 'Hide the summary' : 'Summary from the reading guide'}
                onClick={() => setOpen(expanded ? null : i)}
                style={{ position: 'absolute', right: 2, top: phone ? 5 : 3, width: 30, height: 30, borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--ink-3)', display: 'grid', placeItems: 'center', padding: 0 }}>
                <span style={{ display: 'inline-flex', transform: expanded ? 'rotate(-90deg)' : 'rotate(90deg)', transition: 'transform .15s' }}><I.chevron size={13} /></span>
              </button>
            )}
            {expanded && (
              <div style={{ padding: `0 12px 10px ${10 + depth * 14}px` }}>
                <p style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--ink-2)', margin: '0 0 6px' }}>{summary}</p>
                {notes > 0 && (
                  <button onClick={() => onNotes(s!.index)} style={linkish}>Show {notes} guide {notes === 1 ? 'note' : 'notes'}<I.arrowRight size={12} /></button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

/**
 * The entry being read, followed as the reader scrolls: the reading line is a third of the way down the screen. In
 * the text view, the last heading above that line names it when it matches an entry; otherwise (and on the printed
 * page) the entry is the last one starting above the line, by page and height on the page.
 */
export function useCurrentEntry(scroller: React.RefObject<HTMLElement | null>, entries: OutlineEntry[] | undefined, view: 'page' | 'text', ready: boolean) {
  const [current, setCurrent] = useState(-1);
  // After a jump from the contents, the entry jumped to stays current until the reader scrolls away from it (a
  // short section can sit just above the next one, which would otherwise be marked).
  const pinned = useRef<{ i: number; until: number; top: number } | null>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el || !entries?.length || !ready) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const pin = pinned.current;
      if (pin) {
        if (Date.now() < pin.until) pin.top = el.scrollTop;
        if (Math.abs(el.scrollTop - pin.top) < 40) { setCurrent(pin.i); return; }
        pinned.current = null;
      }
      const box = el.getBoundingClientRect();
      const mid = box.top + el.clientHeight * 0.35;
      let node: HTMLElement | null = null;
      for (const n of el.querySelectorAll<HTMLElement>('[data-page]')) {
        if (n.getBoundingClientRect().top <= mid) node = n; else break;
      }
      if (!node) { setCurrent(-1); return; }
      const r = node.getBoundingClientRect();
      const page = +node.dataset.page!;
      if (view === 'text') {
        let heading: HTMLElement | null = null;
        for (const h of el.querySelectorAll<HTMLElement>('.paper-textview h2, .paper-textview h3, .paper-textview h4, .paper-textview h5')) {
          if (h.getBoundingClientRect().top <= mid) heading = h; else break;
        }
        const hp = +(heading?.closest<HTMLElement>('[data-page]')?.dataset.page ?? 0);
        const i = heading ? entryForHeading(entries, heading.textContent ?? '', hp) : -1;
        // A matched heading counts unless a later entry starts on a page already reached.
        if (i >= 0 && !entries.some((e, k) => k > i && e.page < page)) { setCurrent(i); return; }
        setCurrent(currentEntry(entries, page, entries.some((e) => e.page === page && e.y != null) ? 0 : (mid - r.top) / Math.max(1, r.height)));
        return;
      }
      // A jump puts a heading a little below the reading line (scrollToPage leaves room above it): count it as reached.
      setCurrent(currentEntry(entries, page, (mid + 48 - r.top) / Math.max(1, r.height)));
    };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(update); };
    frame = requestAnimationFrame(update);
    el.addEventListener('scroll', onScroll, { passive: true });
    const t = window.setInterval(onScroll, 1500); // pages reflowing under a still screen
    return () => { el.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); window.clearInterval(t); };
  }, [scroller, entries, view, ready]);
  const pin = (i: number) => { pinned.current = { i, until: Date.now() + 2600, top: -1e9 }; setCurrent(i); };
  return [entries?.length && ready ? current : -1, pin] as const;
}

/**
 * On the printed page, a mouse over a section heading shows a pointer (a click opens the heading's card). Marks the
 * scroller with data-over-heading; the reader's styles turn the text layer's cursor into a pointer there.
 */
export function useHeadingHover(scroller: React.RefObject<HTMLElement | null>, entries: OutlineEntry[] | undefined, on: boolean) {
  useEffect(() => {
    const el = scroller.current;
    if (!el || !on || !entries?.some((e) => e.box)) return;
    let over = false;
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.buttons) return;
      const node = (e.target as HTMLElement | null)?.closest<HTMLElement>('[data-page]');
      let hit = false;
      if (node) {
        const r = node.getBoundingClientRect();
        hit = entryAt(entries, +node.dataset.page!, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height) >= 0;
      }
      if (hit !== over) { over = hit; if (hit) el.dataset.overHeading = ''; else delete el.dataset.overHeading; }
    };
    el.addEventListener('pointermove', move, { passive: true });
    return () => { el.removeEventListener('pointermove', move); delete el.dataset.overHeading; };
  }, [scroller, entries, on]);
}

/** The entry a heading shown in the text view stands for: same words (or the start of them), on or near its page. */
export function entryForHeading(entries: OutlineEntry[], text: string, page: number) {
  const t = fold(text);
  if (t.length < 2) return -1;
  let best = -1;
  entries.forEach((e, i) => {
    if (Math.abs(e.page - page) > 1) return;
    const k = fold(e.title), first = fold(e.title.split(/\s+(?:and|to)\s+|[,:;]\s+/)[0]);
    const kb = bare(e.title), tb = bare(text);
    const same = k === t || (k.length >= 4 && (t.startsWith(k.slice(0, 28)) || k.startsWith(t))) || (first.length >= 4 && t.startsWith(first.slice(0, 28)))
      || (kb.length >= 6 && (tb.startsWith(kb.slice(0, 28)) || (tb.length >= 6 && kb.startsWith(tb))));
    if (same && (best < 0 || Math.abs(e.page - page) < Math.abs(entries[best].page - page))) best = i;
  });
  return best;
}

/** The heading the text view shows for an entry, once its page has been reflowed. */
export function textHeadingFor(root: HTMLElement | null, entries: OutlineEntry[], i: number): HTMLElement | null {
  const e = entries[i];
  if (!root || !e) return null;
  for (const n of [e.page, e.page - 1, e.page + 1]) {
    const sec = root.querySelector<HTMLElement>(`.paper-textview section[data-page="${n}"]`);
    if (!sec) continue;
    for (const h of sec.querySelectorAll<HTMLElement>('h2, h3, h4, h5')) if (entryForHeading(entries, h.textContent ?? '', n) === i) return h;
  }
  return null;
}

/**
 * The guide section for a heading: its own, else the one for the nearest enclosing entry of the outline (a
 * sub-section the guide covers within its section), marked as a parent's.
 */
function sectionForEntry(guide: Guide, entries: OutlineEntry[] | undefined, open: HeadingOpen) {
  const own = guideSectionFor(guide, open.title, open.page);
  if (own || !entries || open.entry < 0) return own;
  let depth = entries[open.entry]?.depth ?? 0;
  for (let k = open.entry - 1; k >= 0 && depth > 0; k--) {
    if (entries[k].depth >= depth) continue;
    depth = entries[k].depth;
    const up = guideSectionFor(guide, entries[k].title, entries[k].page);
    if (up) return { index: up.index, parent: true };
  }
  return null;
}

export interface HeadingOpen { title: string; page: number; entry: number; at: At }

/**
 * A section heading's card: the reading guide's summary of the section, how many guide notes it has (with a way to
 * see them), or an offer to have Ask AI summarise it when the guide has nothing on it.
 */
export function HeadingCard({ open, guide, entries, phone, onClose, onNotes, onAsk }: {
  open: HeadingOpen; guide: Guide | null | undefined; entries?: OutlineEntry[]; phone: boolean; onClose: () => void; onNotes: (section: number) => void; onAsk: () => void;
}) {
  const s = guide ? sectionForEntry(guide, entries, open) : null;
  const section = s ? guide!.sections[s.index] : undefined;
  const notes = section?.notes.length ?? 0;
  const btn: CSSProperties = { display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '6px 10px', borderRadius: 8, border: 'none', background: 'var(--surface-2)', color: 'var(--ink)', fontSize: 12.5, fontWeight: 500, minHeight: phone ? 44 : 32, flex: phone ? 1 : undefined, cursor: 'pointer' };
  return (
    <Floating at={open.at} width={360} label={`Section: ${open.title}`} phone={phone} onClose={onClose}>
      <div className="grove-chrome" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '2px 2px 6px 4px' }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 11.5, color: 'var(--ink-3)', fontWeight: 600, letterSpacing: '0.02em' }}>Section · p. {open.page}</div>
          <div style={{ fontFamily: 'var(--read)', fontSize: 16, lineHeight: 1.3, color: 'var(--ink)', marginTop: 2 }}>{open.title}</div>
        </div>
        <button aria-label="Close" onClick={onClose} style={{ width: 28, height: 28, borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--ink-2)', display: 'grid', placeItems: 'center', padding: 0, flex: 'none' }}><I.close size={14} /></button>
      </div>
      {section ? (
        <>
          {s!.parent && <div style={{ fontSize: 11.5, color: 'var(--ink-3)', padding: '0 4px 4px' }}>The guide covers this under “{section.title}”</div>}
          <div style={{ fontSize: phone ? 15 : 13.5, lineHeight: 1.55, padding: '0 4px', color: 'var(--ink)', maxHeight: phone ? undefined : 220, overflow: 'auto' }}>{section.summary}</div>
          <div className="grove-chrome" style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
            {notes > 0
              ? <button style={btn} onClick={() => onNotes(s!.index)}><I.layers size={14} />Show {notes} guide {notes === 1 ? 'note' : 'notes'}</button>
              : <span style={{ fontSize: 12, color: 'var(--ink-3)', padding: '0 4px' }}>No guide notes in this section</span>}
          </div>
        </>
      ) : (
        <>
          <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--ink-2)', padding: '0 4px' }}>{guide ? 'The reading guide has no summary of this section.' : 'This paper has no reading guide yet.'}</div>
          <div className="grove-chrome" style={{ display: 'flex', gap: 6, marginTop: 10 }}>
            <button style={{ ...btn, color: 'var(--accent)' }} onClick={onAsk}><I.ask size={14} />Ask AI to summarise this section</button>
          </div>
        </>
      )}
    </Floating>
  );
}

const linkish: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 4, border: 'none', background: 'none', padding: '4px 0', color: 'var(--accent)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer' };
