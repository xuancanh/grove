/**
 * Citation cards: hover a citation ("[12]", "[Lam78]", "Smith et al., 2019") to see the cited work, or click or tap
 * it (a bottom sheet on phones). The card shows the work's title, authors, venue and year, a link to it (its DOI,
 * arXiv page or address, otherwise a Google Scholar search), "Open in Grove" when the catalogue has it, and "Go to
 * reference", which jumps to the entry in this paper's own reference list.
 *
 * Works for both reader views through one delegated listener on the scroller: anything with `data-cite="<keys>"`
 * is a citation (`span.pr-cite` in the page view's text layer, `.pr-cite-link` over a PDF link, `.grove-cite` in the
 * text view). Keyboard: citations are focusable, Enter opens the card and moves focus into it, Escape closes it.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import { I } from '../icons';
import { Floating, type At } from './Popovers';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  bibliographyFor, catalogMatch, decorateTextLayer, entriesFor, entryLabel, pageCiteLinks, referenceLink, type Bibliography, type RefEntry,
} from '../../lib/papers/citations';
import { boxFraction, closeUp } from '../../lib/papers/space';
import type { Paper } from '../../lib/papers/catalog';
import { compact } from '../../lib/papers/references';

export { citeProps, citeRanges } from '../../lib/papers/citations';

const SHOW_MS = 320;
const HIDE_MS = 260;

/** Styles for citations in both views, the PDF link targets, and the flash on a reference after a jump. */
export const CITE_CSS = `
.grove-cite { cursor: pointer; border-radius: 3px; text-decoration: underline dotted; text-decoration-color: color-mix(in srgb, var(--accent) 65%, transparent); text-decoration-thickness: 1.5px; text-underline-offset: 3px; transition: background .12s; }
.grove-cite:hover, .grove-cite[aria-expanded="true"] { background: color-mix(in srgb, var(--accent) 16%, transparent); }
.grove-cite:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.textLayer span.pr-cite { position: relative; transform: none; font-size: inherit; z-index: auto; cursor: pointer; border-radius: 2px; background: color-mix(in srgb, var(--accent) 10%, transparent); transition: background .12s; }
.textLayer span.pr-cite:hover, .textLayer span.pr-cite[aria-expanded="true"] { background: color-mix(in srgb, var(--accent) 28%, transparent); }
.textLayer span.pr-cite:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.pr-cite-link { position: absolute; z-index: 3; cursor: pointer; border-radius: 2px; background: transparent; transition: background .12s; }
.pr-cite-link:hover, .pr-cite-link:focus-visible { background: color-mix(in srgb, var(--accent) 22%, transparent); outline: none; }
.pr-ref-flash { position: absolute; pointer-events: none; border-radius: 3px; background: color-mix(in srgb, var(--accent) 24%, transparent); box-shadow: 0 0 0 2px color-mix(in srgb, var(--accent) 55%, transparent); animation: groveRefFlash 2.2s ease-out forwards; }
.grove-ref-flash { animation: groveRefFlashBg 2.2s ease-out; border-radius: 4px; }
@keyframes groveRefFlash { 0%, 45% { opacity: 1 } 100% { opacity: 0 } }
@keyframes groveRefFlashBg { 0%, 45% { background: color-mix(in srgb, var(--accent) 22%, transparent) } 100% { background: transparent } }
.cite-card a:focus-visible, .cite-card button:focus-visible { outline: 2px solid var(--accent); outline-offset: 1px; }
.cite-card .cite-act:hover { background: var(--line) !important; }
`;

/** Opens a cited paper beside this one, for the citation it was asked from. */
type Beside = (paper: Paper, from: HTMLElement) => void;

type Open = { keys: string; at: At; pinned: boolean; from: HTMLElement; kb: boolean };

const atOf = (el: Element): At => {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.bottom, top: r.top };
};

/**
 * Wires citations under `root` to the card. Returns what to render (the styles, and the card when one is open).
 * `onGoTo` scrolls to an entry in the reference list; the card closes first.
 */
