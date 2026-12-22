/**
 * Paper reader: the PDF itself (pdf.js canvas + text layer), with highlights and margin notes on the page and a side
 * panel for the paper's details, your notes and every highlight. The reading guide is a page of its own laid over the
 * paper, so each keeps its place while the other is read.
 *
 * Select text to highlight it with a tag; click a highlight (or its margin marker) to change the tag, write a note
 * or delete it. Highlights are stored as page fractions, so they stay put at any zoom. Pages render only near the
 * viewport, so long papers stay light.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import jbig2Wasm from 'pdfjs-dist/wasm/jbig2.wasm?url';
import openjpegWasm from 'pdfjs-dist/wasm/openjpeg.wasm?url';
import 'pdfjs-dist/web/pdf_viewer.css';
import { DARK_PAGE, DARK_PHOTO, layPhotos } from '../lib/papers/photos';
import { I } from '../components/icons';
import { Skeleton, fieldStyle, linkBtn, primaryBtn, secondaryBtn, useIsPhone } from '../components/ui';
import { useStore } from '../lib/store';
import { citeLine, downloadAddress, paperById, pdfAddress, topicLabel, type Paper } from '../lib/papers/catalog';
import { isOpenId, openRowToPaper, type OpenRow } from '../lib/books/open';
import { GUIDE_KINDS, anchorMarks, guideMarks, guideParts, loadGuide, loadReaderGuide, type Guide, type GuideMark } from '../lib/papers/guide';
import { documentText } from '../lib/papers/ai';
import { Connections, GuideContents, GuideView, Refs, hasConnections } from '../components/papers/GuideView';
import { GenerateGuide } from '../components/papers/GenerateGuide';
import { mineToPaper } from '../lib/papers/mine';
import { AskPanel, type AskSeed } from '../components/papers/AskPanel';
import { TextView } from '../components/papers/TextView';
import { ContentsList, HeadingCard, entryForHeading, textHeadingFor, useCurrentEntry, useHeadingHover, type HeadingOpen } from '../components/papers/ContentsList';
import { entryAt, onOutlineUpdate, outlineFor, sectionText, type Outline, type OutlineEntry } from '../lib/papers/outline';
import { PAGED_MAX, ReadingSheet } from '../components/papers/ReadingSheet';
import { PHONE_MARGIN, clampSize, isDarkTheme, loadPrefs, savePrefs, themeVars, type ReadingPrefs } from '../lib/reading-prefs';
import { usePagedScroll } from '../hooks/usePagedScroll';
import { useKeepAwake, usePageColour, useReadingMinutes } from '../hooks/useReadingSession';
import { usePinchZoom } from '../components/papers/usePinchZoom';
import { LookupCard, type LookupRequest } from '../components/LookupCard';
import { EditHighlight, Floating, Grabber, NewHighlight, type At } from '../components/papers/Popovers';
import { PageCitations, usePaperCitations } from '../components/papers/CitationCard';
import type { Bibliography } from '../lib/papers/references';
import { AddToList } from '../components/AddToList';
import { builtInFor } from '../lib/collections';
import { api, serverMode } from '../lib/data';
import { goBack } from '../lib/nav';
import {
  PAPER_TAGS, STATUS_LABEL, TAG_WASH, addAnnotation, addMinutes, annotationsFor, deleteAnnotation, deleteOwnGuide, fileBytes, getFile, getMine, getNote,
  getOwnGuide, getState, isMineId, notesMarkdown, onPapersChange, recordProgress, removeFile, saveFile, saveNote, setStatus, toPageRects,
  updateAnnotation, type Annotation, type OwnGuide, type PaperState, type PaperStatus, type PaperTag, type Rect,
} from '../lib/papers/store';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** The guide the contents fall back on: the reader's own, else the shipped one (when there is one). */
const ownGuideFirst = (p: Paper) => (p.guide ? loadReaderGuide(p.id) : getOwnGuide(p.id).then((g) => g?.guide ?? null, () => null));

/**
 * Scanned papers keep their page images as CCITT fax, JBIG2 or JPEG 2000, which pdf.js decodes with WebAssembly it
 * asks for by file name. Without them those pages (and their figures in the text view) come out blank. The files are
 * bundled with hashed names, so they are handed over by name here rather than from a folder.
 */
