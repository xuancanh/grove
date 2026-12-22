/**
 * One printed page: the PDF drawn to a canvas with its text laid invisibly on top, and over that the reader's
 * highlights, guide notes, citations, drawings and any space opened between its lines. Drawn only near the screen.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import { I } from '../icons';
import { PageCitations } from './CitationCard';
import { CutSheet, GapFold, GapSpace, InkLayer, type Replay } from './PageMargin';
import { GUIDE_KINDS, anchorMarks, type GuideMark } from '../../lib/papers/guide';
import { DARK_PAGE, DARK_PHOTO, layPhotos } from '../../lib/papers/photos';
import { pushed, setCuts, shownHeight, shownY, type Cut } from '../../lib/papers/space';
import type { Sketch } from '../../lib/papers/ink';
import type { Bibliography } from '../../lib/papers/references';
import { PAPER_TAGS, TAG_WASH, type Annotation, type Gap, type Rect } from '../../lib/papers/store';

export type Anchors = Map<string, { page: number; rects: Rect[] }>;
/** Lets pdf.js size the layer to the printed page: without these its height rule is invalid, and the text spreads over any opened space. */
const LAYER_SIZE = { bottom: 'auto', '--scale-round-x': '1px', '--scale-round-y': '1px' } as CSSProperties;
const NO_GAPS: Gap[] = [];
const NO_SKETCHES: Sketch[] = [];

/** Moves each run of the text layer down by the space opened above it (and back when it is closed). */
function moveText(layer: HTMLElement, cuts: Cut[], height: number, width: number) {
  if (!cuts.length && !layer.dataset.moved) return;
  const runs = [...layer.querySelectorAll<HTMLElement>('span')].filter((s) => s.style.top);
  for (const s of runs) s.style.marginTop = '';
  layer.style.overflow = cuts.length ? 'visible' : '';
  if (!cuts.length) { delete layer.dataset.moved; return; }
  layer.dataset.moved = '1';
  // All measured first, then all moved, so the browser lays the page out once.
  const by = runs.map((s) => pushed(cuts, (s.offsetLeft + Math.min(s.offsetWidth, 40) / 2) / width, (s.offsetTop + s.offsetHeight / 2) / height) * height);
  runs.forEach((s, i) => { if (by[i]) s.style.marginTop = `${by[i]}px`; });
}