export function useCitationCards({ root, bib, phone, paperId, onGoTo, onBeside }: {
  root: RefObject<HTMLElement | null>; bib: Bibliography | null; phone: boolean; paperId: string; onGoTo: (e: RefEntry) => void; onBeside?: Beside;
}): ReactNode {
  const [open, setOpen] = useState<Open | null>(null);
  const openRef = useRef(open);
  useEffect(() => { openRef.current = open; });
  const timers = useRef<{ show?: number; hide?: number }>({});
  const clear = (k: 'show' | 'hide') => { window.clearTimeout(timers.current[k]); timers.current[k] = undefined; };
  const close = (refocus = false) => {
    clear('show'); clear('hide');
    const cur = openRef.current;
    cur?.from.removeAttribute('aria-expanded');
    setOpen(null);
    if (refocus && cur?.from.isConnected) cur.from.focus({ preventScroll: true });
  };
  const closeRef = useRef(close);
  useEffect(() => { closeRef.current = close; });

  useEffect(() => {
    const el = root.current;
    if (!el || !bib) return;
    const citeOf = (t: EventTarget | null) => (t instanceof Element ? t.closest<HTMLElement>('[data-cite]') : null);
    const show = (from: HTMLElement, pinned: boolean, kb = false) => {
      clear('show'); clear('hide');
      openRef.current?.from.removeAttribute('aria-expanded');
      from.setAttribute('aria-expanded', 'true');
      setOpen({ keys: from.dataset.cite!, at: atOf(from), pinned, from, kb });
    };
    const over = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.buttons) return;
      const c = citeOf(e.target);
      if (!c) return;
      clear('hide');
      const cur = openRef.current;
      if (cur?.from === c || cur?.pinned) return;
      clear('show');
      timers.current.show = window.setTimeout(() => show(c, false), cur ? 120 : SHOW_MS);
    };
    const out = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const c = citeOf(e.target);
      if (!c || (e.relatedTarget instanceof Node && c.contains(e.relatedTarget))) return;
      clear('show');
      if (openRef.current && !openRef.current.pinned) {
        clear('hide');
        timers.current.hide = window.setTimeout(() => closeRef.current(), HIDE_MS);
      }
    };
    const click = (e: MouseEvent) => {
      const c = citeOf(e.target);
      if (!c) return;
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed && sel.toString().trim()) return;
      e.preventDefault();
      if (openRef.current?.from === c && openRef.current.pinned) { closeRef.current(); return; }
      show(c, true);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const c = citeOf(e.target);
      if (!c) return;
      e.preventDefault();
      show(c, true, true);
    };
    el.addEventListener('pointerover', over);
    el.addEventListener('pointerout', out);
    el.addEventListener('click', click);
    el.addEventListener('keydown', key);
    return () => {
      el.removeEventListener('pointerover', over);
      el.removeEventListener('pointerout', out);
      el.removeEventListener('click', click);
      el.removeEventListener('keydown', key);
      clear('show'); clear('hide');
    };
  }, [root, bib]);

  // While a card is open: Escape closes it, a press elsewhere closes it, and scrolling the reader closes a hover card.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(true); } };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element | null;
      if (t?.closest?.('.cite-card') || t?.closest?.('[data-cite]')) return;
      closeRef.current();
    };
    const sc = root.current;
    const onScroll = () => { if (!phone) closeRef.current(); };
    window.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    sc?.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('keydown', onKey, true); document.removeEventListener('pointerdown', onDown, true); sc?.removeEventListener('scroll', onScroll); };
  }, [open, phone, root]);

  // Opened from the keyboard: focus moves into the card.
  useEffect(() => {
    if (!open?.kb) return;
    const t = window.setTimeout(() => document.querySelector<HTMLElement>('.cite-card a, .cite-card button')?.focus(), 30);
    return () => window.clearTimeout(t);
  }, [open]);

  const entries = open && bib ? entriesFor(bib, open.keys) : [];
  return (
    <>
      <style>{CITE_CSS}</style>
      {open && bib && entries.length > 0 && (
        <CitationCard bib={bib} entries={entries} at={open.at} phone={phone} paperId={paperId}
          onClose={() => close(open.kb)}
          onKeep={() => { clear('hide'); }}
          onLeave={() => { if (!openRef.current?.pinned) { clear('hide'); timers.current.hide = window.setTimeout(() => closeRef.current(), HIDE_MS); } }}
          onGoTo={(e) => { close(); onGoTo(e); }}
          onBeside={onBeside && ((p) => { const from = open.from; close(); onBeside(p, from); })} />
      )}
    </>
  );
}