const WASM: Record<string, string> = { 'jbig2.wasm': jbig2Wasm, 'openjpeg.wasm': openjpegWasm };
class BinaryData {
  async fetch({ kind, filename }: { kind: string; filename: string }): Promise<Uint8Array> {
    const url = kind === 'wasmUrl' ? WASM[filename] : undefined;
    if (!url) throw new Error(`No ${kind} data for ${filename}`);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Unable to load ${url}`);
    return new Uint8Array(await res.arrayBuffer());
  }
}

const TAGS = Object.keys(PAPER_TAGS) as PaperTag[];
const MAX_PAGE_WIDTH = 920;
type Load = { kind: 'loading'; loaded?: number; total?: number; stage?: 'pages' } | { kind: 'ready'; doc: PDFDocumentProxy; sizes: { w: number; h: number }[]; own: string | null } | { kind: 'missing' } | { kind: 'error'; message: string };
type Pending = { parts: { page: number; rects: Rect[]; text: string }[] } & At;
type Editing = { id: string; focus?: boolean } & At;
type PanelTab = 'contents' | 'marks' | 'ask' | 'paper';
/** What fills the screen: the reading guide, the text view or the printed pages. */
type Mode = 'guide' | 'text' | 'page';
type Anchors = Map<string, { page: number; rects: Rect[] }>;
const GUIDE_PREF = 'grove.papers.showGuide';
const VIEW_PREF = 'grove.papers.view';
/** 'guide' when the reader last read a guide: the next paper opens on its guide too. */
const MODE_PREF = 'grove.papers.mode';
const readModePref = () => { try { return localStorage.getItem(MODE_PREF) === 'guide'; } catch { return false; } };
/** Where the reader was in each guide: the part or chapter, and how far into it. */
const PLACE_KEY = 'grove.papers.guidePlace';
type GuidePlace = { at: string; by: number };
const readPlaces = (): Record<string, GuidePlace> => { try { return JSON.parse(localStorage.getItem(PLACE_KEY) ?? '{}') ?? {}; } catch { return {}; } };
/** Phones open in the text view (reflowed, readable at any width); wider screens keep the printed page. */
const readViewPref = (): 'page' | 'text' => {
  try { const v = localStorage.getItem(VIEW_PREF); if (v === 'page' || v === 'text') return v; } catch { /* storage blocked */ }
  return window.innerWidth < 760 ? 'text' : 'page';
};
const readGuidePref = () => { try { return localStorage.getItem(GUIDE_PREF) !== 'off'; } catch { return true; } };

/** Toolbar height (phones add the top safe area on top of this). */
const BAR_H = 52;
const NARROW_Q = '(max-width: 900px)';
/** Follows a media query, so layouts switch when the window is resized or a tablet rotates. */
function useMedia(query: string) {
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const change = () => setOn(mq.matches);
    mq.addEventListener('change', change);
    return () => mq.removeEventListener('change', change);
  }, [query]);
  return on;
}

/**
 * The reader's own styles: app-like chrome (no selectable or flashing controls, pressed states, focus rings), the
 * side panel as a column, a drawer on tablets and a bottom sheet on phones, and skeletons. Scoped to .paper-reader.
 */
const READER_CSS = `
.paper-reader { --pr-bar-h: calc(${BAR_H}px + env(safe-area-inset-top, 0px)); }
.paper-reader a.pr-btn { -webkit-user-select: none; user-select: none; }
.paper-reader .pr-icon { transition: background .12s, color .12s; }
.paper-reader .pr-icon:hover { background: var(--surface-2); }
.paper-reader .pr-icon[aria-pressed="true"], .paper-reader .pr-icon[aria-expanded="true"] { background: var(--surface-2); color: var(--accent) !important; }
.paper-reader .pr-row { transition: background .12s; }
.paper-reader .pr-row:hover, .paper-reader .pr-row:active { background: var(--surface-2); }
.paper-reader .pr-scroll { overscroll-behavior: contain; }
.paper-reader .pr-bar { transition: transform .22s cubic-bezier(.2,.8,.2,1); }
.paper-reader .pr-side { padding-top: var(--pr-bar-offset); transition: padding-top .22s cubic-bezier(.2,.8,.2,1); width: 380px; flex: none; border-left: 1px solid var(--line); background: var(--surface); overflow-y: auto; display: flex; flex-direction: column; overscroll-behavior: contain; }
.paper-reader .pr-grab { display: none; }
.paper-reader .paper-scroller[data-over-heading] .textLayer, .paper-reader .paper-scroller[data-over-heading] .textLayer span { cursor: pointer; }
.paper-reader .paper-textview :is(h3, h4, h5) { cursor: pointer; text-decoration: underline dotted color-mix(in srgb, var(--accent) 55%, transparent); text-decoration-thickness: 1.5px; text-underline-offset: 0.24em; border-radius: 6px; transition: background .15s; }
/* A heading opens its section summary: an underline and a small summary mark say so, on touch screens too. */
.paper-reader .paper-textview :is(h3, h4, h5)::after { content: ''; display: inline-block; width: 0.7em; height: 0.7em; margin-left: 0.4em; vertical-align: 0.05em; background: color-mix(in srgb, var(--accent) 75%, transparent);
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M2 3h12v1.6H2zM2 7.2h12v1.6H2zM2 11.4h8v1.6H2z'/%3E%3C/svg%3E") center / contain no-repeat;
          mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M2 3h12v1.6H2zM2 7.2h12v1.6H2zM2 11.4h8v1.6H2z'/%3E%3C/svg%3E") center / contain no-repeat; }
@media (hover: hover) { .paper-reader .paper-textview :is(h3, h4, h5):hover { background: color-mix(in srgb, var(--accent) 10%, transparent); } }
.paper-reader .pr-head-mark { position: absolute; pointer-events: none; border-bottom: 1.5px dotted color-mix(in srgb, var(--accent) 70%, transparent); border-radius: 3px; transition: background .15s; }
.paper-reader .pr-head-mark.on { background: color-mix(in srgb, var(--accent) 12%, transparent); }
.paper-reader .pr-head-mark i { position: absolute; right: -16px; top: 50%; width: 11px; height: 11px; margin-top: -5.5px; background: color-mix(in srgb, var(--accent) 80%, transparent);
  -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M2 3h12v1.6H2zM2 7.2h12v1.6H2zM2 11.4h8v1.6H2z'/%3E%3C/svg%3E") center / contain no-repeat;
          mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Cpath d='M2 3h12v1.6H2zM2 7.2h12v1.6H2zM2 11.4h8v1.6H2z'/%3E%3C/svg%3E") center / contain no-repeat; }
.paper-reader .pr-sheet { animation: groveSheetUp .26s cubic-bezier(.2,.8,.2,1) both; }
.paper-reader .pr-pop { animation: groveScaleIn .14s both; }
@media (max-width: 1080px) { .paper-reader .pr-mid { display: none !important; } }
@media ${NARROW_Q} {
  .paper-reader .pr-side { position: fixed; top: var(--pr-bar-offset); padding-top: 0; transition: top .22s cubic-bezier(.2,.8,.2,1); right: 0; bottom: 0; width: min(380px, 100vw); z-index: 60; box-shadow: -18px 0 40px -20px rgba(0,0,0,0.4); animation: groveDrawerIn .24s cubic-bezier(.2,.8,.2,1) both; }
}
@media (max-width: 760px) {
  .paper-reader .pr-wide { display: none !important; }
  .paper-reader .grove-scroll::-webkit-scrollbar, .paper-reader .pr-scroll::-webkit-scrollbar { display: none; }
}
@media (max-width: 640px) {
  .paper-reader .pr-side { top: auto; left: 0; right: 0; width: auto !important; height: 88dvh; border-left: none; border-top: 1px solid var(--line-2); border-radius: 18px 18px 0 0; box-shadow: 0 -18px 40px -20px rgba(0,0,0,0.45); animation: groveSheetUp .26s cubic-bezier(.2,.8,.2,1) both; }
  .paper-reader .pr-grab { display: block; }
}
@media (prefers-reduced-motion: reduce) {
  .paper-reader *, .paper-reader *::before { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
}
`;

export default function PaperReader() {
  const { id = '' } = useParams();
  // Catalog documents are bundled; open textbooks and open-access books come from the server's index; papers the
  // reader uploaded are on this device.
  const fromCatalog = paperById(id);
  const [remote, setRemote] = useState<Paper | null | undefined>(undefined);
  useEffect(() => {
    if (fromCatalog || !isMineId(id)) return;
    // Every change on the device is announced; keep the same paper object unless its details changed, or the
    // document would reopen.
    const read = () => getMine(id).then((m) => {
      const next = m ? mineToPaper(m) : null;
      setRemote((cur) => (cur && next && JSON.stringify(cur) === JSON.stringify(next) ? cur : next));
    }, () => setRemote(null));
    read();
    return onPapersChange(read);
  }, [id, fromCatalog]);
  useEffect(() => {
    if (fromCatalog || !isOpenId(id)) return;
    let live = true;
    fetch(`/api/open/${id}`).then((r) => (r.ok ? r.json() : null))
      .then((row: OpenRow | null) => { if (live) setRemote(row ? openRowToPaper(row) : null); })
      .catch(() => { if (live) setRemote(null); });
    return () => { live = false; };
  }, [id, fromCatalog]);
  const paper = fromCatalog ?? remote ?? undefined;
  const navigate = useNavigate();
  const { settings } = useStore();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [reloadKey, setReloadKey] = useState(0);
  const [anns, setAnns] = useState<Annotation[]>([]);
  const [state, setState] = useState<PaperState | undefined>();
  const [stateReady, setStateReady] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [panel, setPanel] = useState(() => window.innerWidth > 1100);
  const [darkPages, setDarkPages] = useState(settings.theme === 'night');
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState<Pending | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [width, setWidth] = useState(800);
  const [guide, setGuide] = useState<Guide | null | undefined>(undefined);
  const [showGuide, setShowGuide] = useState(readGuidePref);
  const [anchors, setAnchors] = useState<Anchors>(() => new Map());
  const [guideOpen, setGuideOpen] = useState<({ key: string } & At) | null>(null);
  const [tab, setTab] = useState<PanelTab>('contents');
  const [askSeed, setAskSeed] = useState<AskSeed | null>(null);
  const [lookup, setLookup] = useState<LookupRequest | null>(null);
  const [textPrefs, setTextPrefsState] = useState<ReadingPrefs>(loadPrefs);
  const setTextPrefs = (p: ReadingPrefs) => { setTextPrefsState(p); savePrefs(p); };
  const [sheet, setSheet] = useState(false);
  const [view, setViewState] = useState<'page' | 'text'>(readViewPref);
  const setView = (v: 'page' | 'text') => { setViewState(v); try { localStorage.setItem(VIEW_PREF, v); } catch { /* storage blocked */ } };
  // Listeners that live for the whole visit read the current view through this ref.
  const viewRef = useRef(view);
  const phone = useIsPhone();
  const narrow = useMedia(NARROW_Q);
  const phoneRef = useRef(phone);
  useEffect(() => { phoneRef.current = phone; }, [phone]);
  // The toolbar slides away while reading on and comes back when the reader scrolls up, clicks or taps the page,
  // moves the mouse to the top edge, or tabs into it. It stays while the reading options are open.
  const [chrome, setChrome] = useState(true);
  const barShown = chrome || sheet;
  // A mouse at the top edge of the window brings the toolbar back, the way full-screen apps do.
  useEffect(() => {
    const onMove = (e: PointerEvent) => { if (e.pointerType === 'mouse' && e.clientY < 48) setChrome(true); };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);
  // Programmatic jumps scroll the reader too; popovers opened right after one must not close on that scroll.
  const quietUntil = useRef(0);
  const scroller = useRef<HTMLDivElement>(null);
  const pagesBox = useRef<HTMLDivElement>(null);
  const restored = useRef(false);
  const textCache = useRef<{ doc: PDFDocumentProxy; text: Promise<string> } | null>(null);
  // Contents: the open document's outline (undefined while it is worked out), a heading's card, a guide section to show.
  const [outlineOf, setOutlineOf] = useState<{ doc: PDFDocumentProxy; outline: Outline | null } | null>(null);
  const outline = load.kind === 'ready' && outlineOf?.doc === load.doc ? outlineOf.outline : undefined;
  const [headingOpen, setHeadingOpen] = useState<HeadingOpen | null>(null);
  const [guideFocus, setGuideFocus] = useState<{ section: number; at: number } | null>(null);
  // Any paper can have a guide written for it (books and the open-book index cannot).
  const canGenerate = !!paper && paper.kind !== 'book' && !isOpenId(paper.id);
  const hasGuide = !!paper?.guide || canGenerate;
  const [guideMode, setGuideMode] = useState(readModePref);
  const guideOn = guideMode && hasGuide;
  useEffect(() => { viewRef.current = guideOn ? 'text' : view; }, [view, guideOn]);
  // Once opened, the guide stays behind the paper with its place and its open notes.
  const [guideSeen, setGuideSeen] = useState(guideOn);
  if (guideOn && !guideSeen) setGuideSeen(true);
  const guideBox = useRef<HTMLDivElement>(null);
  const [guideAt, setGuideAt] = useState('');
  const [guidePct, setGuidePct] = useState(0);

  // Pinch to zoom: printed pages scale around the fingers; in the text view, pinch sets the text size.
  usePinchZoom({
    scroller,
    enabled: load.kind === 'ready' && !guideOn,
    target: () => (view === 'text' ? scroller.current?.querySelector<HTMLElement>('.paper-textview') ?? null : pagesBox.current),
    zoom: view === 'text' ? textPrefs.size : zoom,
    min: view === 'text' ? 0.75 : 0.5,
    max: view === 'text' ? 2 : 3,
    doubleTapZoom: view === 'page' ? 2 : undefined,
    onZoom: (next, at) => {
      // The re-layout and scroll restore that follow a zoom are not the reader scrolling: leave the toolbar alone.
      quietUntil.current = Date.now() + 900;
      const el = scroller.current;
      if (!el) return;
      if (view === 'page') {
        // Keep the spot under the fingers where it was: pages scale with the zoom, so scroll by the same factor.
        const f = next / zoom, cx = el.scrollLeft + at.x, cy = el.scrollTop + at.y;
        setZoom(next);
        requestAnimationFrame(() => requestAnimationFrame(() => { el.scrollLeft = cx * f - at.x; el.scrollTop = cy * f - at.y; }));
      } else {
        // Text reflows, so keep the paragraph under the fingers at the same height on screen.
        const box = el.getBoundingClientRect();
        const block = (document.elementFromPoint(box.left + at.x, box.top + at.y) as HTMLElement | null)?.closest<HTMLElement>('.paper-textview p, .paper-textview h2, .paper-textview h3, .paper-textview h4, .paper-textview figure');
        const before = block?.getBoundingClientRect().top;
        setTextPrefs({ ...textPrefs, size: next });
        if (block && before != null) requestAnimationFrame(() => requestAnimationFrame(() => { el.scrollTop += block.getBoundingClientRect().top - before; }));
      }
    },
  });


  const scrollToPage = (n: number, y = 0) => {
    const el = scroller.current;
    const node = el?.querySelector<HTMLElement>(`[data-page="${n}"]`);
    if (!el || !node) return;
    quietUntil.current = Date.now() + 600;
    const bar = BAR_H; // the toolbar overlays the top of the reading area
    el.scrollTo({ top: node.offsetTop - 16 - bar + y * node.offsetHeight - (y ? el.clientHeight * 0.3 : 0), behavior: 'auto' });
  };
  // ── text view: the page's colours, and reading it a page at a time on phones and tablets ──
  const textView = view === 'text' && load.kind === 'ready';
  const textTheme = textPrefs.theme === 'app' && darkPages && settings.theme !== 'night' ? 'night' : textPrefs.theme;
  const small = useMedia(`(max-width: ${PAGED_MAX - 1}px)`);
  const turns = small && textPrefs.layout !== 'scroll';
  const paged = textView && !guideOn && turns;
  usePageColour(textView || guideOn ? textTheme : 'app', settings.theme);
  useKeepAwake();
  const turning = usePagedScroll({
    scroller, enabled: paged,
    content: () => scroller.current?.querySelector<HTMLElement>('.paper-textview') ?? null,
    onTurn: () => { quietUntil.current = Date.now() + 500; setChrome(false); setPending(null); setEditing(null); setGuideOpen(null); setHeadingOpen(null); },
  });
  const guidePaged = guideOn && turns;
  const guideTurning = usePagedScroll({
    scroller: guideBox, enabled: guidePaged,
    content: () => guideBox.current?.querySelector<HTMLElement>('.paper-guide') ?? null,
    onTurn: () => { quietUntil.current = Date.now() + 500; setChrome(false); },
  });
  const reopen = () => { setLoad({ kind: 'loading' }); setReloadKey((k) => k + 1); setAnchors(new Map()); };
  // Citations: the bibliography (read in idle time), the card on hover or tap, and "Go to reference".
  const citations = usePaperCitations({ doc: load.kind === 'ready' ? load.doc : null, paperId: paper?.id ?? '', root: scroller, phone, view, scrollToPage });

  // ── reading guide ──
  useEffect(() => {
    if (!paper?.guide) return;
    let live = true;
    loadGuide(paper.id).then((g) => { if (live) setGuide(g); });
    return () => { live = false; };
  }, [paper]);
  // A guide Claude wrote for this reader wins over the shipped one; it is read from the device (undefined until then).
  const [ownGuide, setOwnGuide] = useState<OwnGuide | null | undefined>(undefined);
  useEffect(() => {
    if (!paper) return;
    let live = true;
    const read = () => getOwnGuide(paper.id).then((g) => { if (live) setOwnGuide((cur) => (cur?.meta.createdAt === g?.meta.createdAt && cur !== undefined ? cur : g ?? null)); });
    read();
    const off = onPapersChange(read);
    return () => { live = false; off(); };
  }, [paper]);
  const guideData = ownGuide === undefined ? undefined : ownGuide ? ownGuide.guide : paper?.guide ? guide : null;
  // A different guide pins different notes: forget the old guide's anchors (highlights found by quote stay).
  const [anchorsFor, setAnchorsFor] = useState(guideData);
  if (anchorsFor !== guideData) {
    setAnchorsFor(guideData);
    setAnchors((prev) => new Map([...prev].filter(([k]) => k.startsWith('a:'))));
  }
  const marks = useMemo(() => (guideData ? guideMarks(guideData) : []), [guideData]);
  const marksByPage = useMemo(() => {
    const m = new Map<number, GuideMark[]>();
    for (const g of marks) m.set(g.page, [...(m.get(g.page) ?? []), g]);
    return m;
  }, [marks]);
  const onAnchors = (page: number, found: Map<string, Rect[]>) => setAnchors((prev) => {
    const next = new Map(prev);
    for (const [k, rects] of found) next.set(k, { page, rects });
    return next;
  });
  const toggleGuide = () => setShowGuide((v) => { try { localStorage.setItem(GUIDE_PREF, v ? 'off' : 'on'); } catch { /* storage blocked */ } return !v; });

  /** Scrolls the guide to a part or chapter, `by` pixels into it. */
  const goInGuide = (at: string, by = 0) => {
    const el = guideBox.current, node = el?.querySelector<HTMLElement>(`[data-guide-at="${at}"]`);
    if (!el || !node) return;
    quietUntil.current = Date.now() + 600;
    el.scrollTop += node.getBoundingClientRect().top - el.getBoundingClientRect().top - BAR_H - 14 + by;
  };
  const guideMounted = guideSeen && !!guideData;
  const guideReady = guideOn && !!guideData;
  // Open a guide where it was left, then keep the place as it is read.
  useEffect(() => {
    const el = guideBox.current;
    if (!el || !guideMounted || !paper) return;
    const place = readPlaces()[paper.id];
    if (place) goInGuide(place.at, place.by);
    let save: number | undefined;
    let lastTop = el.scrollTop;
    const read = () => {
      const top = el.getBoundingClientRect().top + BAR_H + 14;
      let at: HTMLElement | null = null;
      for (const n of el.querySelectorAll<HTMLElement>('[data-guide-at]')) { if (n.getBoundingClientRect().top <= top + 60) at = n; else break; }
      const end = guideBox.current?.querySelector<HTMLElement>('.paper-guide')?.lastElementChild?.getBoundingClientRect().bottom ?? 0;
      const left = Math.max(0, end - el.getBoundingClientRect().bottom);
      setGuideAt(at?.dataset.guideAt ?? '');
      setGuidePct(Math.round((el.scrollTop / Math.max(1, el.scrollTop + left)) * 100));
      return at ? { at: at.dataset.guideAt!, by: Math.round(top - at.getBoundingClientRect().top) } : null;
    };
    const onScroll = () => {
      const dy = el.scrollTop - lastTop;
      lastTop = el.scrollTop;
      if (Date.now() > quietUntil.current) {
        if (el.scrollTop < 40 || dy < -8) setChrome(true);
        else if (dy > 8) setChrome(false);
      }
      const now = read();
      window.clearTimeout(save);
      save = window.setTimeout(() => {
        const all = readPlaces();
        if (now) all[paper.id] = now; else delete all[paper.id];
        try { localStorage.setItem(PLACE_KEY, JSON.stringify(all)); } catch { /* storage blocked */ }
      }, 400);
    };
    const first = requestAnimationFrame(read);
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => { el.removeEventListener('scroll', onScroll); window.clearTimeout(save); cancelAnimationFrame(first); };
  }, [guideMounted, paper]);

  // ── AI: the PDF's text, extracted once per open document ──
  const paperText = () => {
    if (load.kind !== 'ready') return Promise.resolve('');
    if (textCache.current?.doc !== load.doc) textCache.current = { doc: load.doc, text: documentText(load.doc) };
    return textCache.current.text;
  };
  const paperPdf = async () => {
    if (load.kind !== 'ready') return null;
    const bytes = await load.doc.getData();
    if (bytes.length > 24 * 1024 * 1024) return null;
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  const guideSummary = guideData
    ? [`Summary: ${guideData.tldr}`, ...guideData.sections.map((s) => `${s.title} (p. ${s.page}): ${s.summary}`)].join('\n')
    : '';
  const askAI = (question: string, effort: 'low' | 'medium' = 'medium') => {
    setAskSeed({ id: Date.now(), question, effort });
    setTab('ask');
    setPanel(true);
  };
  const appendNote = async (text: string) => {
    if (!paper) return;
    const current = (await getNote(paper.id)).trim();
    await saveNote(paper.id, `${current ? `${current}\n\n` : ''}${text.trim()}`);
  };

  // ── data ──
  useEffect(() => {
    if (!paper) return;
    const read = async () => { setAnns(await annotationsFor(paper.id)); setState(await getState(paper.id)); setStateReady(true); };
    read();
    return onPapersChange(read);
  }, [paper]);

  useEffect(() => {
    if (!paper) return;
    let cancelled = false;
    let doc: PDFDocumentProxy | null = null;
    restored.current = false;
    (async () => {
      try {
        const own = await getFile(paper.id);
        if (!own && !paper.pdfSource) { setLoad({ kind: 'missing' }); return; }
        const task = own
          // fontExtraProperties keeps real font names (bold, italic) for the text view's reflow.
          ? pdfjs.getDocument({ data: await fileBytes(own), fontExtraProperties: true, BinaryDataFactory: BinaryData })
          : pdfjs.getDocument({ url: pdfAddress(paper), disableRange: true, disableStream: true, fontExtraProperties: true, BinaryDataFactory: BinaryData });
        // Show how much of the file has arrived (a few times a second at most).
        let shown = 0;
        task.onProgress = ({ loaded, total }: { loaded: number; total: number }) => {
          if (cancelled || Date.now() - shown < 250) return;
          shown = Date.now();
          setLoad({ kind: 'loading', loaded, total });
        };
        doc = await task.promise;
        if (!cancelled && doc.numPages > 40) setLoad({ kind: 'loading', stage: 'pages' });
        const sizes: { w: number; h: number }[] = [];
        for (let n = 1; n <= doc.numPages; n++) {
          const vp = (await doc.getPage(n)).getViewport({ scale: 1 });
          sizes.push({ w: vp.width, h: vp.height });
        }
        if (cancelled) { doc.destroy(); return; }
        setLoad({ kind: 'ready', doc, sizes, own: own?.name ?? null });
      } catch (e) {
        if (!cancelled) setLoad({ kind: 'error', message: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => { cancelled = true; doc?.destroy(); };
  }, [paper, reloadKey]);

  // ── contents: the PDF's outline, else the guide's sections, else headings detected in idle time ──
  useEffect(() => {
    if (load.kind !== 'ready' || !paper) return;
    let live = true;
    const doc = load.doc;
    const key = `${paper.id}:${doc.fingerprints[0] ?? ''}`;
    const off = onOutlineUpdate(key, (o) => { if (live) setOutlineOf({ doc, outline: o }); });
    outlineFor(key, doc as never, pdfjs.OPS, ownGuideFirst(paper), () => doc.loadingTask.destroyed)
      .then((o) => { if (live) setOutlineOf({ doc, outline: o }); }, () => { if (live) setOutlineOf({ doc, outline: null }); });
    return () => { live = false; off(); };
  }, [load, paper]);

  // ── layout: page width follows the scroller ──
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, [load.kind]);
  const pageWidth = Math.round(Math.min(MAX_PAGE_WIDTH, Math.max(280, width - 88)) * zoom);

  // ── restore position once, then track the current page ──
  const pages = load.kind === 'ready' ? load.sizes.length : 0;
  const [currentEntry, pinEntry] = useCurrentEntry(scroller, outline?.entries, view, load.kind === 'ready');
  useHeadingHover(scroller, outline?.entries, load.kind === 'ready' && view === 'page');
  useEffect(() => {
    if (load.kind !== 'ready' || restored.current || !stateReady) return;
    restored.current = true;
    const target = state?.page ?? 1;
    if (target > 1) requestAnimationFrame(() => scrollToPage(target));
    recordProgress(paper!.id, target, pages);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [load.kind, stateReady]);

  useEffect(() => {
    const el = scroller.current;
    if (!el || load.kind !== 'ready') return;
    let t: number | undefined;
    let lastTop = el.scrollTop;
    const onScroll = () => {
      const dy = el.scrollTop - lastTop;
      lastTop = el.scrollTop;
      if (Date.now() > quietUntil.current) {
        setPending(null);
        setEditing(null);
        setGuideOpen(null);
        setHeadingOpen(null);
        // Hide the toolbar when reading on, show it when the reader scrolls back or reaches the top.
        if (el.scrollTop < 40 || dy < -8) setChrome(true);
        else if (dy > 8) setChrome(false);
      }
      const mid = el.getBoundingClientRect().top + el.clientHeight * 0.35;
      let current = 1;
      for (const node of el.querySelectorAll<HTMLElement>('[data-page]')) {
        if (node.getBoundingClientRect().top <= mid) current = +node.dataset.page!;
        else break;
      }
      setPage(current);
      window.clearTimeout(t);
      t = window.setTimeout(() => { if (restored.current) recordProgress(paper!.id, current, pages); }, 1200);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => { el.removeEventListener('scroll', onScroll); window.clearTimeout(t); };
  }, [load.kind, pages, paper]);

  // ── reading time: one minute at a time while the tab is visible and the reader is active ──
  useReadingMinutes(() => {
    if (!paper || (load.kind !== 'ready' && !guideReady)) return;
    addMinutes(paper.id, 1);
    // Offline builds count papers in the week's reading; the backend only takes sessions for its own books.
    if (!serverMode) api.logSession(`paper:${paper.id}`, 1).catch(() => {});
  });

  // Highlights made in the text view carry no rectangles; the page view finds them by their quote.
  const annsView = anns.map((a) => (a.rects.length ? a : { ...a, rects: anchors.get(`a:${a.id}`)?.rects ?? [] }));
  const scrollToMark = (key: string) => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-hl="${key}"]`);
    if (!el) return false;
    quietUntil.current = Date.now() + 600;
    el.scrollIntoView({ block: 'center' });
    return true;
  };

  const jumpToMark = (m: GuideMark) => {
    showGuidePage(false);
    const go = () => {
      if (view === 'text') { if (scrollToMark(`g:${m.key}`)) return true; scrollToPage(m.page); return false; }
      const at = anchors.get(m.key);
      scrollToPage(m.page, at?.rects[0]?.[1] ?? 0);
      return !!at;
    };
    if (!go()) window.setTimeout(go, 450);
    setFlash(`g:${m.key}`);
    window.setTimeout(() => setFlash((f) => (f === `g:${m.key}` ? null : f)), 1800);
    if (!showGuide) toggleGuide();
    if (window.innerWidth < 900) setPanel(false);
  };

  /** Shows the guide, or the paper under it. */
  const showGuidePage = (on: boolean) => {
    if (on === guideOn) return;
    setGuideMode(on);
    try { localStorage.setItem(MODE_PREF, on ? 'guide' : 'paper'); } catch { /* storage blocked */ }
    setPending(null); setEditing(null); setGuideOpen(null); setHeadingOpen(null); setChrome(true);
  };

  const jumpTo = (a: Annotation) => {
    showGuidePage(false);
    if (view === 'text') { if (!scrollToMark(`a:${a.id}`)) { scrollToPage(a.page); window.setTimeout(() => scrollToMark(`a:${a.id}`), 500); } }
    else scrollToPage(a.page, (a.rects[0] ?? anchors.get(`a:${a.id}`)?.rects[0])?.[1] ?? 0);
    setFlash(a.id);
    window.setTimeout(() => setFlash((f) => (f === a.id ? null : f)), 1600);
    if (window.innerWidth < 900) setPanel(false);
  };

  // ── contents: jump to an entry, open a heading's card ──
  const jumpToEntry = (e: OutlineEntry, i: number) => {
    pinEntry(i);
    if (view === 'page') scrollToPage(e.page, e.y ?? 0);
    else {
      // The text view: to the heading itself once its page has been reflowed, the page until then.
      const go = () => {
        const el = scroller.current, h = textHeadingFor(el, outline?.entries ?? [], i);
        if (!el || !h) return false;
        quietUntil.current = Date.now() + 600;
        el.scrollTop += h.getBoundingClientRect().top - el.getBoundingClientRect().top - BAR_H - 14;
        return true;
      };
      if (!go()) {
        scrollToPage(e.page);
        let tries = 0;
        const again = () => { if (!go() && ++tries < 10) window.setTimeout(again, 250); };
        window.setTimeout(again, 150);
      }
    }
    if (window.innerWidth < 900) setPanel(false);
  };
  /** A heading in the text view: its card, under it. */
  const openTextHeading = (h: HTMLElement) => {
    const text = (h.textContent ?? '').replace(/\s+/g, ' ').trim();
    const pageNo = +(h.closest<HTMLElement>('[data-page]')?.dataset.page ?? page);
    const r = h.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(h);
    const w = range.getBoundingClientRect().width || r.width;
    setPending(null); setEditing(null); setGuideOpen(null);
    setHeadingOpen({ title: text, page: pageNo, entry: entryForHeading(outline?.entries ?? [], text, pageNo), at: { x: r.left + Math.min(w, 360) / 2, y: r.bottom + 2, top: r.top } });
  };
  const toggleContents = () => { if (panel && tab === 'contents') setPanel(false); else { setTab('contents'); setPanel(true); } };
  const showGuideSection = (section: number) => { setHeadingOpen(null); setGuideFocus({ section, at: Date.now() }); showGuidePage(true); if (window.innerWidth < 900) setPanel(false); };
  // Asked for a chapter's notes: go there once the guide is on screen (after it returns to its last place).
  useEffect(() => {
    if (!guideFocus || !guideReady) return;
    const t = window.setTimeout(() => goInGuide(`chapter-${guideFocus.section}`), 60);
    return () => window.clearTimeout(t);
  }, [guideFocus, guideReady]);
  const askSection = async (h: HeadingOpen) => {
    setHeadingOpen(null);
    const s = load.kind === 'ready' && outline && h.entry >= 0 ? await sectionText(load.doc as never, outline.entries, h.entry).catch(() => null) : null;
    askAI(s?.text
      ? `Summarise the section "${h.title}" (pages ${s.from}${s.to > s.from ? `–${s.to}` : ''}): its main points, how it fits the paper's argument, and anything a reader might miss.\n\nThe section's text:\n\n${s.text}`
      : `Summarise the section "${h.title}" on page ${h.page}: its main points, how it fits the paper's argument, and anything a reader might miss.`, 'low');
  };
  // T opens and closes the contents, G switches between the guide and the paper (also + - 0 and Escape, below).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key !== 't' && e.key !== 'g') || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement)?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 't') toggleContents();
      else if (hasGuide) showGuidePage(!guideOn);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // ── keyboard ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest('input, textarea, select');
      if (e.key === 'Escape') {
        setPending(null); setEditing(null); setGuideOpen(null); setLookup(null); setHeadingOpen(null);
        // The panel is an overlay on narrow screens: Escape closes it too (but not while typing in it).
        if (!typing && window.matchMedia(NARROW_Q).matches) setPanel(false);
        return;
      }
      if (typing) return;
      // In the text view, + and - change the text size; on the printed page, the zoom.
      const sizeBy = (d: number) => setTextPrefsState((p) => { const n = { ...p, size: clampSize(p.size + d) }; savePrefs(n); return n; });
      const text = viewRef.current === 'text';
      if (e.key === '+' || e.key === '=') { if (text) sizeBy(0.05); else setZoom((z) => Math.min(3, +(z + 0.1).toFixed(2))); }
      if (e.key === '-') { if (text) sizeBy(-0.05); else setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2))); }
      if (e.key === '0') { if (text) setTextPrefsState((p) => { const n = { ...p, size: 1 }; savePrefs(n); return n; }); else setZoom(1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Touch screens select with a long press and drag handles, without a pointerup on the text: watch the selection.
  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    let t: number | undefined;
    const onChange = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => {
        const sel = window.getSelection();
        const root = scroller.current;
        if (!root || !sel || sel.isCollapsed || !sel.rangeCount || !root.contains(sel.anchorNode)) return;
        const box = sel.getRangeAt(0).getBoundingClientRect();
        if (viewRef.current === 'text') {
          // The text view has no PDF text layer: take the selected words and the page they sit on.
          const text = sel.toString().replace(/\s+/g, ' ').trim();
          const pageNo = +((sel.anchorNode?.parentElement?.closest('[data-page]') as HTMLElement | null)?.dataset.page ?? 1);
          if (text.length > 2) setPending({ parts: [{ page: pageNo, rects: [], text }], x: box.left + box.width / 2, y: box.bottom + 24, top: box.top });
          return;
        }
        const parts = selectionParts(sel.getRangeAt(0), root);
        if (parts.length) setPending({ parts, x: box.left + box.width / 2, y: box.bottom + 24, top: box.top });
      }, 450);
    };
    document.addEventListener('selectionchange', onChange);
    return () => { document.removeEventListener('selectionchange', onChange); window.clearTimeout(t); };
  }, []);

  // ── selection → highlight; click → edit ──
  const onPointerUp = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-popover]') || turning.swiped()) return;
    // A click on a citation opens its card (see CitationCard); a selection that ends on one still highlights.
    // Checked before the heading paths below, so a citation inside a heading opens the citation card only.
    if ((e.target as HTMLElement).closest('[data-cite]') && window.getSelection()?.isCollapsed !== false) {
      setPending(null); setEditing(null); setGuideOpen(null); setHeadingOpen(null);
      return;
    }
    const at = { x: e.clientX, y: e.clientY };
    // A plain tap on a phone (no selection, nothing under the finger) shows or hides the toolbar, the way reading
    // apps do; when a popover is open, the tap only closes it.
    const touchTap = e.pointerType === 'touch' && phone;
    const hadPopover = !!(pending || editing || guideOpen);
    // A tap toggles the toolbar; a mouse click only brings it back (clicking to read should not hide it).
    // Reading by the page, a tap at the sides turns it.
    const tapChrome = () => { if (hadPopover) return; if (paged && !chrome && turning.tap(at.x)) return; if (touchTap) setChrome((c) => !c); else setChrome(true); };
    window.setTimeout(() => {
      const sel = window.getSelection();
      if (view === 'text') {
        if (sel && !sel.isCollapsed && sel.rangeCount && scroller.current?.contains(sel.anchorNode)) {
          const text = sel.toString().replace(/\s+/g, ' ').trim();
          const pageNo = +((sel.anchorNode?.parentElement?.closest('[data-page]') as HTMLElement | null)?.dataset.page ?? page);
          const box = sel.getRangeAt(0).getBoundingClientRect();
          if (text.length > 2) { setEditing(null); setPending({ parts: [{ page: pageNo, rects: [], text }], x: box.left + box.width / 2, y: box.bottom, top: box.top }); return; }
        }
        setPending(null);
        setEditing(null);
        setGuideOpen(null);
        // A plain click on a section heading opens its card (the guide's summary of the section).
        const head = (e.target as HTMLElement).closest<HTMLElement>('.paper-textview h3, .paper-textview h4, .paper-textview h5');
        if (head) { openTextHeading(head); return; }
        setHeadingOpen(null);
        tapChrome();
        return;
      }
      if (sel && !sel.isCollapsed && sel.rangeCount) {
        const parts = selectionParts(sel.getRangeAt(0), scroller.current!);
        if (parts.length) {
          const box = sel.getRangeAt(0).getBoundingClientRect();
          setEditing(null);
          setPending({ parts, x: box.left + box.width / 2, y: box.bottom, top: box.top });
          return;
        }
      }
      setPending(null);
      const node = (document.elementFromPoint(at.x, at.y) as HTMLElement | null)?.closest<HTMLElement>('[data-page]');
      if (!node) { setEditing(null); setGuideOpen(null); tapChrome(); return; }
      const box = node.getBoundingClientRect();
      const fx = (at.x - box.left) / box.width, fy = (at.y - box.top) / box.height;
      const inside = (rects: Rect[]) => rects.some(([x, y, w, h]) => fx >= x && fx <= x + w && fy >= y - 0.002 && fy <= y + h + 0.002);
      const hit = annsView.find((a) => a.page === +node.dataset.page! && inside(a.rects));
      setEditing(hit ? { id: hit.id, x: at.x, y: at.y + 10, top: at.y - 14 } : null);
      const mark = !hit && showGuide ? [...anchors].find(([, v]) => v.page === +node.dataset.page! && inside(v.rects)) : undefined;
      setGuideOpen(mark ? { key: mark[0], x: at.x, y: at.y + 10, top: at.y - 14 } : null);
      // A section heading opens its card (the guide's summary of the section).
      const hi = !hit && !mark && outline ? entryAt(outline.entries, +node.dataset.page!, fx, fy) : -1;
      const he = hi >= 0 ? outline!.entries[hi] : undefined;
      setHeadingOpen(he?.box ? { title: he.title, page: he.page, entry: hi, at: { x: box.left + (he.box[0] + Math.min(he.box[2], 0.4) / 2) * box.width, y: box.top + (he.box[1] + he.box[3]) * box.height + 4, top: box.top + he.box[1] * box.height } } : null);
      if (!hit && !mark && !he) tapChrome();
    }, 0);
  };

  const create = async (tag: PaperTag, withNote = false) => {
    if (!pending || !paper) return;
    let first: Annotation | null = null;
    for (const part of pending.parts) {
      const a = await addAnnotation({ paperId: paper.id, page: part.page, rects: part.rects, text: part.text, tag });
      first ??= a;
    }
    window.getSelection()?.removeAllRanges();
    const { x, y, top } = pending;
    setPending(null);
    if (withNote && first) setEditing({ id: first.id, x, y, top, focus: true });
  };

  if (!paper) {
    const looking = (isOpenId(id) || isMineId(id)) && remote === undefined;
    return (
      <div className="paper-reader" style={{ ...rootStyle, ['--pr-bar-offset' as string]: barShown ? 'var(--pr-bar-h)' : '0px' }}
>
        <style>{READER_CSS}</style>
        <header className="grove-chrome" style={barStyle}>
          <button className="pr-icon" aria-label="Back" onClick={() => goBack(navigate, '/discover')} style={iconBtn}><I.back size={19} /></button>
          {looking
            ? <div style={{ flex: 1, minWidth: 0 }}><Skeleton h={14} w="55%" style={{ marginBottom: 6 }} /><Skeleton h={10} w="35%" /></div>
            : <div style={{ flex: 1, fontFamily: 'var(--read)', fontSize: 16 }}>Not found</div>}
        </header>
        <div className="pr-scroll" style={{ flex: 1, overflow: 'auto', background: 'var(--surface-2)' }}>
          {looking
            ? <ReaderSkeleton view={view} width={Math.min(MAX_PAGE_WIDTH, window.innerWidth - 88)} label="Opening…" detail="" />
            : (
              isMineId(id) ? (
                <StateCard title="This paper isn't on this device" body="Papers you upload stay on the device you uploaded them on, and this one may have been deleted. Upload it again to read it here.">
                  <button style={primaryBtn} onClick={() => navigate('/library')}>Go to your reading</button>
                </StateCard>
              ) : (
                <StateCard title="This paper isn't in the catalogue" body="The link may be out of date, or the paper was renamed. Find it again in Discover.">
                  <button style={primaryBtn} onClick={() => navigate('/discover')}>Go to Discover</button>
                </StateCard>
              )
            )}
        </div>
      </div>
    );
  }

  const editingAnn = editing ? anns.find((a) => a.id === editing.id) : undefined;
  const byPage = new Map<number, Annotation[]>();
  for (const a of annsView) byPage.set(a.page, [...(byPage.get(a.page) ?? []), a]);
  // Outline headings with a known box, by page: the printed view marks them as clickable (they open a summary card).
  const headingsByPage = new Map<number, { i: number; box: [number, number, number, number] }[]>();
  (outline?.entries ?? []).forEach((e, i) => { if (e.box) headingsByPage.set(e.page, [...(headingsByPage.get(e.page) ?? []), { i, box: e.box }]); });
  const quoteAnns = new Map<number, { key: string; quote: string }[]>();
  for (const a of anns) if (!a.rects.length) quoteAnns.set(a.page, [...(quoteAnns.get(a.page) ?? []), { key: `a:${a.id}`, quote: a.text.slice(0, 300) }]);
  const ready = load.kind === 'ready';
  const mine = isMineId(paper.id);
  const backTo = mine ? '/library' : `/c/${builtInFor(paper.collections[0])?.id ?? (isOpenId(paper.id) ? 'open-library' : 'systems-papers')}`;
  const generator = canGenerate
    ? (o: { onClose?: () => void; onStarted: () => void; replacing?: 'own' | 'shipped' }) => (
      <GenerateGuide paper={paper} ready={ready} paperText={paperText} paperPdf={paperPdf} onKeySetup={() => { setTab('ask'); setPanel(true); }} {...o} />
    )
    : undefined;
  const downloadHref = paper.pdfSource && ready && !load.own ? downloadAddress(paper) : undefined;
  // The minus/plus pair zooms the printed page, and sets the text size in the text view.
  const sizeTo = (n: number) => setTextPrefs({ ...textPrefs, size: clampSize(n) });
  const mode: Mode = guideOn ? 'guide' : view;
  const scaleBy = (d: number) => (mode !== 'page' ? sizeTo(textPrefs.size + d / 2) : setZoom((z) => Math.min(3, Math.max(0.5, +(z + d).toFixed(2)))));
  const scalePct = Math.round((mode !== 'page' ? textPrefs.size : zoom) * 100);
  const switchView = (v: 'page' | 'text') => { if (v === view) return; const at = page; setView(v); requestAnimationFrame(() => requestAnimationFrame(() => scrollToPage(at))); };
  const switchMode = (m: Mode) => { showGuidePage(m === 'guide'); if (m !== 'guide') switchView(m); };
  const modes: Mode[] = hasGuide ? ['guide', 'text', 'page'] : ['text', 'page'];
  // A guide that is already written can be read whether or not the PDF opens.
  const guideWritten = !!paper.guide || !!ownGuide;
  const partTitle = guideData && (/^chapter-/.test(guideAt) ? guideData.sections[+guideAt.slice(8)]?.title : guideParts(guideData).find((p) => p.key === guideAt)?.title);
  const collect = <AddToList compact item={{ ref: `paper:${paper.id}`, title: paper.title, by: paper.authors }} />;

  return (
    <div className="paper-reader" data-paged={paged || guidePaged || undefined} style={{ ...rootStyle, ...(textView || guideOn ? themeVars(textTheme) : {}), ['--pr-bar-offset' as string]: barShown ? 'var(--pr-bar-h)' : '0px' }}>
      <style>{READER_CSS}</style>
      {/* toolbar: overlays the reading area and slides away while reading */}
      <header className="pr-bar grove-chrome" onFocus={() => setChrome(true)} style={{
        ...barStyle, position: 'absolute', top: 0, left: 0, right: 0, zIndex: 50,
        transform: barShown ? 'none' : 'translateY(-100%)',
      }}>
        <button className="pr-icon" aria-label="Back" title="Back" onClick={() => goBack(navigate, backTo)} style={iconBtn}><I.back size={19} /></button>
        <div style={{ minWidth: 0, flex: 1, paddingRight: 4 }}>
          <div style={{ fontFamily: 'var(--read)', fontSize: phone ? 15.5 : 16, lineHeight: 1.25, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{paper.short && phone ? paper.short : paper.title}</div>
          <div style={{ fontSize: 11.5, color: 'var(--ink-3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{citeLine(paper)}</div>
        </div>
        {(ready || guideOn) && (
          <>
            {!guideOn && <><PageJump page={page} pages={pages} onJump={(n) => scrollToPage(n)} /><Sep mid /></>}
            <div className="pr-wide pr-mid" role="group" aria-label={mode !== 'page' ? 'Text size' : 'Zoom'} style={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <button className="pr-icon" aria-label={mode !== 'page' ? 'Smaller text' : 'Zoom out'} title={mode !== 'page' ? 'Smaller text (-)' : 'Zoom out (-)'} style={iconBtn} onClick={() => scaleBy(-0.1)}><I.minus size={16} /></button>
              <button className="pr-icon" title={mode !== 'page' ? 'Default text size (0)' : 'Fit width (0)'} aria-label={mode !== 'page' ? `Text size ${scalePct}%, reset` : `Zoom ${scalePct}%, fit width`}
                style={{ ...iconBtn, width: 46, fontSize: 11.5, fontFamily: 'var(--mono)', color: 'var(--ink-2)' }} onClick={() => (mode !== 'page' ? sizeTo(1) : setZoom(1))}>{scalePct}%</button>
              <button className="pr-icon" aria-label={mode !== 'page' ? 'Larger text' : 'Zoom in'} title={mode !== 'page' ? 'Larger text (+)' : 'Zoom in (+)'} style={iconBtn} onClick={() => scaleBy(0.1)}><I.plus size={16} /></button>
            </div>
            <Sep />
            <ViewSwitch view={mode} modes={modes} onChange={switchMode} />
            {phone && hasGuide && <ViewSwitch phone view={guideOn ? 'guide' : view} modes={['guide', view]} onChange={switchMode} />}
            <Sep />
            {marks.length > 0 && !guideOn && (
              <button className="pr-icon pr-wide" aria-label="Reading guide notes in the text" title="Show the reading guide's notes in the text" aria-pressed={showGuide} onClick={toggleGuide}
                style={{ ...iconBtn, width: 'auto', gap: 6, padding: '0 10px', display: 'inline-flex', alignItems: 'center' }}>
                <I.layers size={16} /><span style={{ fontSize: 12.5, fontWeight: 600 }}>Notes</span>
              </button>
            )}
            {!guideOn && <button className="pr-icon pr-wide" aria-label="Dark pages" title="Dark pages" aria-pressed={darkPages} style={iconBtn} onClick={() => setDarkPages((d) => !d)}><I.moon size={17} /></button>}
            <button className="pr-icon" aria-label="Reading options" title="Reading options: text, theme, view and more" aria-expanded={sheet} onClick={() => setSheet((v) => !v)}
              style={{ ...iconBtn, fontFamily: 'var(--read)', fontSize: 17, fontWeight: 600 }}>Aa</button>
          </>
        )}
        {!ready && !guideOn && guideWritten && (
          <>
            <ViewSwitch view={mode} modes={modes} onChange={switchMode} />
            {phone && <ViewSwitch phone view={view} modes={['guide', view]} onChange={switchMode} />}
          </>
        )}
        <Sep />
        <span className="pr-wide" style={{ display: 'inline-flex' }}>{collect}</span>
        {downloadHref && (
          <a className="pr-icon pr-wide pr-btn" href={downloadHref} download aria-label="Download PDF" title="Download the PDF"
            style={iconBtn}><I.upload size={16} style={{ transform: 'rotate(180deg)' }} /></a>
        )}
        {(ready || guideOn) && (
          <button className="pr-icon pr-wide" aria-label="Contents" title="Contents (T)" aria-pressed={panel && tab === 'contents'} onClick={toggleContents} style={iconBtn}><I.contents size={18} /></button>
        )}
        <button className="pr-icon" aria-label="Side panel" title="Contents, highlights, Ask AI and notes" aria-pressed={panel} onClick={() => setPanel((p) => !p)}
          style={{ ...iconBtn, position: 'relative' }}>
          <PanelIcon />
          {anns.length > 0 && <span aria-label={`${anns.length} highlights`} style={badge}>{anns.length}</span>}
        </button>
      </header>

      <div style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative' }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', position: 'relative' }}>
        {/* While the guide is read the paper stays laid out underneath, so it opens and scrolls in the background. */}
        <div ref={scroller} className="grove-scroll pr-scroll paper-scroller" onPointerUp={onPointerUp} inert={guideOn}
          style={{ flex: 1, visibility: guideOn ? 'hidden' : 'visible', overflow: 'auto', position: 'relative', touchAction: paged ? 'none' : 'pan-x pan-y', overflowX: paged ? 'hidden' : 'auto', background: textView ? 'var(--page)' : 'var(--surface-2)' }}>
          <div aria-hidden style={{ height: 'var(--pr-bar-h)' }} />
          {load.kind === 'loading' && (
            <ReaderSkeleton view={view} width={pageWidth}
              label="Opening…"
              detail={load.stage === 'pages' ? '' : load.total ? `${mb(load.loaded ?? 0)} of ${mb(load.total)}` : load.loaded ? `${mb(load.loaded)} downloaded` : ''}
              progress={load.total ? (load.loaded ?? 0) / load.total : undefined} />
          )}
          {(load.kind === 'missing' || load.kind === 'error') && (
            <Fallback paper={paper} error={load.kind === 'error' ? load.message : null} onRetry={reopen} onGuide={guideWritten ? () => showGuidePage(true) : undefined}
              onFile={async (f) => { await saveFile(paper.id, f); reopen(); }} />
          )}
          {ready && view === 'text' && (
            <TextView doc={load.doc} pages={load.sizes.length} marks={marks} anns={anns} showGuide={showGuide} night={isDarkTheme(textTheme, settings.theme)} margin={phone ? PHONE_MARGIN[textPrefs.width] : 24} paged={paged} prefs={textPrefs} bib={citations.bib}
              flash={flash}
              onGuide={(m, x, y) => { setPending(null); setEditing(null); setGuideOpen({ key: m.key, x, y, top: y - 24 }); }}
              onAnn={(a, x, y) => { setPending(null); setGuideOpen(null); setEditing({ id: a.id, x, y, top: y - 24 }); }}
              onViewPage={(n) => { setView('page'); requestAnimationFrame(() => requestAnimationFrame(() => scrollToPage(n))); }}
              onShift={() => { quietUntil.current = Date.now() + 120; }} />
          )}
          {ready && view === 'page' && (
            <div ref={pagesBox} style={{ padding: phone ? '14px 32px 96px' : '18px 44px 80px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, minWidth: pageWidth + 88 }}>
              {load.sizes.map((size, i) => (
                <PdfPage key={i} doc={load.doc} n={i + 1} width={pageWidth} size={size} dark={darkPages} bib={citations.bib}
                  headings={headingsByPage.get(i + 1)} headingOn={headingOpen?.entry ?? -1}
                  anns={byPage.get(i + 1) ?? []} flash={flash} active={editing?.id ?? guideOpen?.key ?? null}
                  marks={marksByPage.get(i + 1) ?? []} quoteAnns={quoteAnns.get(i + 1) ?? []} anchors={anchors} showGuide={showGuide} onAnchors={onAnchors}
                  onMarker={(a, r) => { setPending(null); setGuideOpen(null); setEditing({ id: a.id, x: r.left + r.width / 2, y: r.bottom + 6, top: r.top }); }}
                  onGuideMarker={(m, r) => { setPending(null); setEditing(null); setGuideOpen({ key: m.key, x: r.right + 170, y: r.bottom + 6, top: r.top }); }} />
              ))}
            </div>
          )}
        </div>

        {turning.covers('var(--page)')}
        {guideSeen && hasGuide && (
          <div ref={guideBox} className="grove-scroll pr-scroll" data-guide-page inert={!guideOn}
            onPointerUp={(e) => {
              const x = e.clientX, touch = e.pointerType === 'touch' && phone;
              if ((e.target as HTMLElement).closest('button, a, input, label, select') || guideTurning.swiped()) return;
              window.setTimeout(() => {
                if (window.getSelection()?.isCollapsed === false) return;
                if (guidePaged && !chrome && guideTurning.tap(x)) return;
                if (touch) setChrome((c) => !c); else setChrome(true);
              }, 0);
            }}
            style={{ position: 'absolute', inset: 0, zIndex: 4, visibility: guideOn ? 'visible' : 'hidden', overflowX: 'hidden', overflowY: 'auto', touchAction: guidePaged ? 'none' : 'pan-y pinch-zoom', background: 'var(--page)' }}>
            <div aria-hidden style={{ height: 'var(--pr-bar-h)' }} />
            <GuideView key={paper.id} paper={paper} guide={guideData} marks={marks} prefs={textPrefs} margin={phone ? PHONE_MARGIN[textPrefs.width] : 24} paged={guidePaged}
              onJump={jumpToMark} onPage={(n) => { showGuidePage(false); scrollToPage(n); }} onAsk={askAI}
              onLookup={(term, x, y) => setLookup({ term, x, y, paperId: paper.id, hint: 'computing', lang: 'en' })}
              focus={guideFocus} own={ownGuide?.meta ?? null} generator={generator} onDeleteOwn={() => deleteOwnGuide(paper.id)} />
          </div>
        )}
        {guideOn && guideTurning.covers('var(--page)')}
        </div>

        {panel && narrow && (
          <div aria-hidden onClick={() => setPanel(false)}
            style={{ position: 'fixed', left: 0, right: 0, bottom: 0, top: phone ? 0 : 'var(--pr-bar-offset)', zIndex: 59, background: phone ? 'rgba(0,0,0,0.32)' : 'rgba(0,0,0,0.14)', animation: 'groveFadeIn .2s both' }} />
        )}
        {panel && (
          <SidePanel paper={paper} anns={anns} state={state} own={ready ? load.own : null} phone={phone}
            tab={tab} onTab={setTab} mine={mine} connections={!hasGuide && hasConnections(paper)}
            contents={guideOn
              ? <GuideContents guide={guideData} paper={paper} current={guideAt} onGo={(at) => { goInGuide(at); if (window.innerWidth < 900) setPanel(false); }} />
              : <ContentsList outline={ready ? outline : undefined} current={currentEntry} guide={guideData} phone={phone} onJump={jumpToEntry} onNotes={showGuideSection} />}
            askSeed={askSeed} page={page} paperText={paperText} paperPdf={paperPdf} guideSummary={guideSummary} onSaveNote={appendNote}
            ready={ready}
            onJump={jumpTo} onClose={() => setPanel(false)}
            // The editor opens beside the panel, next to the passage the list just scrolled to.
            onEdit={(a, r) => { const side = document.querySelector('.pr-side')?.getBoundingClientRect().left ?? r.left; setEditing({ id: a.id, x: side - 196, y: r.top - 8, top: r.top }); }}
            onRemoveOwn={async () => { await removeFile(paper.id); reopen(); }}
            onOwnFile={async (f) => { await saveFile(paper.id, f); reopen(); }} />
        )}
      </div>

      {/* Toolbar hidden: a quiet page counter, like a reading app's footer. */}
      {(guideOn ? guideReady : ready) && !barShown && !panel && (
        <div aria-hidden className="grove-chrome" style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', bottom: 'calc(10px + env(safe-area-inset-bottom, 0px))', zIndex: 40, pointerEvents: 'none',
          padding: '4px 10px', borderRadius: 20, background: 'color-mix(in srgb, var(--surface) 88%, transparent)', border: '1px solid var(--line)', whiteSpace: 'nowrap', fontFamily: guideOn ? 'var(--ui)' : 'var(--mono)', fontSize: 11, color: 'var(--ink-2)', animation: 'groveFadeIn .2s both' }}>
          {guideOn ? `${partTitle ? `${partTitle.length > 34 ? `${partTitle.slice(0, 33).trimEnd()}…` : partTitle} · ` : ''}${guidePct}%` : `${page} / ${pages}`}
        </div>
      )}

      {sheet && (ready || guideOn) && (
        <ReadingSheet prefs={textPrefs} onPrefs={setTextPrefs} onClose={() => setSheet(false)}
          actions={{
            view: mode, views: modes, onView: switchMode,
            zoom, onZoom: setZoom, darkPages, onDarkPages: setDarkPages,
            hasGuide: marks.length > 0 && !guideOn, showGuide, onShowGuide: toggleGuide,
            onPanel: (t) => { setTab(t); setPanel(true); setSheet(false); },
            onContents: () => { setTab('contents'); setPanel(true); setSheet(false); },
            highlights: anns.length,
            downloadHref,
            collect,
          }} />
      )}
      {lookup && <LookupCard req={lookup} onClose={() => setLookup(null)} onAskAI={(q) => askAI(q, 'low')} />}
      {citations.node}
      {pending && <NewHighlight at={pending} short={pending.parts.map((p) => p.text).join(' ').split(/\s+/).length <= 6} phone={phone} onPick={create} onCancel={() => { window.getSelection()?.removeAllRanges(); setPending(null); }}
        onLookup={() => {
          const text = pending.parts.map((p) => p.text).join(' ');
          window.getSelection()?.removeAllRanges();
          setLookup({ term: text, x: pending.x, y: pending.y, paperId: paper.guide || ownGuide ? paper.id : undefined, hint: paper.kind === 'book' && !paper.collections.length ? '' : 'computing', lang: 'en' });
          setPending(null);
        }}
        onAsk={() => {
          const text = pending.parts.map((p) => p.text).join(' ');
          const pageNo = pending.parts[0]?.page;
          window.getSelection()?.removeAllRanges();
          setPending(null);
          askAI(`Explain this passage from page ${pageNo} in plain words: what it says, why it matters in the paper, and anything a reader might miss.\n\n"${text}"`, 'low');
        }} />}
      {guideOpen && (() => {
        const m = marks.find((x) => x.key === guideOpen.key);
        return m ? <GuidePopover mark={m} at={guideOpen} phone={phone} onClose={() => setGuideOpen(null)}
          onKeep={async () => {
            const at = anchors.get(m.key);
            await addAnnotation({ paperId: paper.id, page: at?.page ?? m.page, rects: at?.rects ?? [], text: m.quote, tag: m.kind === 'limitation' ? 'doubt' : 'key', note: m.note });
            setGuideOpen(null);
          }}
          onAsk={() => { setGuideOpen(null); askAI(`On page ${m.page}, the reading guide notes this passage: "${m.quote}"\n\nGuide note: ${m.note}\n\nExplain this in more depth, with the reasoning from the paper.`); }} /> : null;
      })()}
      {headingOpen && <HeadingCard open={headingOpen} guide={guideData} entries={outline?.entries} phone={phone} onClose={() => setHeadingOpen(null)} onNotes={showGuideSection} onAsk={() => askSection(headingOpen)} />}
      {editing && editingAnn && <EditHighlight ann={editingAnn} at={editing} focus={editing.focus} phone={phone} onClose={() => setEditing(null)}
        onTag={(t) => updateAnnotation(editingAnn.id, { tag: t })} onNote={(note) => updateAnnotation(editingAnn.id, { note })} onDelete={() => deleteAnnotation(editingAnn.id)} />}
    </div>
  );
}

/** Split a text selection into per-page parts with line rectangles (page fractions) and the text on that page. */
function selectionParts(range: Range, root: HTMLElement) {
  const parts: Pending['parts'] = [];
  const clientRects = [...range.getClientRects()];
  for (const node of root.querySelectorAll<HTMLElement>('[data-page]')) {
    const layer = node.querySelector<HTMLElement>('.textLayer');
    if (!layer || !range.intersectsNode(layer)) continue;
    const box = node.getBoundingClientRect();
    const rects = toPageRects(clientRects, box);
    if (!rects.length) continue;
    const text = rangeText(range, layer);
    if (text) parts.push({ page: +node.dataset.page!, rects, text });
  }
  return parts;
}

/**
 * The selected text inside one page's text layer. pdf.js puts each run of text in its own span with no spaces
 * between them, so Range.toString() glues words together; join the runs with a space instead, and undo
 * end-of-line hyphenation.
 */
function rangeText(range: Range, layer: HTMLElement) {
  const walker = document.createTreeWalker(layer, NodeFilter.SHOW_TEXT);
  let out = '';
  // The run (pdf.js item) a text node belongs to: citations are marked inside a run, and the pieces of one run join
  // without a space.
  const runOf = (n: Node) => { let el = n.parentElement; while (el?.parentElement && el.parentElement !== layer && !el.parentElement.classList.contains('markedContent')) el = el.parentElement; return el; };
  let lastRun: Element | null = null;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!range.intersectsNode(node)) continue;
    const value = node.nodeValue ?? '';
    const from = node === range.startContainer ? range.startOffset : 0;
    const to = node === range.endContainer ? range.endOffset : value.length;
    const piece = value.slice(from, to);
    if (!piece) continue;
    const run = runOf(node);
    if (/\w-$/.test(out) && /^[a-z]/.test(piece)) out = out.slice(0, -1) + piece;
    else out += (out && run !== lastRun && !/\s$/.test(out) && !/^\s/.test(piece) ? ' ' : '') + piece;
    lastRun = run;
  }
  return out.replace(/\s+/g, ' ').trim();
}

