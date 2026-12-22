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
import type { PDFDocumentProxy } from 'pdfjs-dist';
import 'pdfjs-dist/web/pdf_viewer.css';
import { I } from '../components/icons';
import { Skeleton, Toast, fieldStyle, linkBtn, primaryBtn, secondaryBtn, useIsPhone } from '../components/ui';
import { useStore } from '../lib/store';
import { citeLine, downloadAddress, paperById, topicLabel, type Paper } from '../lib/papers/catalog';
import { isOpenId, openRowToPaper, type OpenRow } from '../lib/books/open';
import { GUIDE_KINDS, guideMarks, guideParts, loadGuide, loadReaderGuide, type Guide, type GuideMark } from '../lib/papers/guide';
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
import { TranslateCard, type TranslateAsk } from '../components/Translate';
import { setTranslatePrefs, useTranslatePrefs } from '../lib/translate';
import { EditHighlight, Floating, Grabber, NewHighlight, type At } from '../components/papers/Popovers';
import { usePaperCitations } from '../components/papers/CitationCard';
import { PdfPage, type Anchors } from '../components/papers/PdfPage';
import { MARGIN_CSS, SketchThumb, type Replay } from '../components/papers/PageMargin';
import { InkBar, loadInk, saveInk } from '../components/papers/InkBar';
import { newGap, useInk, type InkSettings } from '../components/papers/useInk';
import { useMargin, type Margin } from '../components/papers/useMargin';
import { TraceCard } from '../components/papers/TraceCard';
import { BesidePane, type Cited } from '../components/papers/BesidePane';
import { ListenBar } from '../components/papers/ListenBar';
import { canSpeak, useListen } from '../components/papers/useListen';
import { MARK_CSS, findTerm, findText, markRanges, pageText, textAround, textAtNode, wordAt } from '../lib/papers/domText';
import { isSymbol, isUnnamed, showable, traceTerm, type Trace } from '../lib/papers/trace';
import { sentenceAt } from '../lib/papers/sentences';
import { splitPages } from '../lib/papers/guideCheck';
import { bounds, type Sketch } from '../lib/papers/ink';
import { boxFraction, closeUp, cutsOf, gapBox, pagePoint, shownHeight } from '../lib/papers/space';
import { openPdf } from '../lib/papers/openPdf';
import { AddToList } from '../components/AddToList';
import { builtInFor } from '../lib/collections';
import { api, serverMode } from '../lib/data';
import { goBack } from '../lib/nav';
import {
  PAPER_TAGS, STATUS_LABEL, addAnnotation, addMinutes, annotationsFor, deleteAnnotation, deleteOwnGuide, getMine, getNote,
  getOwnGuide, getState, isMineId, notesMarkdown, onPapersChange, recordProgress, removeFile, saveFile, saveNote, setStatus, toPageRects,
  updateAnnotation, type Annotation, type Gap, type OwnGuide, type PaperState, type PaperStatus, type PaperTag, type Rect,
} from '../lib/papers/store';

/** The guide the contents fall back on: the reader's own, else the shipped one (when there is one). */
const ownGuideFirst = (p: Paper) => (p.guide ? loadReaderGuide(p.id) : getOwnGuide(p.id).then((g) => g?.guide ?? null, () => null));