/** The card for one citation: one block per cited entry (a range like [12–15] cites several). */
export function CitationCard({ bib, entries, at, phone, paperId, onClose, onGoTo, onKeep, onLeave, onBeside }: {
  bib: Bibliography; entries: RefEntry[]; at: At; phone: boolean; paperId: string;
  onClose: () => void; onGoTo: (e: RefEntry) => void; onKeep?: () => void; onLeave?: () => void; onBeside?: (p: Paper) => void;
}) {
  return (
    <Floating at={at} width={392} label={entries.length > 1 ? 'References' : 'Reference'} phone={phone} modal={phone} onClose={onClose}
      onPointerEnter={phone ? undefined : onKeep} onPointerLeave={phone ? undefined : onLeave}>
      <div className="cite-card" style={{ maxHeight: phone ? undefined : 380, overflowY: 'auto' }}>
        {entries.map((e, i) => (
          <EntryBlock key={e.key} bib={bib} entry={e} phone={phone} paperId={paperId} first={i === 0} onClose={onClose} onGoTo={onGoTo} onBeside={onBeside} />
        ))}
      </div>
    </Floating>
  );
}

/** "LAMPORT, L., AND LYNCH, N." reads as "Lamport, L., and Lynch, N."; long lists are cut short. */
function authorsLine(s: string | undefined): string {
  if (!s) return '';
  const t = s.replace(/\bAND\b/g, 'and').replace(/\b(\p{Lu})(\p{Lu}{2,})\b/gu, (_m, a: string, b: string) => a + b.toLowerCase());
  if (t.length > 120) return `${t.slice(0, 116).replace(/[\s,]+\S*$/, '')} et al.`;
  return /\b(?:\p{Lu}|et al)$/u.test(t) ? `${t}.` : t;
}