function PdfPage({ doc, n, width, size, dark, bib, anns, flash, active, onMarker, marks, quoteAnns, anchors, showGuide, onAnchors, onGuideMarker, headings = [], headingOn = -1 }: {
  doc: PDFDocumentProxy; n: number; width: number; size: { w: number; h: number }; dark: boolean; bib: Bibliography | null;
  /** Section headings found on this page (their outline index and box): marked as clickable, the open one tinted. */
  headings?: { i: number; box: [number, number, number, number] }[]; headingOn?: number;
  anns: Annotation[]; flash: string | null; active: string | null; onMarker: (a: Annotation, r: DOMRect) => void;
  marks: GuideMark[]; quoteAnns: { key: string; quote: string }[]; anchors: Anchors; showGuide: boolean; onAnchors: (page: number, found: Map<string, Rect[]>) => void;
  onGuideMarker: (m: GuideMark, r: DOMRect) => void;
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
  const markSig = marks.map((m) => `${m.key}:${m.quote}`).join('|');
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
      container.style.setProperty('--total-scale-factor', String(viewport.scale));
      layer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container, viewport });
      try {
        await Promise.all([task.promise.then(() => { if (!cancelled) setDrawn(viewport.scale * dpr); }), layer.render()]);
        // Lets a drag that leaves the text keep selecting (same trick as pdf.js's own viewer).
        const end = document.createElement('div');
        end.className = 'endOfContent';
        container.append(end);
        // Pin the reading guide's notes for this page to their passages in the text layer.
        if (marksRef.current.length && box.current) anchorsRef.current(n, anchorMarks(container, box.current, marksRef.current));
      } catch { /* cancelled */ }
    }, 60);
    return () => { cancelled = true; window.clearTimeout(t); task?.cancel(); layer?.cancel(); };
  }, [near, doc, n, width, size.w]);

  // On a dark page, photos keep their own colours (the page is shown inverted, which suits only text and diagrams).
  useEffect(() => {
    if (!dark || !drawn || !near) return;
    let live = true;
    doc.getPage(n).then((page) => {
      if (live && canvas.current && photos.current) return layPhotos(photos.current, page, pdfjs.OPS, canvas.current, drawn);
    }).catch(() => undefined);
    return () => { live = false; };
  }, [dark, drawn, near, doc, n]);

  return (
    <div ref={box} data-page={n} style={{ position: 'relative', width, height, flex: 'none', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.12), 0 8px 24px -12px rgba(0,0,0,0.25)', borderRadius: 2 }}>
      {near && <canvas ref={canvas} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', filter: dark ? DARK_PAGE : undefined }} />}
      {near && dark && drawn > 0 && <canvas ref={photos} aria-hidden width={1} height={1} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', filter: DARK_PHOTO, pointerEvents: 'none' }} />}
      {headings.map((h) => (
        <div key={`h${h.i}`} aria-hidden className={`pr-head-mark${h.i === headingOn ? ' on' : ''}`}
          style={{ left: `calc(${h.box[0] * 100}% - 3px)`, top: `calc(${h.box[1] * 100}% - 2px)`, width: `calc(${h.box[2] * 100}% + 6px)`, height: `calc(${h.box[3] * 100}% + 4px)` }}><i /></div>
      ))}
      <div aria-hidden style={{ position: 'absolute', inset: 0, pointerEvents: 'none', mixBlendMode: dark ? 'screen' : 'multiply' }}>
        {showGuide && marks.flatMap((m) => (anchors.get(m.key)?.rects ?? []).map((r, i) => (
          <div key={`g${m.key}-${i}`} data-guide={m.key} style={{
            position: 'absolute', left: `${r[0] * 100}%`, top: `${r[1] * 100}%`, width: `${r[2] * 100}%`, height: `${r[3] * 100}%`,
            background: GUIDE_KINDS[m.kind].wash, borderBottom: `2px solid ${GUIDE_KINDS[m.kind].color}`,
            outline: flash === `g:${m.key}` || active === m.key ? '2px solid rgba(0,0,0,0.35)' : 'none', transition: 'outline .2s',
          }} />
        )))}
        {anns.flatMap((a) => a.rects.map((r, i) => (
          <div key={`${a.id}-${i}`} style={{
            position: 'absolute', left: `${r[0] * 100}%`, top: `${r[1] * 100}%`, width: `${r[2] * 100}%`, height: `${r[3] * 100}%`,
            background: TAG_WASH[a.tag], borderRadius: 2,
            outline: flash === a.id || active === a.id ? '2px solid rgba(0,0,0,0.35)' : 'none',
            transition: 'outline .2s',
          }} />
        )))}
      </div>
      {near && (
        <div ref={text} className="textLayer" onPointerDown={(e) => e.currentTarget.classList.add('selecting')}
          onPointerUp={(e) => e.currentTarget.classList.remove('selecting')} />
      )}
      {near && bib && <PageCitations doc={doc} n={n} bib={bib} box={box} />}
      {anns.filter((a) => a.note.trim() && a.rects.length).map((a) => (
        <button key={a.id} data-popover title={a.note} aria-label="Open note"
          onClick={(e) => onMarker(a, e.currentTarget.getBoundingClientRect())}
          style={{ position: 'absolute', left: 'calc(100% + 5px)', top: `calc(${a.rects[0][1] * 100}% - 3px)`, width: 26, height: 26, borderRadius: 7, border: 'none', display: 'grid', placeItems: 'center', background: 'var(--surface)', color: PAPER_TAGS[a.tag].color, boxShadow: '0 1px 4px rgba(0,0,0,0.18)', padding: 0 }}>
          <I.note size={14} />
        </button>
      ))}
      {showGuide && marks.map((m) => {
        const r = anchors.get(m.key)?.rects[0];
        if (!r) return null;
        return (
          <button key={`gm${m.key}`} data-popover title={`${GUIDE_KINDS[m.kind].label}: ${m.note}`} aria-label={`Guide note: ${GUIDE_KINDS[m.kind].label}`}
            onClick={(e) => onGuideMarker(m, e.currentTarget.getBoundingClientRect())}
            style={{ position: 'absolute', right: 'calc(100% + 3px)', top: `calc(${r[1] * 100}% - 4px)`, width: 28, height: 28, border: 'none', padding: 0, display: 'grid', placeItems: 'center', background: 'transparent' }}>
            <span style={{ width: 18, height: 18, borderRadius: 9, display: 'grid', placeItems: 'center', background: 'var(--surface)', boxShadow: '0 1px 3px rgba(0,0,0,0.18)' }}>
              <span style={{ width: 8, height: 8, borderRadius: 4, background: GUIDE_KINDS[m.kind].color }} />
            </span>
          </button>
        );
      })}
      <div aria-hidden className="grove-chrome" style={{ position: 'absolute', right: 'calc(100% + 10px)', top: 4, fontSize: 10.5, color: 'var(--ink-3)', fontFamily: 'var(--mono)' }}>{n}</div>
    </div>
  );
}

function PageJump({ page, pages, onJump }: { page: number; pages: number; onJump: (n: number) => void }) {
  const [v, setV] = useState('');
  return (
    <form onSubmit={(e) => { e.preventDefault(); const n = Math.max(1, Math.min(pages, +v || page)); onJump(n); setV(''); (document.activeElement as HTMLElement | null)?.blur(); }}
      className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, color: 'var(--ink-3)', flex: 'none', fontVariantNumeric: 'tabular-nums' }}>
      <input aria-label={`Page ${page} of ${pages}: go to page`} value={v} placeholder={String(page)} inputMode="numeric" enterKeyHint="go"
        onChange={(e) => setV(e.target.value.replace(/\D/g, ''))} onBlur={() => setV('')}
        style={{ ...fieldStyle, width: 42, height: 30, padding: '0 4px', fontSize: 12.5, textAlign: 'center', borderRadius: 8, background: 'var(--surface-2)', borderColor: 'transparent' }} />
      <span aria-hidden>/ {pages}</span>
    </form>
  );
}

