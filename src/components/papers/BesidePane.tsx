/**
 * A cited paper opened next to the one being read, at the passage closest to the sentence that cites it, with a line
 * joining the two. The closest passage is worked out on the device from shared words (see passage.ts), so the pane
 * says which words and offers the next best ones.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { Link } from 'react-router-dom';
import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { I } from '../icons';
import { citeLine, type Paper } from '../../lib/papers/catalog';
import { openPdf } from '../../lib/papers/openPdf';
import { documentText } from '../../lib/papers/ai';
import { splitPages } from '../../lib/papers/guideCheck';
import { goodMatch, rankPassages, type Passage } from '../../lib/papers/passage';
import { DARK_PAGE } from '../../lib/papers/photos';
import { findText, markRanges, pageText } from '../../lib/papers/domText';

/** The citation the pane was opened from. */
export interface Cited { page: number; sentence: string }
type Load = { kind: 'loading'; pct?: number } | { kind: 'ready'; doc: PDFDocumentProxy; sizes: { w: number; h: number }[]; found: Passage[] } | { kind: 'error' };

/** Books are searched only this far: past it the wait is long and the guess poor. */
const SEARCH_PAGES = 120;

export function BesidePane({ paper, cited, main, dark, below, onClose, onKeep, onBack }: {
  paper: Paper; cited: Cited; main: RefObject<HTMLElement | null>; dark: boolean;
  /** Under the paper (narrow screens) rather than next to it. */
  below: boolean;
  onClose: () => void; onKeep: (p: Passage) => Promise<void>; onBack: () => void;
}) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [pick, setPick] = useState(0);
  const [kept, setKept] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let live = true;
    let doc: PDFDocumentProxy | null = null;
    let task: pdfjs.PDFDocumentLoadingTask | null = null;
    (async () => {
      const opened = await openPdf(paper);
      if (!opened) throw new Error('No PDF');
      task = opened.task;
      if (!live) { void task.destroy(); return; }
      let shown = 0;
      task.onProgress = ({ loaded, total }: { loaded: number; total: number }) => { if (live && total && Date.now() - shown > 250) { shown = Date.now(); setLoad({ kind: 'loading', pct: Math.min(99, Math.round((loaded / total) * 100)) }); } };
      doc = await task.promise;
      const sizes: { w: number; h: number }[] = [];
      for (let n = 1; n <= doc.numPages; n++) { const v = (await doc.getPage(n)).getViewport({ scale: 1 }); sizes.push({ w: v.width, h: v.height }); }
      const some = { numPages: Math.min(doc.numPages, SEARCH_PAGES), getPage: (n: number) => doc!.getPage(n) };
      const pages = splitPages(await documentText(some));
      // Its own reference list shares words with everything.
      const refs = pages.findIndex((t, i) => i > pages.length * 0.4 && /^\s*(?:\d+\.?\s*)?(?:references|bibliography)\s*$/im.test(t));
      const found = rankPassages(cited.sentence, pages, { title: `${paper.title} ${paper.short}`, until: refs > 0 ? refs + 1 : undefined });
      if (live) { setPick(0); setLoad({ kind: 'ready', doc, sizes, found: goodMatch(found[0]) ? found : [] }); }
    })().catch(() => { if (live) setLoad({ kind: 'error' }); });
    return () => { live = false; void (doc ? doc.destroy() : task?.destroy()); };
  }, [paper, cited, attempt]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const pageWidth = Math.max(240, Math.min(900, width - 28));
  const passage = load.kind === 'ready' ? load.found[pick] : undefined;

  // Go to the passage, once its page has been drawn.
  useEffect(() => {
    const el = box.current;
    if (!el || !passage || load.kind !== 'ready' || !width) return;
    let tries = 0, t: number | undefined;
    const go = () => {
      const node = el.querySelector<HTMLElement>(`[data-page="${passage.page}"]`);
      if (!node) return;
      const layer = pageText(el, passage.page);
      const range = layer?.querySelector('.endOfContent') ? findText(layer, passage.text) : null;
      if (range) { el.scrollTop += range.getBoundingClientRect().top - el.getBoundingClientRect().top - el.clientHeight * 0.3; return; }
      if (!tries) el.scrollTop = node.offsetTop - 12;
      if (++tries < 40) t = window.setTimeout(go, 150);
    };
    go();
    return () => window.clearTimeout(t);
  }, [passage, load.kind, width]);

  const act: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 30, padding: '0 10px', border: 'none', borderRadius: 8, background: 'var(--surface-2)', color: 'var(--ink)', fontSize: 12.5, fontWeight: 600, textDecoration: 'none', whiteSpace: 'nowrap' };
  const icon: CSSProperties = { ...act, width: 30, padding: 0, justifyContent: 'center' };
  return (
    <section aria-label={`Beside: ${paper.title}`} data-popover className="pr-beside" data-below={below || undefined}>
      <div className="grove-chrome" style={{ flex: 'none', padding: '9px 10px 9px 14px', borderBottom: '1px solid var(--line)', background: 'var(--surface)' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--read)', fontSize: 15.5, lineHeight: 1.25, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{paper.title}</div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{citeLine(paper)}</div>
          </div>
          <Link to={`/paper/${paper.id}`} style={act} title="Read this paper on its own"><I.book size={14} />{below ? 'Open' : 'Open fully'}</Link>
          <button aria-label="Close the paper beside" title="Close (Esc)" style={{ ...icon, background: 'transparent' }} onClick={onClose}><I.close size={15} /></button>
        </div>
        <div aria-live="polite" style={{ display: 'flex', alignItems: 'center', flexWrap: below ? 'nowrap' : 'wrap', gap: 6, marginTop: 7, fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.4 }}>
          {load.kind === 'loading' && <span>Opening{load.pct ? ` ${load.pct}%` : '…'}</span>}
          {load.kind === 'ready' && !passage && <span>No passage here clearly matches the citing sentence, so it is open at the start.</span>}
          {passage && load.kind === 'ready' && (
            <>
              <span style={{ flex: 1, minWidth: below ? 120 : 160, ...(below ? { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } : {}) }}><b style={{ fontWeight: 650, color: 'var(--ink)' }}>{pick ? `Match ${pick + 1} of ${load.found.length}` : 'Closest passage'}</b>, p. {passage.page}. Shares: {passage.shared.slice(0, 4).join(', ')}</span>
              {load.found.length > 1 && <><button style={icon} aria-label="Better match" title="Better match" disabled={!pick} onClick={() => setPick(pick - 1)}><I.chevron size={13} style={{ transform: 'rotate(180deg)', opacity: pick ? 1 : 0.35 }} /></button><button style={icon} aria-label="Next match" title="Next match" disabled={pick >= load.found.length - 1} onClick={() => setPick(pick + 1)}><I.chevron size={13} style={{ opacity: pick < load.found.length - 1 ? 1 : 0.35 }} /></button></>}
              {!below && <button style={act} title="Back to the sentence that cites it" onClick={onBack}><I.quote size={13} />Citation</button>}
              <button style={{ ...act, color: 'var(--accent)' }} disabled={kept === passage.text} title="Highlight the citing sentence, with this passage as its note" onClick={() => { const p = passage; onKeep(p).then(() => setKept(p.text)); }}><I.link size={13} />{kept === passage.text ? 'Kept' : below ? 'Keep' : 'Keep link'}</button>
            </>
          )}
        </div>
      </div>
      <div ref={box} className="grove-scroll" style={{ flex: 1, overflow: 'auto', position: 'relative', overscrollBehavior: 'contain', background: 'var(--surface-2)' }}>
        {load.kind === 'error' && (
          <div role="status" style={{ padding: '40px 24px', textAlign: 'center', color: 'var(--ink-2)', fontSize: 14, lineHeight: 1.55 }}>
            This PDF wouldn't open.<div style={{ marginTop: 12 }}><button style={act} onClick={() => { setLoad({ kind: 'loading' }); setAttempt((a) => a + 1); }}><I.refresh size={14} />Try again</button></div>
          </div>
        )}
        {load.kind === 'ready' && width > 0 && (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 12, padding: '12px 14px 60px' }}>
            {load.sizes.map((s, i) => <SidePage key={i} doc={load.doc} n={i + 1} width={pageWidth} size={s} dark={dark} />)}
          </div>
        )}
      </div>
      {passage && <Joiner main={main} side={box} cited={cited} passage={passage} below={below} />}
    </section>
  );
}