export function PdfPage({ doc, n, width, size, dark, bib, anns, flash, active, onMarker, marks, quoteAnns, anchors, showGuide, onAnchors, onGuideMarker, headings = [], headingOn = -1,
  gaps = NO_GAPS, sketches = NO_SKETCHES, inkShown = true, replay = null, gapFocus = null, onGap, onGapRemove }: {
  doc: PDFDocumentProxy; n: number; width: number; size: { w: number; h: number }; dark: boolean; bib: Bibliography | null;
  /** Section headings found on this page (their outline index and box): marked as clickable, the open one tinted. */
  headings?: { i: number; box: [number, number, number, number] }[]; headingOn?: number;
  anns: Annotation[]; flash: string | null; active: string | null; onMarker: (a: Annotation, r: DOMRect) => void;
  marks: GuideMark[]; quoteAnns: { key: string; quote: string }[]; anchors: Anchors; showGuide: boolean; onAnchors: (page: number, found: Map<string, Rect[]>) => void;
  onGuideMarker: (m: GuideMark, r: DOMRect) => void;
  /** Space the reader opened on this page, and their drawings (in it or on the page). */
  gaps?: Gap[]; sketches?: Sketch[]; inkShown?: boolean; replay?: Replay | null; gapFocus?: string | null;
  onGap?: (g: Gap, patch: Partial<Gap>, undo: 'new' | 'merge' | 'none') => void; onGapRemove?: (g: Gap) => void;
}) {
  const marksRef = useRef<{ key: string; quote: string }[]>([...marks, ...quoteAnns]);
  const anchorsRef = useRef(onAnchors);
  useEffect(() => { marksRef.current = [...marks, ...quoteAnns]; anchorsRef.current = onAnchors; });
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const photos = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  /** The scale the page was last drawn at, once it is complete: photos are then looked for on a dark page. */
  const [drawn, setDrawn] = useState(0);
  const height = Math.round((width * size.h) / size.w);
  // A guide that arrives after the page has rendered (one just generated) is pinned to the text layer already there.
  // (The same goes for a highlight made from its words alone, in the text view or by voice.)
  const markSig = [...marks, ...quoteAnns].map((m) => `${m.key}:${m.quote}`).join('|');
  const [laid, setLaid] = useState(0);
  const cutSig = JSON.stringify(gaps.filter((g) => !g.folded).map(({ id, y, y2, h }) => ({ id, y, y2, h })));
  const cuts = useMemo(() => JSON.parse(cutSig) as Cut[], [cutSig]);
  const cutsRef = useRef(cuts);
  // Before anything measures the page: note where it is cut, and move the text under the cuts to match.
  useLayoutEffect(() => {
    cutsRef.current = cuts;
    if (box.current) setCuts(box.current, cuts);
    if (text.current) moveText(text.current, cuts, height, width);
  }, [cuts, height, width]);
  /** The style that puts a printed rectangle in its place on the page as shown. */
  const put = (r: readonly [number, number, number, number]): CSSProperties => ({ left: `${r[0] * 100}%`, width: `${r[2] * 100}%`, top: shownY(cuts, r[0] + r[2] / 2, r[1] + r[3] / 2) * height - (r[3] / 2) * height, height: r[3] * height });
  const topOf = (r: readonly [number, number, number, number]) => put(r).top as number;
  useEffect(() => {
    const container = text.current;
    if (!markSig || !container?.querySelector('.endOfContent') || !box.current) return;
    anchorsRef.current(n, anchorMarks(container, box.current, marksRef.current));
  }, [markSig, n]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: '120% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!near) return;
    let task: RenderTask | null = null;
    let layer: pdfjs.TextLayer | null = null;
    let cancelled = false;
    const t = window.setTimeout(async () => {
      const page = await doc.getPage(n);
      if (cancelled || !canvas.current || !text.current) return;
      const viewport = page.getViewport({ scale: width / size.w });
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const c = canvas.current;
      setDrawn(0);
      c.width = Math.floor(viewport.width * dpr);
      c.height = Math.floor(viewport.height * dpr);
      task = page.render({ canvas: c, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      const container = text.current;
      container.replaceChildren();
      // What was done to the old text has to be done again.
      delete container.dataset.cites;
      delete container.dataset.moved;
      container.style.setProperty('--total-scale-factor', String(viewport.scale));
      layer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container, viewport });
      try {
        await Promise.all([task.promise.then(() => { if (!cancelled) setDrawn(viewport.scale * dpr); }), layer.render()]);
        // Lets a drag that leaves the text keep selecting (same trick as pdf.js's own viewer).
        moveText(container, cutsRef.current, Math.round((width * size.h) / size.w), width);
        const end = document.createElement('div');
        end.className = 'endOfContent';
        container.append(end);
        // Pin the reading guide's notes for this page to their passages in the text layer.
        if (marksRef.current.length && box.current) anchorsRef.current(n, anchorMarks(container, box.current, marksRef.current));
      } catch { /* cancelled */ }
    }, 60);
    return () => { cancelled = true; window.clearTimeout(t); task?.cancel(); layer?.cancel(); };
  }, [near, doc, n, width, size.w, size.h]);

  // On a dark page, photos keep their own colours (the page is shown inverted, which suits only text and diagrams).
  useEffect(() => {
    if (!dark || !drawn || !near) return;
    let live = true;
    doc.getPage(n).then((page) => {
      if (live && canvas.current && photos.current) return layPhotos(photos.current, page, pdfjs.OPS, canvas.current, drawn).then((some) => { if (live) setLaid(some ? drawn : 0); });
    }).catch(() => undefined);
    return () => { live = false; };
  }, [dark, drawn, near, doc, n]);

  return (
    <div ref={box} data-page={n} style={{ position: 'relative', width, height: shownHeight(cuts) * height, flex: 'none', background: dark ? '#191919' : '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.12), 0 8px 24px -12px rgba(0,0,0,0.25)', borderRadius: 2 }}>
      {near && <canvas ref={canvas} data-sheet style={{ position: 'absolute', left: 0, top: 0, width: '100%', height, visibility: cuts.length ? 'hidden' : undefined, filter: dark ? DARK_PAGE : undefined }} />}
      {near && cuts.length > 0 && <CutSheet source={canvas} cuts={cuts} width={width} height={height} tick={drawn} filter={dark ? DARK_PAGE : undefined} />}
      {near && dark && drawn > 0 && <canvas ref={photos} aria-hidden width={1} height={1} style={{ position: 'absolute', left: 0, top: 0, width: '100%', height, visibility: cuts.length ? 'hidden' : undefined, filter: DARK_PHOTO, pointerEvents: 'none' }} />}
      {near && dark && laid > 0 && cuts.length > 0 && <CutSheet source={photos} cuts={cuts} width={width} height={height} tick={`${drawn}:${laid}`} filter={DARK_PHOTO} />}
      {headings.map((h) => (
        <div key={`h${h.i}`} aria-hidden className={`pr-head-mark${h.i === headingOn ? ' on' : ''}`}
          style={{ left: `calc(${h.box[0] * 100}% - 3px)`, top: topOf(h.box) - 2, width: `calc(${h.box[2] * 100}% + 6px)`, height: h.box[3] * height + 4 }}><i /></div>
      ))}
      <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', mixBlendMode: dark ? 'screen' : 'multiply' }}>
        {showGuide && marks.flatMap((m) => (anchors.get(m.key)?.rects ?? []).map((r, i) => (
          <div key={`g${m.key}-${i}`} data-guide={m.key} style={{
            position: 'absolute', ...put(r),
            background: GUIDE_KINDS[m.kind].wash, borderBottom: `2px solid ${GUIDE_KINDS[m.kind].color}`,
            outline: flash === `g:${m.key}` || active === m.key ? '2px solid rgba(0,0,0,0.35)' : 'none', transition: 'outline .2s',
          }} />
        )))}
        {anns.flatMap((a) => a.rects.map((r, i) => (
          <div key={`${a.id}-${i}`} style={{
            position: 'absolute', ...put(r),
            background: TAG_WASH[a.tag], borderRadius: 2,
            outline: flash === a.id || active === a.id ? '2px solid rgba(0,0,0,0.35)' : 'none',
            transition: 'outline .2s',
          }} />
        )))}
      </div>
      {near && (
        <div ref={text} className="textLayer" style={LAYER_SIZE} onPointerDown={(e) => e.currentTarget.classList.add('selecting')}
          onPointerUp={(e) => e.currentTarget.classList.remove('selecting')} />
      )}
      {near && bib && <PageCitations doc={doc} n={n} bib={bib} box={box} put={put} />}
      {anns.filter((a) => a.note.trim() && a.rects.length).map((a) => (
        <button key={a.id} data-popover title={a.note} aria-label="Open note"
          onClick={(e) => onMarker(a, e.currentTarget.getBoundingClientRect())}
          style={{ position: 'absolute', left: 'calc(100% + 5px)', top: topOf(a.rects[0]) - 3, width: 26, height: 26, borderRadius: 7, border: 'none', display: 'grid', placeItems: 'center', background: 'var(--surface)', color: PAPER_TAGS[a.tag].color, boxShadow: '0 1px 4px rgba(0,0,0,0.18)', padding: 0 }}>
          <I.note size={14} />
        </button>
      ))}
      {showGuide && marks.map((m) => {
        const r = anchors.get(m.key)?.rects[0];
        if (!r) return null;
        return (
          <button key={`gm${m.key}`} data-popover title={`${GUIDE_KINDS[m.kind].label}: ${m.note}`} aria-label={`Guide note: ${GUIDE_KINDS[m.kind].label}`}
            onClick={(e) => onGuideMarker(m, e.currentTarget.getBoundingClientRect())}
            style={{ position: 'absolute', right: 'calc(100% + 3px)', top: topOf(r) - 4, width: 28, height: 28, border: 'none', padding: 0, display: 'grid', placeItems: 'center', background: 'transparent' }}>
            <span style={{ width: 18, height: 18, borderRadius: 9, display: 'grid', placeItems: 'center', background: 'var(--surface)', boxShadow: '0 1px 3px rgba(0,0,0,0.18)' }}>
              <span style={{ width: 8, height: 8, borderRadius: 4, background: GUIDE_KINDS[m.kind].color }} />
            </span>
          </button>
        );
      })}
      {gaps.map((g) => (g.folded
        ? <GapFold key={g.id} gap={g} cuts={cuts} height={height} onOpen={() => onGap?.(g, { folded: false }, 'new')} />
        : <GapSpace key={g.id} gap={g} cuts={cuts} width={width} height={height} dark={dark} used={sketches.some((s) => s.gap === g.id)} focus={gapFocus === g.id}
          onChange={(patch, undo) => onGap?.(g, patch, undo)} onRemove={() => onGapRemove?.(g)} />))}
      <InkLayer sketches={inkShown ? sketches : NO_SKETCHES} cuts={cuts} ratio={size.h / size.w} dark={dark} replay={replay} flash={flash} />
      <div aria-hidden className="grove-chrome" style={{ position: 'absolute', right: 'calc(100% + 10px)', top: 4, fontSize: 10.5, color: 'var(--ink-3)', fontFamily: 'var(--mono)' }}>{n}</div>
    </div>
  );
}