/** A thin divider between toolbar groups (wide screens only). */
const Sep = ({ mid }: { mid?: boolean }) => <span aria-hidden className={mid ? 'pr-wide pr-mid' : 'pr-wide'} style={{ width: 1, height: 20, background: 'var(--line-2)', margin: '0 4px', flex: 'none' }} />;

/** Guide, text or page: a segmented control that shows which is on. Phones get guide or paper, without icons. */
function ViewSwitch({ view, modes, onChange, phone }: { view: Mode; modes: Mode[]; onChange: (v: Mode) => void; phone?: boolean }) {
  const opt = (v: Mode, label: string, icon: ReactNode, tip: string) => (
    <button key={v} role="radio" aria-checked={view === v} title={tip} onClick={() => onChange(v)}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 5, height: phone ? 32 : 26, padding: '0 9px', border: 'none', borderRadius: 7, fontSize: 12.5, fontWeight: 600,
        background: view === v ? 'var(--surface)' : 'transparent', color: view === v ? 'var(--ink)' : 'var(--ink-3)', boxShadow: view === v ? '0 1px 2px rgba(0,0,0,0.14)' : 'none' }}>
      {!phone && icon}{label}
    </button>
  );
  return (
    <div role="radiogroup" aria-label="View" className={phone ? undefined : 'pr-wide'} style={{ display: 'inline-flex', padding: 2, borderRadius: 9, background: 'var(--surface-2)', flex: 'none' }}>
      {modes.includes('guide') && opt('guide', 'Guide', <I.layers size={14} />, 'Reading guide: summary, chapters and verdict (G)')}
      {modes.includes('text') && opt('text', phone ? 'Paper' : 'Text', <I.type size={14} />, 'Text view: reflowed for any screen')}
      {modes.includes('page') && opt('page', phone ? 'Paper' : 'Page', <I.doc size={14} />, 'The printed pages')}
    </div>
  );
}