/** A page of the paper beside: drawn, with selectable text, and nothing of the reader's on it. */
function SidePage({ doc, n, width, size, dark }: { doc: PDFDocumentProxy; n: number; width: number; size: { w: number; h: number }; dark: boolean }) {
  const box = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), text = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    const io = new IntersectionObserver(([e]) => setNear(e.isIntersecting), { rootMargin: '60% 0px' });
    io.observe(box.current);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    if (!near) return;
    let off = false, task: RenderTask | null = null, layer: pdfjs.TextLayer | null = null;
    const t = window.setTimeout(async () => {
      try {
        const page = await doc.getPage(n);
        const c = canvas.current, container = text.current;
        if (off || !c || !container) return;
        const viewport = page.getViewport({ scale: width / size.w }), dpr = Math.min(window.devicePixelRatio || 1, 2);
        c.width = Math.floor(viewport.width * dpr); c.height = Math.floor(viewport.height * dpr);
        task = page.render({ canvas: c, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
        container.replaceChildren();
        container.style.setProperty('--total-scale-factor', String(viewport.scale));
        layer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container, viewport });
        await Promise.all([task.promise, layer.render()]);
        const end = document.createElement('div');
        end.className = 'endOfContent';
        container.append(end);
      } catch { /* cancelled */ }
    }, 80);
    return () => { off = true; window.clearTimeout(t); task?.cancel(); layer?.cancel(); };
  }, [near, doc, n, width, size.w]);
  return (
    <div ref={box} data-page={n} style={{ position: 'relative', flex: 'none', width, height: Math.round((width * size.h) / size.w), background: dark ? '#191919' : '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.14)', borderRadius: 2 }}>
      {near && <canvas ref={canvas} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', filter: dark ? DARK_PAGE : undefined }} />}
      {near && <div ref={text} className="textLayer" />}
    </div>
  );
}