const TAGS = Object.keys(PAPER_TAGS) as PaperTag[];
const MAX_PAGE_WIDTH = 920;
type Load = { kind: 'loading'; loaded?: number; total?: number; stage?: 'pages' } | { kind: 'ready'; doc: PDFDocumentProxy; sizes: { w: number; h: number }[]; own: string | null } | { kind: 'missing' } | { kind: 'error'; message: string };
type Pending = { parts: { page: number; rects: Rect[]; text: string }[] } & At;
type Editing = { id: string; focus?: boolean } & At;
type PanelTab = 'contents' | 'marks' | 'ask' | 'paper';
/** What fills the screen: the reading guide, the text view or the printed pages. */
type Mode = 'guide' | 'text' | 'page';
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
${MARGIN_CSS}${MARK_CSS}
.paper-reader .pr-dock { position: absolute; left: 0; right: 0; bottom: calc(14px + env(safe-area-inset-bottom, 0px)); z-index: 46; display: flex; flex-direction: column; align-items: center; gap: 8px; pointer-events: none; padding: 0 8px; }
.paper-reader .pr-float { pointer-events: auto; display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 4px; max-width: 100%; box-sizing: border-box; padding: 5px 6px; border-radius: 14px; background: var(--surface); border: 1px solid var(--line-2); box-shadow: 0 14px 36px -12px rgba(0,0,0,0.45); animation: groveFadeIn .16s both; }
.paper-reader .pr-float-sep { width: 1px; height: 22px; background: var(--line-2); margin: 0 3px; flex: none; }
.paper-reader .pr-trace { position: absolute; left: 14px; bottom: calc(14px + env(safe-area-inset-bottom, 0px)); width: 350px; z-index: 47; display: flex; flex-direction: column; background: var(--surface); border: 1px solid var(--line-2); border-radius: 14px; box-shadow: 0 18px 44px -16px rgba(0,0,0,0.5); animation: groveScaleIn .15s both; }
.paper-reader .pr-beside { flex: 0 0 46%; min-width: 0; min-height: 0; overflow: hidden; display: flex; flex-direction: column; border-left: 1px solid var(--line-2); background: var(--surface); padding-top: var(--pr-bar-offset); transition: padding-top .22s cubic-bezier(.2,.8,.2,1); animation: groveFadeIn .2s both; }
.paper-reader .pr-beside[data-below] { flex: 0 0 54%; padding-top: 0; border-left: none; border-top: 1px solid var(--line-2); box-shadow: 0 -14px 34px -20px rgba(0,0,0,0.5); }
@media (max-width: 640px) { .paper-reader .pr-trace { left: 8px; right: 8px; width: auto; bottom: calc(8px + env(safe-area-inset-bottom, 0px)); } }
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
  .paper-reader *:not(path), .paper-reader *::before { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; }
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
  const [translating, setTranslating] = useState<(TranslateAsk & { parts: NonNullable<typeof pending>['parts'] }) | null>(null);
  const { inText } = useTranslatePrefs();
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
  const margin = useMargin(paper?.id);
  const [inkOn, setInkOn] = useState(false);
  const [ink, setInkState] = useState<InkSettings>(loadInk);
  usePinchZoom({
    scroller,
    enabled: load.kind === 'ready' && !guideOn,
    target: () => (view === 'text' ? scroller.current?.querySelector<HTMLElement>('.paper-textview') ?? null : pagesBox.current),
    zoom: view === 'text' ? textPrefs.size : zoom,
    min: view === 'text' ? 0.75 : 0.5,
    max: view === 'text' ? 2 : 3,
    doubleTapZoom: view === 'page' && !inkOn ? 2 : undefined,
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
    el.scrollTo({ top: node.offsetTop - 16 - bar + boxFraction(node, y) * node.offsetHeight - (y ? el.clientHeight * 0.3 : 0), behavior: 'auto' });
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
  const citations = usePaperCitations({ doc: load.kind === 'ready' ? load.doc : null, paperId: paper?.id ?? '', root: scroller, phone, view, scrollToPage, onBeside: (p, el) => openBeside(p, el) });

  // ── drawing and opened space (the printed page only) ──
  const setInk = (next: InkSettings) => { setInkState(next); saveInk(next); };
  const [inkShown, setInkShown] = useState(true);
  const [replay, setReplay] = useState<Replay | null>(null);
  const [gapFocus, setGapFocus] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const say = (message: string) => { setToast(message); window.setTimeout(() => setToast((t) => (t === message ? '' : t)), 5200); };
  const drawing = inkOn && view === 'page' && !guideOn && load.kind === 'ready';
  useInk({ scroller, on: drawing, paperId: paper?.id, margin, settings: ink, dark: darkPages, onPen: () => { if (ink.finger) setInk({ ...ink, finger: false }); } });
  const startDrawing = () => {
    if (drawing) { setInkOn(false); return; }
    const at = page, turn = view !== 'page';
    showGuidePage(false);
    setPending(null); setEditing(null); setGuideOpen(null); setHeadingOpen(null); window.getSelection()?.removeAllRanges();
    if (turn) { setView('page'); requestAnimationFrame(() => requestAnimationFrame(() => scrollToPage(at))); }
    setInkOn(true); setInkShown(true);
  };
  const changeGap = (g: Gap, patch: Partial<Gap>, undo: 'new' | 'merge' | 'none') => {
    const now = margin.live.current.gaps.find((x) => x.id === g.id);
    if (now) margin.apply({ gaps: { [g.id]: { ...now, ...patch, updatedAt: new Date().toISOString() } } }, undo);
  };
  const removeGap = (g: Gap) => margin.apply({ gaps: { [g.id]: null }, ink: Object.fromEntries(margin.live.current.ink.filter((s) => s.gap === g.id).map((s) => [s.id, null])) });

  // ── finding a passage on screen: in either view, once its page has been drawn ──
  const findOn = (n: number, text: string): Range | null => {
    const el = pageText(scroller.current, n);
    return el?.childElementCount ? findText(el, text) : null;
  };
  /** The latest search wins: a new jump stops one that is still waiting for its page. */
  const showing = useRef(0);
  const showPassage = (n: number, text: string, flat = 0) => {
    const mine = ++showing.current;
    showGuidePage(false);
    let tries = 0;
    const go = () => {
      const el = scroller.current;
      if (mine !== showing.current || !el) return;
      const r = findOn(n, text)?.getBoundingClientRect();
      if (r?.height) { quietUntil.current = Date.now() + 600; el.scrollTop += r.top - el.getBoundingClientRect().top - el.clientHeight * 0.3; return; }
      if (!tries) scrollToPage(n, flat);
      if (++tries < 24) window.setTimeout(go, 140);
    };
    go();
  };

  // ── where a symbol or term is used ──
  const [trace, setTrace] = useState<{ term: string; result: Trace | null; at: number } | null>(null);
  const openTrace = (term: string) => {
    window.getSelection()?.removeAllRanges();
    setPending(null); setEditing(null); setHeadingOpen(null); setGuideOpen(null); setLookup(null); setTranslating(null);
    if (phone) setPanel(false);
    setTrace({ term, result: null, at: -1 });
    paperText().then((text) => {
      const result = traceTerm(splitPages(text), term, { until: citations.bib?.page });
      setTrace((t) => (t?.term === term && !t.result ? { term, result, at: -1 } : t));
    }, () => setTrace(null));
  };
  const goToUse = (i: number) => {
    const u = trace?.result?.uses[i];
    if (!u || !trace) return;
    setTrace({ ...trace, at: i });
    showPassage(u.page, u.text);
  };
  // Every use on the pages now on screen is tinted while the card is open.
  const traced = trace?.result?.term;
  useEffect(() => {
    if (!traced) return;
    const mark = () => {
      const near = [...(scroller.current?.querySelectorAll<HTMLElement>('[data-page]') ?? [])].filter((n) => Math.abs(+n.dataset.page! - page) <= 2);
      markRanges('grove-trace', near.flatMap((n) => findTerm(n.querySelector('.textLayer') ?? n, traced)));
    };
    const timers = [0, 500, 1500].map((ms) => window.setTimeout(mark, ms));
    return () => { timers.forEach((t) => window.clearTimeout(t)); };
  }, [traced, page, view, zoom, width, guideOn]);
  useEffect(() => () => markRanges('grove-trace', []), [traced]);

  // ── a cited paper beside this one ──
  const [beside, setBeside] = useState<{ paper: Paper; cited: Cited } | null>(null);
  const openBeside = (p: Paper, from: HTMLElement) => {
    const node = from.closest<HTMLElement>('[data-page]');
    if (!node) return;
    // A link over the page has no words of its own: read the ones under it.
    let el: Element = from;
    const layer = node.querySelector<HTMLElement>('.textLayer');
    if (layer && !layer.contains(from)) {
      const r = from.getBoundingClientRect();
      el = document.elementsFromPoint(r.left + r.width / 2, r.top + r.height / 2).find((x) => x !== layer && layer.contains(x)) ?? from;
    }
    const around = textAround(layer ?? node, el);
    const cited: Cited = { page: +node.dataset.page!, sentence: around ? sentenceAt(around.text, around.at) : '' };
    setPanel(false); setTrace(null);
    setBeside({ paper: p, cited });
    window.setTimeout(() => showPassage(cited.page, cited.sentence), 350);
  };

  // ── listening ──
  const listen = useListen({ doc: load.kind === 'ready' ? load.doc : null, title: paper?.title ?? '', onError: say });
  const [following, setFollowing] = useState(true);
  /** From the passage given, else from the first sentence at the top of the screen. */
  const startListening = async (at?: { page: number; text: string }) => {
    showGuidePage(false);
    setFollowing(true); setPending(null); window.getSelection()?.removeAllRanges();
    if (at) { void listen.from(at.page, at.text); return; }
    const el = scroller.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + BAR_H + 6, foot = el.getBoundingClientRect().bottom;
    // Speech must begin close to the click that asked for it, so only the pages in view are searched.
    for (const n of [page - 1, page, page + 1]) {
      const node = el.querySelector(`[data-page="${n}"]`)?.getBoundingClientRect();
      if (!node || node.bottom < top || node.top > foot) continue;
      for (const l of (await listen.linesOf(n)).lines) {
        const r = findOn(n, l.text)?.getBoundingClientRect();
        if (r && r.top >= top && r.top < foot) { void listen.from(n, l.text); return; }
      }
    }
    void listen.from(page);
  };
  const line = listen.line;
  useEffect(() => {
    if (!line) { markRanges('grove-voice', []); return; }
    let t: number | undefined, tries = 0;
    const mark = () => {
      const el = scroller.current;
      if (!el) return;
      const range = findOn(line.page, line.text), rest = line.tail ? findOn(line.page + 1, line.tail) : null;
      markRanges('grove-voice', [range, rest].filter((r): r is Range => !!r));
      const box = el.getBoundingClientRect(), r = range?.getBoundingClientRect();
      if (following && !guideOn) {
        // Keep the sentence in the middle of the screen, moving only when it leaves it.
        if (r?.height) { if (r.top < box.top + BAR_H + 10 || r.bottom > box.bottom - box.height * 0.22) { quietUntil.current = Date.now() + 900; el.scrollTo({ top: el.scrollTop + r.top - box.top - el.clientHeight * 0.25, behavior: 'smooth' }); } }
        else if (!tries) scrollToPage(line.page);
      }
      if (!range && ++tries < 20) t = window.setTimeout(mark, 200);
    };
    mark();
    return () => window.clearTimeout(t);
  }, [line, following, view, zoom, width, guideOn]);
  // Scrolling by hand lets go of the voice; "Follow" catches it up again.
  useEffect(() => {
    const el = scroller.current;
    if (!el || !listen.on) return;
    const letGo = () => setFollowing(false);
    el.addEventListener('wheel', letGo, { passive: true });
    el.addEventListener('touchmove', letGo, { passive: true });
    return () => { el.removeEventListener('wheel', letGo); el.removeEventListener('touchmove', letGo); };
  }, [listen.on]);
  /** A highlight made from a sentence rather than a selection. */
  const markSentence = async (n: number, text: string, tag: PaperTag, note: string) => {
    if (!paper) return;
    const node = scroller.current?.querySelector<HTMLElement>(`[data-page="${n}"]`), range = view === 'page' ? findOn(n, text) : null;
    const flat = node && range ? closeUp(node, [...range.getClientRects()]) : null;
    await addAnnotation({ paperId: paper.id, page: n, rects: flat ? toPageRects(flat.rects, flat.box) : [], text, tag, note });
  };
  const listenRef = useRef(listen);
  useEffect(() => { listenRef.current = listen; });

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
        const opened = await openPdf(paper);
        if (!opened) { setLoad({ kind: 'missing' }); return; }
        const { task, own } = opened;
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
        setLoad({ kind: 'ready', doc, sizes, own });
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
  // T opens and closes the contents, D the drawing tools and L listening; G switches between the guide and the paper (also + - 0 and Escape, below).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!'tgdl'.includes(e.key) || e.key.length !== 1 || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement)?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 't') toggleContents();
      else if (e.key === 'd') { if (load.kind === 'ready') startDrawing(); }
      else if (e.key === 'l') { if (load.kind === 'ready' && canSpeak()) { if (listen.on) listen.close(); else void startListening(); } }
      else if (hasGuide) showGuidePage(!guideOn);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const { undo, redo } = margin;
  // ── keyboard ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest('input, textarea, select');
      if (e.key === 'Escape') {
        setPending(null); setEditing(null); setGuideOpen(null); setLookup(null); setHeadingOpen(null); setTranslating(null);
        setTrace(null); setBeside(null); setInkOn(false); listenRef.current.close();
        // The panel is an overlay on narrow screens: Escape closes it too (but not while typing in it).
        if (!typing && window.matchMedia(NARROW_Q).matches) setPanel(false);
        return;
      }
      if (typing) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && viewRef.current === 'page') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (e.metaKey || e.ctrlKey) return;
      // In the text view, + and - change the text size; on the printed page, the zoom.
      const sizeBy = (d: number) => setTextPrefsState((p) => { const n = { ...p, size: clampSize(p.size + d) }; savePrefs(n); return n; });
      const text = viewRef.current === 'text';
      if (e.key === '+' || e.key === '=') { if (text) sizeBy(0.05); else setZoom((z) => Math.min(3, +(z + 0.1).toFixed(2))); }
      if (e.key === '-') { if (text) sizeBy(-0.05); else setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2))); }
      if (e.key === '0') { if (text) setTextPrefsState((p) => { const n = { ...p, size: 1 }; savePrefs(n); return n; }); else setZoom(1); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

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
          if (text.length > 0) setPending({ parts: [{ page: pageNo, rects: [], text }], x: box.left + box.width / 2, y: box.bottom + 24, top: box.top });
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
    if (drawing || (e.target as HTMLElement).closest('[data-popover]') || turning.swiped()) return;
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
    const hadPopover = !!(pending || editing || guideOpen || translating);
    setTranslating(null);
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
          if (text.length > 0) { setEditing(null); setPending({ parts: [{ page: pageNo, rects: [], text }], x: box.left + box.width / 2, y: box.bottom, top: box.top }); return; }
        }
        setPending(null);
        setEditing(null);
        setGuideOpen(null);
        // A plain click on a section heading opens its card (the guide's summary of the section).
        const head = (e.target as HTMLElement).closest<HTMLElement>('.paper-textview h3, .paper-textview h4, .paper-textview h5');
        if (head) { openTextHeading(head); return; }
        setHeadingOpen(null);
        const symbol = hadPopover ? '' : wordAt(at.x, at.y);
        if (isSymbol(symbol)) { openTrace(symbol); return; }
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
      const box = node.getBoundingClientRect(), { x: fx, y: fy, gap } = pagePoint(node, at.x, at.y);
      if (gap) { setEditing(null); setGuideOpen(null); setHeadingOpen(null); return; }
      /** A printed row's height on screen. */
      const down = (y: number) => box.top + boxFraction(node, y, fx) * box.height;
      const inside = (rects: Rect[]) => rects.some(([x, y, w, h]) => fx >= x && fx <= x + w && fy >= y - 0.002 && fy <= y + h + 0.002);
      const hit = annsView.find((a) => a.page === +node.dataset.page! && inside(a.rects));
      setEditing(hit ? { id: hit.id, x: at.x, y: at.y + 10, top: at.y - 14 } : null);
      const mark = !hit && showGuide ? [...anchors].find(([, v]) => v.page === +node.dataset.page! && inside(v.rects)) : undefined;
      setGuideOpen(mark ? { key: mark[0], x: at.x, y: at.y + 10, top: at.y - 14 } : null);
      // A section heading opens its card (the guide's summary of the section).
      const hi = !hit && !mark && outline ? entryAt(outline.entries, +node.dataset.page!, fx, fy) : -1;
      const he = hi >= 0 ? outline!.entries[hi] : undefined;
      setHeadingOpen(he?.box ? { title: he.title, page: he.page, entry: hi, at: { x: box.left + (he.box[0] + Math.min(he.box[2], 0.4) / 2) * box.width, y: down(he.box[1] + he.box[3]) + 4, top: down(he.box[1]) } } : null);
      if (hit || mark || he) return;
      // A symbol standing alone in the text opens where it is defined and used.
      const symbol = hadPopover ? '' : wordAt(at.x, at.y);
      if (isSymbol(symbol)) openTrace(symbol); else tapChrome();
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

  /** The selected passage in the reader's language; a word goes with its sentence, which decides what it means. */
  const translatePending = () => {
    if (!paper || !pending) return;
    const text = pending.parts.map((p) => p.text).join(' ');
    const sel = window.getSelection(), root = pageText(scroller.current, pending.parts[0].page);
    const r = text.length <= 60 && sel?.rangeCount ? sel.getRangeAt(0) : null;
    const spot = root && r ? textAtNode(root, r.startContainer, r.startOffset) : null;
    const { x, y, top, parts } = pending;
    setTranslating({ text, x, y, top, parts, lang: 'en', title: paper.title, context: (spot && sentenceAt(spot.text, spot.at)) || undefined });
    sel?.removeAllRanges();
    setPending(null);
  };
  /** Translations under the paragraphs show in the text view, so turning them on goes there. */
  const showTranslated = (on: boolean) => { setTranslatePrefs({ inText: on }); if (on && view !== 'text') switchMode('text'); };
  const addKey = () => { setTranslating(null); setTab('ask'); setPanel(true); };

  /** Blank space under the selected passage, ready to type in. */
  const openSpaceBelow = () => {
    const part = pending?.parts[pending.parts.length - 1], rect = part?.rects[part.rects.length - 1];
    const node = part && scroller.current?.querySelector<HTMLElement>(`[data-page="${part.page}"]`);
    if (!paper || !rect || !node) return;
    const g = newGap(node, paper.id, rect[0] + rect[2] / 2, Math.min(0.995, rect[1] + rect[3] + 0.003));
    margin.apply({ gaps: { [g.id]: g } });
    window.getSelection()?.removeAllRanges();
    setPending(null);
    setGapFocus(g.id);
  };
  /** From the list of marks to a drawing or a space on its page. */
  const jumpToMargin = (row: Sketch | Gap) => {
    const g = 'strokes' in row ? margin.gaps.find((x) => x.id === row.gap) : row;
    showGuidePage(false);
    if (view !== 'page') setView('page');
    setInkShown(true);
    if (g?.folded) changeGap(g, { folded: false }, 'none');
    window.setTimeout(() => {
      const el = scroller.current, node = el?.querySelector<HTMLElement>(`[data-page="${row.page}"]`);
      if (!el || !node) return;
      const cuts = cutsOf(node), H = node.offsetHeight / shownHeight(cuts);
      const top = g ? gapBox(cuts, g.id).top * H : 0;
      const b = 'strokes' in row ? bounds(row.strokes) : null;
      quietUntil.current = Date.now() + 700;
      el.scrollTo({ top: node.offsetTop + (g ? top : 0) + (b ? (g ? b.y * node.offsetWidth : boxFraction(node, (b.y * node.offsetWidth) / H, b.x + b.w / 2) * node.offsetHeight) : 0) - el.clientHeight * 0.3 });
    }, view === 'page' && !guideOn ? 40 : 320);
    setFlash(row.id);
    window.setTimeout(() => setFlash((f) => (f === row.id ? null : f)), 2200);
    if (window.innerWidth < 900) setPanel(false);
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
  const gapsByPage = new Map<number, Gap[]>(), inkByPage = new Map<number, Sketch[]>();
  for (const g of margin.gaps) gapsByPage.set(g.page, [...(gapsByPage.get(g.page) ?? []), g]);
  for (const s of margin.ink) inkByPage.set(s.page, [...(inkByPage.get(s.page) ?? []), s]);
  const markCount = anns.length + margin.ink.length + margin.gaps.length;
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
            {ready && <button className="pr-icon pr-wide" aria-label="Draw on the page" title="Draw on the page (D)" aria-pressed={drawing} onClick={startDrawing} style={iconBtn}><I.pen size={17} /></button>}
            {ready && canSpeak() && <button className="pr-icon pr-wide" aria-label="Listen" title="Read aloud from here (L)" aria-pressed={listen.on} onClick={() => (listen.on ? listen.close() : void startListening())} style={iconBtn}><I.headphones size={18} /></button>}
            {ready && !guideOn && view === 'text' && <button className="pr-icon pr-wide" aria-label="Translation under each paragraph" title={inText ? 'Hide the translation' : 'Show a translation under each paragraph'} aria-pressed={inText} onClick={() => showTranslated(!inText)} style={iconBtn}><I.translate size={18} /></button>}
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
          {markCount > 0 && <span aria-label={`${markCount} marks`} style={badge}>{markCount}</span>}
        </button>
      </header>

      <div style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative' }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: narrow ? 'column' : 'row' }}>
        <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', position: 'relative' }}>
        {/* While the guide is read the paper stays laid out underneath, so it opens and scrolls in the background. */}
        <div ref={scroller} className="grove-scroll pr-scroll paper-scroller" data-ink={drawing ? ink.tool : undefined} onPointerUp={onPointerUp} inert={guideOn}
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
              flash={flash} translated={inText} title={paper.title} onAddKey={addKey}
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
                  gaps={gapsByPage.get(i + 1)} sketches={inkByPage.get(i + 1)} inkShown={inkShown} replay={replay?.page === i + 1 ? replay : null} gapFocus={gapFocus} onGap={changeGap} onGapRemove={removeGap}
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
        {trace && !guideOn && (
          <TraceCard trace={trace.result ?? { term: trace.term, uses: [], definition: null }} term={trace.term} at={trace.at} phone={phone} loading={!trace.result} onGo={goToUse} onClose={() => setTrace(null)}
            onAsk={() => { const d = trace.result?.definition ?? (isUnnamed(trace.term) ? trace.result?.uses[0] : undefined); askAI(`What does ${isUnnamed(trace.term) ? 'the symbol shown as ▯ in the sentence below' : `"${trace.term}"`} mean in this paper? Say where it is defined, what it stands for and how it is used, in a few sentences.${d ? `\n\nThis sentence on page ${d.page} seems to introduce it: "${showable(d.text)}"` : ''}`, 'low'); }}
            onLookup={trace.term.length > 2 ? () => { const el = scroller.current?.getBoundingClientRect(); setLookup({ term: trace.term, x: (el?.left ?? 0) + 200, y: (el?.top ?? 0) + 120, paperId: guideWritten ? paper.id : undefined, hint: 'computing', lang: 'en' }); setTrace(null); } : undefined} />
        )}
        {(drawing || listen.on) && !(trace && phone) && (
          <div className="pr-dock">
            {listen.on && <ListenBar listen={listen} phone={phone} following={following} onFollow={() => setFollowing(true)} onNote={async (n, text, note) => { await markSentence(n, text, 'idea', note); say('Note added to that sentence'); }} />}
            {drawing && <InkBar settings={ink} onSettings={setInk} dark={darkPages} phone={phone} canUndo={margin.can.undo} canRedo={margin.can.redo} onUndo={margin.undo} onRedo={margin.redo}
              shown={inkShown} onShown={setInkShown} hasInk={!!inkByPage.get(page)?.length} onReplay={() => { setInkShown(true); setReplay({ id: Date.now(), page }); }} onDone={() => setInkOn(false)} />}
          </div>
        )}
        </div>
        {beside && !guideOn && (
          <BesidePane key={`${beside.paper.id}:${beside.cited.page}:${beside.cited.sentence}`} paper={beside.paper} cited={beside.cited} main={scroller} dark={darkPages} below={narrow} onClose={() => setBeside(null)}
            onBack={() => showPassage(beside.cited.page, beside.cited.sentence)}
            onKeep={async (p) => { await markSentence(beside.cited.page, beside.cited.sentence, 'idea', `${beside.paper.short}, p. ${p.page}: "${p.text.length > 420 ? `${p.text.slice(0, 418).trimEnd()}…` : p.text}"`); }} />
        )}
        </div>

        {panel && narrow && (
          <div aria-hidden onClick={() => setPanel(false)}
            style={{ position: 'fixed', left: 0, right: 0, bottom: 0, top: phone ? 0 : 'var(--pr-bar-offset)', zIndex: 59, background: phone ? 'rgba(0,0,0,0.32)' : 'rgba(0,0,0,0.14)', animation: 'groveFadeIn .2s both' }} />
        )}
        {panel && (
          <SidePanel paper={paper} anns={anns} margin={margin} dark={isDarkTheme(textView || guideOn ? textTheme : 'app', settings.theme)} onMargin={jumpToMargin}
            onReplay={(s) => { jumpToMargin(s); window.setTimeout(() => setReplay({ id: Date.now(), page: s.page, sketch: s.id }), 500); }} state={state} own={ready ? load.own : null} phone={phone}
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
      {(guideOn ? guideReady : ready) && !barShown && !panel && !drawing && !listen.on && !trace && !beside && (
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
            highlights: markCount,
            onDraw: ready ? () => { setSheet(false); if (!drawing) startDrawing(); } : undefined,
            onListen: ready && canSpeak() ? () => { setSheet(false); void startListening(); } : undefined,
            translated: inText && view === 'text', onTranslated: ready ? showTranslated : undefined,
            downloadHref,
            collect,
          }} />
      )}
      {(toast || margin.error) && <Toast message={toast || margin.error} />}
      {lookup && <LookupCard req={lookup} onClose={() => setLookup(null)} onAskAI={(q) => askAI(q, 'low')} />}
      {translating && <TranslateCard key={`${translating.x}|${translating.text}`} ask={translating} phone={phone} onClose={() => setTranslating(null)} onAddKey={addKey}
        onLookup={translating.text.split(/\s+/).length <= 6 ? () => { setLookup({ term: translating.text, x: translating.x, y: translating.y, paperId: paper.guide || ownGuide ? paper.id : undefined, hint: 'computing', lang: 'en' }); setTranslating(null); } : undefined}
        onSave={async (note) => {
          for (const [i, p] of translating.parts.entries()) await addAnnotation({ paperId: paper.id, page: p.page, rects: p.rects, text: p.text, tag: 'key', ...(i ? {} : { note }) });
          setTranslating(null);
        }} />}
      {citations.node}
      {pending && <NewHighlight at={pending} short={pending.parts.map((p) => p.text).join(' ').split(/\s+/).length <= 6} phone={phone} onPick={create}
        onTrace={pending.parts.length === 1 && pending.parts[0].text.length <= 60 && pending.parts[0].text.split(/\s+/).length <= 5 ? () => openTrace(pending.parts[0].text) : undefined}
        onSpace={view === 'page' ? openSpaceBelow : undefined}
        onListen={canSpeak() ? () => {
          // The sentence the selection starts in, not only the words selected.
          const sel = window.getSelection(), n = pending.parts[0].page, root = pageText(scroller.current, n);
          const r = sel?.rangeCount ? sel.getRangeAt(0) : null;
          const spot = root && r ? textAtNode(root, r.startContainer, r.startOffset) : null;
          void startListening({ page: n, text: (spot && sentenceAt(spot.text, spot.at)) || pending.parts[0].text });
        } : undefined}
        onCancel={() => { window.getSelection()?.removeAllRanges(); setPending(null); }}
        onTranslate={translatePending}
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
    // Only what is on this page, measured as if any opened space were closed.
    const own = node.getBoundingClientRect(), flat = closeUp(node, clientRects.filter((r) => r.bottom > own.top && r.top < own.bottom));
    const rects = toPageRects(flat.rects, flat.box);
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

function SidePanel({ paper, anns, margin, dark, onMargin, onReplay, state, own, phone, onJump, onEdit, onClose, onRemoveOwn, onOwnFile, tab, onTab, askSeed, page, paperText, paperPdf, guideSummary, onSaveNote, ready, contents, connections, mine }: {
  paper: Paper; anns: Annotation[]; margin: Margin; dark: boolean; onMargin: (row: Sketch | Gap) => void; onReplay: (s: Sketch) => void; state?: PaperState; own: string | null; phone: boolean;
  onJump: (a: Annotation) => void; onEdit: (a: Annotation, r: DOMRect) => void; onClose: () => void;
  onRemoveOwn: () => void; onOwnFile: (f: File) => void;
  tab: PanelTab; onTab: (t: PanelTab) => void;
  askSeed: AskSeed | null; page: number; paperText: () => Promise<string>; paperPdf: () => Promise<string | null>; guideSummary: string;
  onSaveNote: (text: string) => Promise<void>; ready: boolean;
  contents: ReactNode; mine: boolean;
  /** Books have no guide to list their links to other papers: show them with the notes. */
  connections: boolean;
}) {
  const tabs: [PanelTab, string, number?][] = [['contents', 'Contents'], ['marks', 'Marks', anns.length + margin.ink.length + margin.gaps.length], ['ask', 'Ask AI'], ['paper', 'Notes']];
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
      {tab === 'marks' && <MarksTab anns={anns} margin={margin} dark={dark} onJump={onJump} onEdit={onEdit} onMargin={onMargin} onReplay={onReplay} />}
      {tab === 'ask' && (ready
        ? <AskPanel paper={paper} page={page} seed={askSeed} paperText={paperText} paperPdf={paperPdf} guideSummary={guideSummary} onSaveNote={onSaveNote} />
        : <p style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.55, margin: 16 }}>Ask AI is available once the paper has opened.</p>)}
      {tab === 'paper' && <NotesTab paper={paper} anns={anns} margin={margin} state={state} own={own} onRemoveOwn={onRemoveOwn} onOwnFile={onOwnFile} mine={mine} />}
      {tab === 'paper' && connections && <div style={{ padding: '0 16px 24px' }}><Connections paper={paper} guide={null} /></div>}
    </aside>
  );
}