const PanelIcon = () => (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M14.5 4.5v15M17 8.5h1M17 11.5h1" />
  </svg>
);

function GuidePopover({ mark, at, phone, onClose, onKeep, onAsk }: { mark: GuideMark; at: At; phone: boolean; onClose: () => void; onKeep: () => void; onAsk: () => void }) {
  const kind = GUIDE_KINDS[mark.kind];
  return (
    <Floating at={at} width={360} label="Reading guide note" phone={phone} onClose={onClose}>
      <div className="grove-chrome" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '2px 2px 6px 4px' }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 650, color: kind.color, whiteSpace: 'nowrap' }}>
            <span style={{ width: 9, height: 9, borderRadius: 5, background: kind.color, flex: 'none' }} />{kind.label} · p. {mark.page}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{mark.section}</div>
        </div>
        <button className="pr-icon" aria-label="Close" onClick={onClose} style={{ ...iconBtn, width: 28, height: 28 }}><I.close size={14} /></button>
      </div>
      <div style={{ fontSize: phone ? 15 : 13.5, lineHeight: 1.55, padding: '0 4px', maxHeight: phone ? undefined : 240, overflow: 'auto' }}>{mark.note}</div>
      {mark.refs?.length ? <div style={{ padding: '0 4px' }}><Refs ids={mark.refs} /></div> : null}
      <div className="grove-chrome" style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
        <button style={{ ...tagBtn, background: 'var(--surface-2)', minHeight: phone ? 44 : 32, flex: phone ? 1 : undefined, justifyContent: 'center' }} onClick={onKeep}><I.highlight size={14} />Keep as my highlight</button>
        <button style={{ ...tagBtn, background: 'var(--surface-2)', color: 'var(--accent)', minHeight: phone ? 44 : 32, flex: phone ? 1 : undefined, justifyContent: 'center' }} onClick={onAsk}><I.ask size={14} />Ask AI to go deeper</button>
      </div>
    </Floating>
  );
}