/** Marks the citing sentence and the passage, and draws the line between them while either pane scrolls. */
function Joiner({ main, side, cited, passage, below }: { main: RefObject<HTMLElement | null>; side: RefObject<HTMLElement | null>; cited: Cited; passage: Passage; below: boolean }) {
  const path = useRef<SVGPathElement>(null), ends = useRef<SVGGElement>(null);
  const key = useMemo(() => ({ cited, passage }), [cited, passage]);
  useEffect(() => {
    let a: Range | null = null, b: Range | null = null, frame = 0;
    // Pages are redrawn as they come and go, so a range is looked for again when its text has been replaced.
    const alive = (r: Range | null) => !!r && r.startContainer.isConnected && r.getClientRects().length > 0;
    const seek = (root: HTMLElement | null, page: number, text: string) => { const el = pageText(root, page); return el && el.childElementCount ? findText(el, text) : null; };
    const draw = () => {
      frame = 0;
      const m = main.current, s = side.current;
      if (!m || !s || !path.current || !ends.current) return;
      let fresh = false;
      if (!alive(a)) { a = seek(m, key.cited.page, key.cited.sentence); fresh = true; }
      if (!alive(b)) { b = seek(s, key.passage.page, key.passage.text); fresh = true; }
      if (fresh) markRanges('grove-passage', [a, b].filter((r): r is Range => !!r));
      const show = !!a && !!b;
      path.current.style.display = ends.current.style.display = show ? '' : 'none';
      if (!show) return;
      const mr = m.getBoundingClientRect(), sr = s.getBoundingClientRect(), ra = a!.getBoundingClientRect(), rb = b!.getBoundingClientRect();
      // An end that has scrolled away is held at the edge of its pane.
      const hold = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
      const seenA = ra.bottom > mr.top && ra.top < (below ? sr.top : mr.bottom), seenB = rb.bottom > sr.top && rb.top < sr.bottom;
      const p = below
        ? [hold(ra.left + ra.width / 2, mr.left + 8, mr.right - 8), hold(ra.bottom + 2, mr.top + 8, sr.top - 90), hold(rb.left + rb.width / 2, sr.left + 8, sr.right - 8), hold(rb.top - 2, sr.top + 4, sr.bottom - 8)]
        : [hold(ra.right + 3, mr.left, mr.right - 6), hold(ra.top + ra.height / 2, mr.top + 60, mr.bottom - 8), hold(rb.left - 3, sr.left + 4, sr.right), hold(rb.top + rb.height / 2, sr.top + 6, sr.bottom - 8)];
      const bend = below ? (p[3] - p[1]) / 2 : Math.max(30, (p[2] - p[0]) / 2);
      path.current.setAttribute('d', below ? `M${p[0]} ${p[1]}C${p[0]} ${p[1] + bend} ${p[2]} ${p[3] - bend} ${p[2]} ${p[3]}` : `M${p[0]} ${p[1]}C${p[0] + bend} ${p[1]} ${p[2] - bend} ${p[3]} ${p[2]} ${p[3]}`);
      path.current.style.opacity = seenA && seenB ? '0.9' : '0.35';
      const [c1, c2] = ends.current.children as unknown as SVGCircleElement[];
      c1.setAttribute('cx', String(p[0])); c1.setAttribute('cy', String(p[1])); c2.setAttribute('cx', String(p[2])); c2.setAttribute('cy', String(p[3]));
    };
    const soon = () => { if (!frame) frame = requestAnimationFrame(draw); };
    soon();
    document.addEventListener('scroll', soon, { capture: true, passive: true });
    window.addEventListener('resize', soon);
    const t = window.setInterval(soon, 400); // pages being drawn, panes changing size
    return () => { document.removeEventListener('scroll', soon, true); window.removeEventListener('resize', soon); window.clearInterval(t); cancelAnimationFrame(frame); markRanges('grove-passage', []); };
  }, [main, side, key, below]);
  return (
    <svg aria-hidden style={{ position: 'fixed', inset: 0, width: '100vw', height: '100dvh', pointerEvents: 'none', zIndex: 45 }}>
      <path ref={path} fill="none" stroke="var(--tag-idea)" strokeWidth={2} strokeLinecap="round" style={{ display: 'none' }} />
      <g ref={ends} fill="var(--tag-idea)" style={{ display: 'none' }}><circle r={4} /><circle r={4} /></g>
    </svg>
  );
}