/** Highlights, drawings and opened spaces in the order of the paper, with a search over their words. */
function MarksTab({ anns, margin, dark, onJump, onEdit, onMargin, onReplay }: {
  anns: Annotation[]; margin: Margin; dark: boolean; onJump: (a: Annotation) => void; onEdit: (a: Annotation, r: DOMRect) => void; onMargin: (row: Sketch | Gap) => void; onReplay: (s: Sketch) => void;
}) {
  const [filter, setFilter] = useState<PaperTag | 'margin' | ''>('');
  const [query, setQuery] = useState('');
  const { ink, gaps } = margin;
  const total = anns.length + ink.length + gaps.length;
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (...t: string[]) => { const hay = t.join(' ').toLowerCase(); return words.every((w) => hay.includes(w)); };
  const rows = [
    ...anns.filter((a) => (!filter || a.tag === filter) && has(a.text, a.note, PAPER_TAGS[a.tag].label)).map((a) => ({ page: a.page, y: a.rects[0]?.[1] ?? 0, id: a.id, ann: a, sketch: undefined, gap: undefined })),
    ...(filter && filter !== 'margin' ? [] : [
      ...ink.filter((s) => has(s.near, s.label, 'drawing')).map((s) => ({ page: s.page, y: s.gap ? gaps.find((g) => g.id === s.gap)?.y ?? 0 : bounds(s.strokes).y / 1.3, id: s.id, ann: undefined, sketch: s, gap: undefined })),
      ...gaps.filter((g) => has(g.near, g.note, 'space')).map((g) => ({ page: g.page, y: g.y, id: g.id, ann: undefined, sketch: undefined, gap: g })),
    ]),
  ].sort((a, b) => a.page - b.page || a.y - b.y);
  const used = TAGS.filter((t) => anns.some((a) => a.tag === t));
  const pill = (on: boolean): CSSProperties => ({ ...tagBtn, height: 30, padding: '0 10px', borderRadius: 15, border: `1px solid ${on ? 'var(--ink-3)' : 'var(--line)'}`, background: on ? 'var(--surface-2)' : 'transparent', fontWeight: on ? 600 : 500 });
  if (!total) {
    return (
      <div style={{ padding: '28px 22px', textAlign: 'center', color: 'var(--ink-2)' }}>
        <div style={{ display: 'flex', justifyContent: 'center', color: 'var(--ink-3)', marginBottom: 10 }}><I.highlight size={26} /></div>
        <div style={{ fontFamily: 'var(--read)', fontSize: 18, color: 'var(--ink)' }}>Nothing marked yet</div>
        <p style={{ fontSize: 13.5, lineHeight: 1.55, margin: '8px 0 0' }}>
          Select text to highlight it, add a note, or open blank space under it to work in. Press D to draw on the page. You can also keep any of the guide's notes.
        </p>
      </div>
    );
  }
  const meta: CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--ink-3)', marginBottom: 4 };
  const small: CSSProperties = { ...linkBtn, fontSize: 12, padding: '4px 6px', margin: '-4px 0' };
  const card: CSSProperties = { padding: '10px 10px', borderRadius: 10, cursor: 'pointer', marginBottom: 2 };
  return (
    <div style={{ padding: '10px 10px 24px' }}>
      {total > 3 && <input type="search" aria-label="Search your marks" placeholder="Search your marks" value={query} onChange={(e) => setQuery(e.target.value)} style={{ ...fieldStyle, fontSize: 13.5, padding: '8px 11px', marginBottom: 8 }} />}
      {(used.length > 1 || (used.length > 0 && ink.length + gaps.length > 0)) && (
        <div className="grove-chrome" style={{ display: 'flex', gap: 5, flexWrap: 'wrap', margin: '0 2px 8px' }}>
          <button aria-pressed={!filter} style={pill(!filter)} onClick={() => setFilter('')}>All {total}</button>
          {used.map((t) => (
            <button key={t} aria-pressed={filter === t} style={pill(filter === t)} onClick={() => setFilter(filter === t ? '' : t)}>
              <span style={{ width: 9, height: 9, borderRadius: 5, background: PAPER_TAGS[t].color }} />{PAPER_TAGS[t].label} <span style={{ color: 'var(--ink-3)' }}>{anns.filter((a) => a.tag === t).length}</span>
            </button>
          ))}
          {ink.length + gaps.length > 0 && <button aria-pressed={filter === 'margin'} style={pill(filter === 'margin')} onClick={() => setFilter(filter === 'margin' ? '' : 'margin')}><I.pen size={13} />Drawn <span style={{ color: 'var(--ink-3)' }}>{ink.length + gaps.length}</span></button>}
        </div>
      )}
      {!rows.length && <p style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.55, margin: '14px 8px' }}>Nothing matches. Drawings are found by the words beside them and by the name you give them; handwriting itself is not read.</p>}
      {rows.map(({ id, ann: a, sketch: s, gap: g }) => {
        if (a) {
          return (
            <div key={id} className="pr-row" style={card} onClick={() => onJump(a)}>
              <div className="grove-chrome" style={meta}>
                <span style={{ width: 9, height: 9, borderRadius: 5, background: PAPER_TAGS[a.tag].color }} />
                {PAPER_TAGS[a.tag].label} · p. {a.page}
                <button aria-label="Edit highlight" style={{ ...small, marginLeft: 'auto' }}
                  onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); onJump(a); onEdit(a, r); }}>Edit</button>
              </div>
              <div role="button" tabIndex={0} aria-label={`Show on page ${a.page}: ${a.text.slice(0, 80)}`} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onJump(a); } }}
                style={{ fontFamily: 'var(--read)', fontSize: 14.5, lineHeight: 1.42, color: 'var(--ink)', display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden', borderRadius: 4 }}>{a.text}</div>
              {a.note.trim() && <div style={{ fontSize: 13, color: 'var(--ink-2)', marginTop: 5, lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>{a.note}</div>}
            </div>
          );
        }
        const row = (s ?? g)!;
        return (
          <div key={id} className="pr-row" style={{ ...card, display: 'flex', gap: 10 }} onClick={() => onMargin(row)}>
            {s ? <SketchThumb sketch={s} dark={dark} /> : null}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="grove-chrome" style={meta}>
                {s ? <I.pen size={12} /> : <I.space size={12} />}{s ? 'Drawing' : g!.folded ? 'Space, folded' : 'Space'} · p. {row.page}
                {s && <button style={{ ...small, marginLeft: 'auto' }} onClick={(e) => { e.stopPropagation(); onReplay(s); }}>Replay</button>}
              </div>
              {s && <SketchName key={s.label} sketch={s} onName={(label) => margin.apply({ ink: { [s.id]: { ...s, label } } }, 'none')} />}
              {g?.note.trim() && <div style={{ fontSize: 13.5, color: 'var(--ink)', lineHeight: 1.45, whiteSpace: 'pre-wrap', display: '-webkit-box', WebkitLineClamp: 5, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{g.note.trim()}</div>}
              <div role="button" tabIndex={0} aria-label={`Show on page ${row.page}`} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onMargin(row); } }}
                style={{ fontFamily: 'var(--read)', fontSize: 13.5, lineHeight: 1.4, color: 'var(--ink-2)', marginTop: 3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', borderRadius: 4 }}>{row.near ? `Beside “${row.near}”` : 'On the page'}</div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** A drawing's name, so it can be found by more than the words beside it. */
function SketchName({ sketch, onName }: { sketch: Sketch; onName: (label: string) => void }) {
  const [label, setLabel] = useState(sketch.label);
  const save = () => { if (label.trim() !== sketch.label) onName(label.trim()); };
  return (
    <input aria-label="Name this drawing" placeholder="Name it, to find it later" value={label} onClick={(e) => e.stopPropagation()} onChange={(e) => setLabel(e.target.value)} onBlur={save}
      onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
      style={{ width: '100%', border: 'none', borderBottom: '1px dashed var(--line-2)', background: 'transparent', color: 'var(--ink)', fontSize: 13.5, fontWeight: 600, padding: '2px 0', borderRadius: 0 }} />
  );
}

function NotesTab({ paper, anns, margin, state, own, onRemoveOwn, onOwnFile, mine }: {
  paper: Paper; anns: Annotation[]; margin: Margin; state?: PaperState; own: string | null; onRemoveOwn: () => void; onOwnFile: (f: File) => void; mine: boolean;
}) {
  const [note, setNote] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => { getNote(paper.id).then(setNote); }, [paper.id]);
  useEffect(() => {
    if (note === null) return;
    const t = window.setTimeout(() => saveNote(paper.id, note), 600);
    return () => window.clearTimeout(t);
  }, [note, paper.id]);
  const md = useMemo(() => notesMarkdown(paper, note ?? '', anns, { gaps: margin.gaps, ink: margin.ink }), [paper, note, anns, margin.gaps, margin.ink]);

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