function SidePanel({ paper, anns, state, own, phone, onJump, onEdit, onClose, onRemoveOwn, onOwnFile, tab, onTab, askSeed, page, paperText, paperPdf, guideSummary, onSaveNote, ready, contents, connections, mine }: {
  paper: Paper; anns: Annotation[]; state?: PaperState; own: string | null; phone: boolean;
  onJump: (a: Annotation) => void; onEdit: (a: Annotation, r: DOMRect) => void; onClose: () => void;
  onRemoveOwn: () => void; onOwnFile: (f: File) => void;
  tab: PanelTab; onTab: (t: PanelTab) => void;
  askSeed: AskSeed | null; page: number; paperText: () => Promise<string>; paperPdf: () => Promise<string | null>; guideSummary: string;
  onSaveNote: (text: string) => Promise<void>; ready: boolean;
  contents: ReactNode; mine: boolean;
  /** Books have no guide to list their links to other papers: show them with the notes. */
  connections: boolean;
}) {
  const tabs: [PanelTab, string, number?][] = [['contents', 'Contents'], ['marks', 'Highlights', anns.length], ['ask', 'Ask AI'], ['paper', 'Notes']];
  return (
    <aside className="grove-scroll pr-side" role={phone ? 'dialog' : 'complementary'} aria-label="Side panel">
      <div className="grove-chrome" style={{ position: 'sticky', top: 0, background: 'var(--surface)', zIndex: 2, borderBottom: '1px solid var(--line)', padding: phone ? '6px 12px 10px' : '10px 10px 10px 12px' }}>
        <div className="pr-grab"><Grabber /></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div role="tablist" aria-label="Side panel" style={{ display: 'flex', flex: 1, minWidth: 0, padding: 2, borderRadius: 10, background: 'var(--surface-2)' }}>
            {tabs.map(([t, label, n]) => (
              <button key={t} role="tab" aria-selected={tab === t} onClick={() => onTab(t)}
                style={{ flex: 1, minWidth: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5, height: phone ? 36 : 30, padding: '0 6px', border: 'none', borderRadius: 8,
                  fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', background: tab === t ? 'var(--surface)' : 'transparent', color: tab === t ? 'var(--ink)' : 'var(--ink-3)',
                  boxShadow: tab === t ? '0 1px 2px rgba(0,0,0,0.14)' : 'none' }}>
                {label}{n ? <span style={{ fontSize: 11, fontWeight: 600, color: tab === t ? 'var(--accent)' : 'var(--ink-3)', fontVariantNumeric: 'tabular-nums' }}>{n}</span> : null}
              </button>
            ))}
          </div>
          <button className="pr-icon" aria-label="Close panel" title="Close" style={iconBtn} onClick={onClose}><I.close size={16} /></button>
        </div>
      </div>
      {tab === 'contents' && contents}
      {tab === 'marks' && <MarksTab anns={anns} onJump={onJump} onEdit={onEdit} />}
      {tab === 'ask' && (ready
        ? <AskPanel paper={paper} page={page} seed={askSeed} paperText={paperText} paperPdf={paperPdf} guideSummary={guideSummary} onSaveNote={onSaveNote} />
        : <p style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.55, margin: 16 }}>Ask AI is available once the paper has opened.</p>)}
      {tab === 'paper' && <NotesTab paper={paper} anns={anns} state={state} own={own} onRemoveOwn={onRemoveOwn} onOwnFile={onOwnFile} mine={mine} />}
      {tab === 'paper' && connections && <div style={{ padding: '0 16px 24px' }}><Connections paper={paper} guide={null} /></div>}
    </aside>
  );
}