function EntryBlock({ bib, entry, phone, paperId, first, onClose, onGoTo, onBeside }: {
  bib: Bibliography; entry: RefEntry; phone: boolean; paperId: string; first: boolean; onClose: () => void; onGoTo: (e: RefEntry) => void; onBeside?: (p: Paper) => void;
}) {
  const match = catalogMatch(entry, paperId);
  const link = referenceLink(entry);
  const meta = [entry.venue, entry.year ? `${entry.year}` : ''].filter(Boolean).join(' · ');
  const act: CSSProperties = {
    display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: phone ? 40 : 30, padding: phone ? '0 12px' : '0 9px', borderRadius: 8,
    border: 'none', background: 'var(--surface-2)', color: 'var(--ink)', fontSize: 12.5, fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap', cursor: 'pointer',
  };
  return (
    <div style={{ padding: phone ? '6px 2px 10px' : '4px 4px 8px', borderTop: first ? undefined : '1px solid var(--line)', marginTop: first ? 0 : 6, paddingTop: first ? undefined : 10 }}>
      <div className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, fontSize: 11.5, color: 'var(--ink-3)' }}>
        <span style={{ fontFamily: 'var(--mono)', letterSpacing: '0.02em' }}>{entryLabel(bib, entry)}</span>
        {match && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '1px 7px', borderRadius: 10, background: 'color-mix(in srgb, var(--accent) 14%, transparent)', color: 'var(--accent)', fontWeight: 650, fontSize: 11 }}>In Grove</span>}
        {first && (
          <button className="pr-icon" aria-label="Close" onClick={onClose}
            style={{ marginLeft: 'auto', width: 26, height: 26, border: 'none', borderRadius: 7, background: 'transparent', color: 'var(--ink-3)', display: 'grid', placeItems: 'center', padding: 0, cursor: 'pointer' }}>
            <I.close size={13} />
          </button>
        )}
      </div>
      <div style={{ fontFamily: 'var(--read)', fontSize: phone ? 17 : 15.5, lineHeight: 1.3, color: 'var(--ink)', display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden', userSelect: 'text' }}>
        {entry.title ?? entry.raw.slice(0, 240)}
      </div>
      {entry.title && entry.authors && <div style={{ fontSize: 12.5, color: 'var(--ink-2)', marginTop: 4, lineHeight: 1.4 }}>{authorsLine(entry.authors)}</div>}
      {entry.title && meta && <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 2, lineHeight: 1.4 }}>{meta}</div>}
      <div className="grove-chrome" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 9 }}>
        {match && onBeside && match.pdfSource && (
          <button className="cite-act" style={{ ...act, background: 'var(--accent)', color: 'var(--accent-ink)' }} title="Open it next to this paper, at the passage closest to this sentence" onClick={() => onBeside(match)}>
            <I.beside size={14} />{phone ? 'Open below' : 'Open beside'}
          </button>
        )}
        {match && (
          <Link to={`/paper/${match.id}`} onClick={onClose} className="cite-act" title={match.title}
            style={onBeside && match.pdfSource ? act : { ...act, background: 'var(--accent)', color: 'var(--accent-ink)' }}>
            <I.book size={14} />Open in Grove
          </Link>
        )}
        <a href={link.href} target="_blank" rel="noopener noreferrer" className="cite-act" style={act}
          title={link.label === 'Google Scholar' ? 'Search Google Scholar for this title' : link.href}>
          {link.label === 'Google Scholar' ? <I.search size={14} /> : <I.link size={14} />}{link.label === 'Google Scholar' ? 'Search Scholar' : link.label}
          <span aria-hidden style={{ color: 'var(--ink-3)', fontWeight: 500 }}>↗</span>
        </a>
        <button className="cite-act" style={act} onClick={() => onGoTo(entry)}><I.contents size={14} />Go to reference</button>
      </div>
    </div>
  );
}

/**
 * Everything the paper reader needs for citations: the bibliography (read in idle time once the document is open),
 * the card, and "Go to reference" for either view. Returns the bibliography (for the pages and the text view) and
 * the node to render.
 */
export function usePaperCitations({ doc, paperId, root, phone, view, scrollToPage, onBeside }: {
  doc: PDFDocumentProxy | null; paperId: string; root: RefObject<HTMLElement | null>; phone: boolean; view: 'page' | 'text';
  scrollToPage: (n: number, y?: number) => void; onBeside?: Beside;
}): { bib: Bibliography | null; node: ReactNode } {
  const [state, setState] = useState<{ doc: PDFDocumentProxy; bib: Bibliography | null } | null>(null);
  useEffect(() => {
    if (!doc) return;
    let live = true;
    // After the first pages have had their turn.
    const t = window.setTimeout(() => { bibliographyFor(doc).then((bib) => { if (live) setState({ doc, bib }); }); }, 1200);
    return () => { live = false; window.clearTimeout(t); };
  }, [doc]);
  const bib = state && state.doc === doc ? state.bib : null;
  const goTo = (e: RefEntry) => {
    const sc = root.current;
    if (!sc) return;
    if (view === 'page') {
      scrollToPage(e.page, e.y ?? 0);
      if (e.y == null) return;
      requestAnimationFrame(() => {
        const node = sc.querySelector<HTMLElement>(`[data-page="${e.page}"]`);
        if (!node) return;
        const mark = document.createElement('div');
        mark.className = 'pr-ref-flash';
        const x = e.x ?? 0.1;
        Object.assign(mark.style, { left: `${(x - 0.008) * 100}%`, top: `${boxFraction(node, e.y! - 0.004, x) * 100}%`, width: `${Math.min(0.44, 0.97 - x) * 100}%`, height: '3.4%' });
        node.append(mark);
        window.setTimeout(() => mark.remove(), 2400);
      });
      return;
    }
    // The text view: the entry's paragraph once its page has been reflowed, the page until then.
    const want = compact(e.raw.slice(0, 48));
    const find = () => {
      for (const n of [e.page, e.page + 1, e.page - 1]) {
        const sec = sc.querySelector(`.paper-textview [data-page="${n}"]`);
        for (const el of sec?.querySelectorAll<HTMLElement>('p, li, div') ?? []) if (el.children.length < 200 && compact(el.textContent ?? '').includes(want)) return el;
      }
      return null;
    };
    const go = () => {
      const el = find();
      if (!el) return false;
      el.scrollIntoView({ block: 'center' });
      el.classList.add('grove-ref-flash');
      window.setTimeout(() => el.classList.remove('grove-ref-flash'), 2400);
      return true;
    };
    if (!go()) {
      scrollToPage(e.page);
      let tries = 0;
      const again = () => { if (!go() && ++tries < 12) window.setTimeout(again, 250); };
      window.setTimeout(again, 150);
    }
  };
  const node = useCitationCards({ root, bib, phone, paperId, onGoTo: goTo, onBeside });
  return { bib, node };
}

/**
 * A printed page's citations: marks them in the page's text layer once pdf.js has drawn it, and lays clickable
 * targets over the PDF's own citation links that the text did not already give. Renders inside the page box.
 */
export function PageCitations({ doc, n, bib, box, put }: { doc: PDFDocumentProxy; n: number; bib: Bibliography; box: RefObject<HTMLElement | null>; put: (r: [number, number, number, number]) => CSSProperties }) {
  const [links, setLinks] = useState<{ rect: [number, number, number, number]; keys: string }[]>([]);
  useEffect(() => {
    const page = box.current;
    if (!page) return;
    let live = true;
    let done: Element | null = null;
    const run = () => {
      const layer = page.querySelector<HTMLElement>('.textLayer');
      // pdf.js has finished the layer once its end marker is in.
      // (A redraw at another size keeps the layer and brings a new marker.)
      const end = layer?.querySelector('.endOfContent');
      if (!layer || !end || end === done) return;
      done = end;
      decorateTextLayer(layer, bib, n);
      pageCiteLinks(doc, n, bib).then((found) => {
        if (!live) return;
        const { box: pb, rects } = closeUp(page, [...layer.querySelectorAll('.pr-cite')].map((el) => el.getBoundingClientRect()));
        const marked = rects.map((r) => {
          return [(r.left - pb.left) / pb.width, (r.top - pb.top) / pb.height, r.width / pb.width, r.height / pb.height];
        });
        const overlaps = (a: number[], b: number[]) => {
          const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]);
          const h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
          return w > 0 && h > 0 && w * h > 0.3 * Math.min(a[2] * a[3], b[2] * b[3]);
        };
        setLinks(found.filter((l) => !marked.some((m) => overlaps(l.rect, m))));
      }).catch(() => undefined);
    };
    run();
    const mo = new MutationObserver(run);
    mo.observe(page, { childList: true, subtree: true });
    return () => { live = false; mo.disconnect(); };
  }, [doc, n, bib, box]);
  return (
    <>
      {links.map((l, i) => (
        <span key={i} className="pr-cite-link" data-cite={l.keys} tabIndex={0} role="button" aria-label={`Reference ${entriesFor(bib, l.keys).map((e) => entryLabel(bib, e)).join(', ')}`}
          style={put(l.rect)} />
      ))}
    </>
  );
}