function MarksTab({ anns, onJump, onEdit }: { anns: Annotation[]; onJump: (a: Annotation) => void; onEdit: (a: Annotation, r: DOMRect) => void }) {
  const [filter, setFilter] = useState<PaperTag | ''>('');
  const shown = (filter ? anns.filter((a) => a.tag === filter) : anns).slice().sort((a, b) => a.page - b.page);
  const used = TAGS.filter((t) => anns.some((a) => a.tag === t));
  const pill = (on: boolean): CSSProperties => ({ ...tagBtn, height: 30, padding: '0 10px', borderRadius: 15, border: `1px solid ${on ? 'var(--ink-3)' : 'var(--line)'}`, background: on ? 'var(--surface-2)' : 'transparent', fontWeight: on ? 600 : 500 });
  if (!anns.length) {
    return (
      <div style={{ padding: '28px 22px', textAlign: 'center', color: 'var(--ink-2)' }}>
        <div style={{ display: 'flex', justifyContent: 'center', color: 'var(--ink-3)', marginBottom: 10 }}><I.highlight size={26} /></div>
        <div style={{ fontFamily: 'var(--read)', fontSize: 18, color: 'var(--ink)' }}>No highlights yet</div>
        <p style={{ fontSize: 13.5, lineHeight: 1.55, margin: '8px 0 0' }}>
          Select text to mark it as a key point, a question, an idea or a doubt, and add a note. You can also keep any of the guide's notes.
        </p>
      </div>
    );
  }
  return (
    <div style={{ padding: '10px 10px 24px' }}>
      {used.length > 1 && (
        <div className="grove-chrome" style={{ display: 'flex', gap: 5, flexWrap: 'wrap', margin: '0 2px 8px' }}>
          <button aria-pressed={!filter} style={pill(!filter)} onClick={() => setFilter('')}>All {anns.length}</button>
          {used.map((t) => (
            <button key={t} aria-pressed={filter === t} style={pill(filter === t)} onClick={() => setFilter(filter === t ? '' : t)}>
              <span style={{ width: 9, height: 9, borderRadius: 5, background: PAPER_TAGS[t].color }} />{PAPER_TAGS[t].label} <span style={{ color: 'var(--ink-3)' }}>{anns.filter((a) => a.tag === t).length}</span>
            </button>
          ))}
        </div>
      )}
      {shown.map((a) => (
        <div key={a.id} className="pr-row" style={{ padding: '10px 10px', borderRadius: 10, cursor: 'pointer', marginBottom: 2 }} onClick={() => onJump(a)}>
          <div className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--ink-3)', marginBottom: 4 }}>
            <span style={{ width: 9, height: 9, borderRadius: 5, background: PAPER_TAGS[a.tag].color }} />
            {PAPER_TAGS[a.tag].label} · p. {a.page}
            <button aria-label="Edit highlight" style={{ ...linkBtn, marginLeft: 'auto', fontSize: 12, padding: '4px 6px', margin: '-4px -6px -4px auto' }}
              onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); onJump(a); onEdit(a, r); }}>Edit</button>
          </div>
          <div role="button" tabIndex={0} aria-label={`Show on page ${a.page}: ${a.text.slice(0, 80)}`} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onJump(a); } }}
            style={{ fontFamily: 'var(--read)', fontSize: 14.5, lineHeight: 1.42, color: 'var(--ink)', display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden', borderRadius: 4 }}>{a.text}</div>
          {a.note.trim() && <div style={{ fontSize: 13, color: 'var(--ink-2)', marginTop: 5, lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>{a.note}</div>}
        </div>
      ))}
    </div>
  );
}

function NotesTab({ paper, anns, state, own, onRemoveOwn, onOwnFile, mine }: {
  paper: Paper; anns: Annotation[]; state?: PaperState; own: string | null; onRemoveOwn: () => void; onOwnFile: (f: File) => void; mine: boolean;
}) {
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { getNote(paper.id).then(setNote); }, [paper.id]);
  useEffect(() => {
    if (note === null) return;
    const t = window.setTimeout(() => saveNote(paper.id, note), 600);
    return () => window.clearTimeout(t);
  }, [note, paper.id]);
  const md = useMemo(() => notesMarkdown(paper, note ?? '', anns), [paper, note, anns]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(md); setCopied(true); window.setTimeout(() => setCopied(false), 1600); } catch { /* clipboard blocked */ }
  };
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([md], { type: 'text/markdown' }));
    a.download = `${paper.id}-notes.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const links: [string, string][] = [
    ...(paper.critique ? [['Read the critique in the interview library', paper.critique] as [string, string]] : []),
    ...(paper.landing ? [['Paper page', paper.landing] as [string, string]] : []),
    ...(paper.pdfSource ? [['Original PDF', paper.pdfSource] as [string, string]] : []),
  ];

  return (
    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <div className="eyebrow" style={{ fontSize: 10, marginBottom: 6 }}>{topicLabel(paper.topicId)}</div>
        <div style={{ fontFamily: 'var(--read)', fontSize: 18, lineHeight: 1.3 }}>{paper.title}</div>
        <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 4 }}>{citeLine(paper)}</div>
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--ink-2)' }}>
        Status
        <select value={state?.status ?? ''} onChange={(e) => setStatus(paper.id, (e.target.value || null) as PaperStatus | null)}
          style={{ ...fieldStyle, width: 'auto', padding: '6px 8px', fontSize: 13 }}>
          <option value="">No shelf</option>
          {(Object.keys(STATUS_LABEL) as PaperStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        {state?.minutes ? <span style={{ color: 'var(--ink-3)', fontSize: 12, marginLeft: 'auto' }}>{Math.round(state.minutes)} min read</span> : null}
      </label>
      {links.length > 0 && (
        <div className="grove-chrome" style={{ border: '1px solid var(--line)', borderRadius: 12, overflow: 'hidden' }}>
          {links.map(([label, href], i) => (
            <a key={href} href={href} target="_blank" rel="noreferrer" className="pr-row pr-btn"
              style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 42, padding: '0 12px', fontSize: 13.5, color: i === 0 && paper.critique ? 'var(--accent)' : 'var(--ink)', fontWeight: i === 0 && paper.critique ? 600 : 500, textDecoration: 'none', borderTop: i ? '1px solid var(--line)' : 'none' }}>
              <span style={{ flex: 1 }}>{label}</span><span aria-hidden style={{ color: 'var(--ink-3)' }}>↗</span>
            </a>
          ))}
        </div>
      )}
      {paper.abstract && (
        <details>
          <summary className="grove-chrome" style={{ fontSize: 13, fontWeight: 600, cursor: 'pointer', color: 'var(--ink-2)' }}>Abstract</summary>
          <p style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--ink-2)', margin: '8px 0 0' }}>{paper.abstract}</p>
        </details>
      )}
      <div>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>My notes</div>
        <textarea aria-label="My notes on this paper" value={note ?? ''} onChange={(e) => setNote(e.target.value)} rows={9}
          placeholder="The problem, the key idea, what you doubt, what you would ask the authors"
          style={{ ...fieldStyle, fontSize: 13.5, lineHeight: 1.5, resize: 'vertical' }} />
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button style={{ ...secondaryBtn, padding: '8px 12px', fontSize: 13 }} onClick={copy}><I.doc size={14} />{copied ? 'Copied' : 'Copy as Markdown'}</button>
        <button style={{ ...secondaryBtn, padding: '8px 12px', fontSize: 13 }} onClick={download}><I.upload size={14} style={{ transform: 'rotate(180deg)' }} />Download .md</button>
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--ink-3)', lineHeight: 1.5, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
        {mine ? (
          <>Your PDF ({own ?? 'PDF'}), saved on this device only.</>
        ) : own ? (
          <>Showing your own copy ({own}). <button style={{ ...linkBtn, fontSize: 12.5 }} onClick={onRemoveOwn}>Use the online PDF</button></>
        ) : (
          <>Have a better copy? <FilePick label="Open a PDF from this device" onFile={onOwnFile} small /></>
        )}
      </div>
    </div>
  );
}

function FilePick({ label, onFile, small }: { label: string; onFile: (f: File) => void; small?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={input} type="file" accept="application/pdf,.pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ''; }} />
      <button style={small ? { ...linkBtn, fontSize: 12.5 } : { ...secondaryBtn, fontSize: 13.5 }} onClick={() => input.current?.click()}>
        {!small && <I.upload size={15} />}{label}
      </button>
    </>
  );
}

/** A centred message card for the reader's empty and error states. */
function StateCard({ title, body, children, footer }: { title: string; body: string; children?: ReactNode; footer?: ReactNode }) {
  return (
    <div style={{ padding: '0 16px' }}>
      <div role="status" style={{ maxWidth: 500, margin: 'max(40px, 10vh) auto', padding: '28px 24px', borderRadius: 18, background: 'var(--surface)', border: '1px solid var(--line)', textAlign: 'center' }}>
        <div style={{ fontFamily: 'var(--read)', fontSize: 21, lineHeight: 1.25 }}>{title}</div>
        <p style={{ fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.55, margin: '10px 0 0' }}>{body}</p>
        {children && <div className="grove-chrome" style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 18 }}>{children}</div>}
        {footer}
      </div>
    </div>
  );
}

function Fallback({ paper, error, onFile, onRetry, onGuide }: { paper: Paper; error: string | null; onFile: (f: File) => void; onRetry: () => void; onGuide?: () => void }) {
  const original = paper.pdfSource ?? paper.landing;
  const offline = typeof navigator !== 'undefined' && !navigator.onLine;
  return (
    <StateCard
      title={error ? (offline ? "You're offline" : "This PDF wouldn't open") : 'No open copy of this paper'}
      body={error
        ? (offline
          ? 'The PDF is not saved on this device yet. Connect and try again, or open a copy you have.'
          : 'The publisher may have moved it or blocked the download. Try again, open it at the source, or open a copy from your device to read and annotate it here.')
        : 'Download it from the publisher (your library or employer may have access), then open the file here to read and annotate it.'}
      footer={paper.critique && (
        <a href={paper.critique} target="_blank" rel="noreferrer" className="pr-btn" style={{ display: 'inline-block', marginTop: 16, fontSize: 13, fontWeight: 600, color: 'var(--accent)', textDecoration: 'none' }}>Read the critique in the interview library ↗</a>
      )}>
      {onGuide && <button style={{ ...primaryBtn, fontSize: 13.5, padding: '11px 18px' }} onClick={onGuide}><I.layers size={15} />Read the guide</button>}
      {error && <button style={{ ...(onGuide ? secondaryBtn : primaryBtn), fontSize: 13.5, padding: '11px 18px' }} onClick={onRetry}><I.refresh size={15} />Try again</button>}
      {original && <a href={original} target="_blank" rel="noreferrer" className="pr-btn" style={{ ...secondaryBtn, textDecoration: 'none', fontSize: 13.5, padding: '11px 16px' }}>Open the original ↗</a>}
      <FilePick label="Open a PDF from this device" onFile={onFile} />
    </StateCard>
  );
}

/** Placeholder pages (or lines of text) while the PDF downloads, with what is happening and how far along it is. */
function ReaderSkeleton({ view, width, label, detail, progress }: { view: 'page' | 'text'; width: number; label: string; detail: string; progress?: number }) {
  const w = Math.max(240, Math.min(width, MAX_PAGE_WIDTH));
  return (
    <div aria-busy="true" style={{ padding: '18px 16px 80px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16 }}>
      <div role="status" className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 14px', borderRadius: 20, background: 'var(--surface)', border: '1px solid var(--line)', fontSize: 12.5, color: 'var(--ink-2)', maxWidth: '100%' }}>
        <span style={{ position: 'relative', width: 16, height: 16, flex: 'none' }}>
          <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden style={{ transform: 'rotate(-90deg)' }}>
            <circle cx={8} cy={8} r={6.5} fill="none" stroke="var(--line-2)" strokeWidth={2} />
            <circle cx={8} cy={8} r={6.5} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinecap="round"
              strokeDasharray={`${(progress ?? 0.25) * 40.8} 40.8`} style={progress == null ? { transformOrigin: '8px 8px', animation: 'prSpin 1s linear infinite' } : { transition: 'stroke-dasharray .3s' }} />
          </svg>
        </span>
        <b style={{ fontWeight: 600, color: 'var(--ink)' }}>{label}</b>
        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{detail}</span>
        <style>{'@keyframes prSpin { to { transform: rotate(360deg); } }'}</style>
      </div>
      {view === 'page'
        ? [0, 1].map((i) => (
          <div key={i} style={{ width: w, aspectRatio: '8.5 / 11', background: 'var(--page)', borderRadius: 2, boxShadow: '0 1px 3px rgba(0,0,0,0.08)', padding: '9% 10%', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <Skeleton h={18} w="70%" style={{ alignSelf: 'center' }} />
            <Skeleton h={10} w="45%" style={{ alignSelf: 'center', marginBottom: 18 }} />
            {Array.from({ length: 14 }, (_, k) => <Skeleton key={k} h={8} w={k % 5 === 4 ? '62%' : '100%'} />)}
          </div>
        ))
        : (
          <div style={{ width: '100%', maxWidth: 680, display: 'flex', flexDirection: 'column', gap: 14, paddingTop: 12 }}>
            <Skeleton h={26} w="80%" />
            <Skeleton h={12} w="50%" style={{ marginBottom: 14 }} />
            {Array.from({ length: 16 }, (_, k) => <Skeleton key={k} h={13} w={k % 6 === 5 ? '55%' : '100%'} style={{ marginBottom: k % 6 === 5 ? 14 : 0 }} />)}
          </div>
        )}
    </div>
  );
}

const mb = (bytes: number) => `${(bytes / 1048576).toFixed(bytes < 10485760 ? 1 : 0)} MB`;

const rootStyle: CSSProperties = { height: '100dvh', display: 'flex', flexDirection: 'column', background: 'var(--bg)', position: 'relative', overflow: 'hidden' };
const barStyle: CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 2, padding: 'env(safe-area-inset-top, 0px) 8px 0 4px', boxSizing: 'content-box', height: BAR_H,
  borderBottom: '1px solid var(--line)', background: 'var(--surface)', flex: 'none',
};
const iconBtn: CSSProperties = {
  width: 40, height: 40, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--ink-2)',
  display: 'grid', placeItems: 'center', padding: 0, flex: 'none',
};
const tagBtn: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 9px', borderRadius: 8, border: 'none',
  background: 'transparent', color: 'var(--ink)', fontSize: 12.5, fontWeight: 500,
};
const badge: CSSProperties = {
  position: 'absolute', top: 2, right: 0, minWidth: 16, height: 16, padding: '0 4px', borderRadius: 8, background: 'var(--accent)', color: 'var(--accent-ink)',
  fontSize: 10, fontWeight: 700, lineHeight: '16px', textAlign: 'center', fontVariantNumeric: 'tabular-nums',
};
