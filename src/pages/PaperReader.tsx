/**
 * Paper reader: the PDF itself (pdf.js canvas + text layer), with highlights and margin notes on the page and a side
 * panel for the paper's details, your notes and every highlight.
 *
 * Select text to highlight it with a tag; click a highlight (or its margin marker) to change the tag, write a note
 * or delete it. Highlights are stored as page fractions, so they stay put at any zoom. Pages render only near the
 * viewport, so long papers stay light.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import * as pdfjs from 'pdfjs-dist';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import 'pdfjs-dist/web/pdf_viewer.css';
import { I } from '../components/icons';
import { chip, fieldStyle, linkBtn, primaryBtn, secondaryBtn } from '../components/ui';
import { useStore } from '../lib/store';
import { citeLine, downloadAddress, paperById, pdfAddress, topicLabel, type Paper } from '../lib/papers/catalog';
import { isOpenId, openRowToPaper, type OpenRow } from '../lib/books/open';
import { GUIDE_KINDS, anchorMarks, guideMarks, loadGuide, type Guide, type GuideMark } from '../lib/papers/guide';
import { documentText } from '../lib/papers/ai';
import { GuidePanel, Refs } from '../components/papers/GuidePanel';
import { AskPanel, type AskSeed } from '../components/papers/AskPanel';
import { TextView } from '../components/papers/TextView';
import { ReadingSheet, TEXT_THEMES, loadTextPrefs, saveTextPrefs, type TextPrefs } from '../components/papers/ReadingSheet';
import { usePinchZoom } from '../components/papers/usePinchZoom';
import { LookupCard, type LookupRequest } from '../components/LookupCard';
import { AddToList } from '../components/AddToList';
import { builtInFor } from '../lib/collections';
import { goBack } from '../lib/nav';
import {
  PAPER_TAGS, STATUS_LABEL, TAG_WASH, addAnnotation, addMinutes, annotationsFor, deleteAnnotation, getFile, getNote,
  getState, notesMarkdown, onPapersChange, recordProgress, removeFile, saveFile, saveNote, setStatus, toPageRects,
  updateAnnotation, type Annotation, type PaperState, type PaperStatus, type PaperTag, type Rect,
} from '../lib/papers/store';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

const TAGS = Object.keys(PAPER_TAGS) as PaperTag[];
const MAX_PAGE_WIDTH = 920;
type Load = { kind: 'loading' } | { kind: 'ready'; doc: PDFDocumentProxy; sizes: { w: number; h: number }[]; own: string | null } | { kind: 'missing' } | { kind: 'error'; message: string };
type Pending = { parts: { page: number; rects: Rect[]; text: string }[]; x: number; y: number };
type Editing = { id: string; x: number; y: number };
type PanelTab = 'guide' | 'marks' | 'ask' | 'paper';
type Anchors = Map<string, { page: number; rects: Rect[] }>;
const GUIDE_PREF = 'grove.papers.showGuide';
const VIEW_PREF = 'grove.papers.view';
/** Phones open in the text view (reflowed, readable at any width); wider screens keep the printed page. */
const readViewPref = (): 'page' | 'text' => {
  try { const v = localStorage.getItem(VIEW_PREF); if (v === 'page' || v === 'text') return v; } catch { /* storage blocked */ }
  return window.innerWidth < 760 ? 'text' : 'page';
};
const readGuidePref = () => { try { return localStorage.getItem(GUIDE_PREF) !== 'off'; } catch { return true; } };

export default function PaperReader() {
  const { id = '' } = useParams();
  // Catalog documents are bundled; open textbooks and open-access books come from the server's index.
  const fromCatalog = paperById(id);
  const [remote, setRemote] = useState<Paper | null | undefined>(undefined);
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
  const [guideOpen, setGuideOpen] = useState<{ key: string; x: number; y: number } | null>(null);
  const [tab, setTab] = useState<PanelTab>(paper?.guide ? 'guide' : 'marks');
  const [askSeed, setAskSeed] = useState<AskSeed | null>(null);
  const [lookup, setLookup] = useState<LookupRequest | null>(null);
  const [textPrefs, setTextPrefsState] = useState<TextPrefs>(loadTextPrefs);
  const setTextPrefs = (p: TextPrefs) => { setTextPrefsState(p); saveTextPrefs(p); };
  const [sheet, setSheet] = useState(false);
  const [view, setViewState] = useState<'page' | 'text'>(readViewPref);
  const setView = (v: 'page' | 'text') => { setViewState(v); try { localStorage.setItem(VIEW_PREF, v); } catch { /* storage blocked */ } };
  // Listeners that live for the whole visit read the current view through this ref.
  const viewRef = useRef(view);
  useEffect(() => { viewRef.current = view; }, [view]);
  const scroller = useRef<HTMLDivElement>(null);
  const pagesBox = useRef<HTMLDivElement>(null);
  const restored = useRef(false);
  const textCache = useRef<{ doc: PDFDocumentProxy; text: Promise<string> } | null>(null);

  // Pinch to zoom: printed pages scale around the fingers; in the text view, pinch sets the text size.
  usePinchZoom({
    scroller,
    enabled: load.kind === 'ready',
    target: () => (view === 'text' ? scroller.current?.querySelector<HTMLElement>('.paper-textview') ?? null : pagesBox.current),
    zoom: view === 'text' ? textPrefs.size : zoom,
    min: view === 'text' ? 0.75 : 0.5,
    max: view === 'text' ? 2 : 3,
    doubleTapZoom: view === 'page' ? 2 : undefined,
    onZoom: (next, at) => {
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
    el.scrollTo({ top: node.offsetTop - 16 + y * node.offsetHeight - (y ? el.clientHeight * 0.3 : 0), behavior: 'auto' });
  };
  const reopen = () => { setLoad({ kind: 'loading' }); setReloadKey((k) => k + 1); setAnchors(new Map()); };

  // ── reading guide ──
  useEffect(() => {
    if (!paper?.guide) return;
    let live = true;
    loadGuide(paper.id).then((g) => { if (live) setGuide(g); });
    return () => { live = false; };
  }, [paper]);
  const guideData = paper?.guide ? guide : null;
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
          ? pdfjs.getDocument({ data: new Uint8Array(await own.blob.arrayBuffer()), fontExtraProperties: true })
          : pdfjs.getDocument({ url: pdfAddress(paper), disableRange: true, disableStream: true, fontExtraProperties: true });
        doc = await task.promise;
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
    const onScroll = () => {
      setPending(null);
      setEditing(null);
      setGuideOpen(null);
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
  useEffect(() => {
    if (!paper || load.kind !== 'ready') return;
    let active = Date.now();
    const mark = () => { active = Date.now(); };
    const tick = window.setInterval(() => {
      if (document.visibilityState === 'visible' && Date.now() - active < 120_000) addMinutes(paper.id, 1);
    }, 60_000);
    window.addEventListener('pointermove', mark);
    window.addEventListener('keydown', mark);
    window.addEventListener('wheel', mark, { passive: true });
    return () => { clearInterval(tick); window.removeEventListener('pointermove', mark); window.removeEventListener('keydown', mark); window.removeEventListener('wheel', mark); };
  }, [paper, load.kind]);

  // Highlights made in the text view carry no rectangles; the page view finds them by their quote.
  const annsView = anns.map((a) => (a.rects.length ? a : { ...a, rects: anchors.get(`a:${a.id}`)?.rects ?? [] }));
  const scrollToMark = (key: string) => {
    const el = scroller.current?.querySelector<HTMLElement>(`[data-hl="${key}"]`);
    if (!el) return false;
    el.scrollIntoView({ block: 'center' });
    return true;
  };

  const jumpToMark = (m: GuideMark) => {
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

  const jumpTo = (a: Annotation) => {
    if (view === 'text') { if (!scrollToMark(`a:${a.id}`)) { scrollToPage(a.page); window.setTimeout(() => scrollToMark(`a:${a.id}`), 500); } }
    else scrollToPage(a.page, (a.rects[0] ?? anchors.get(`a:${a.id}`)?.rects[0])?.[1] ?? 0);
    setFlash(a.id);
    window.setTimeout(() => setFlash((f) => (f === a.id ? null : f)), 1600);
    if (window.innerWidth < 900) setPanel(false);
  };

  // ── keyboard ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest('input, textarea, select');
      if (e.key === 'Escape') { setPending(null); setEditing(null); setGuideOpen(null); setLookup(null); return; }
      if (typing) return;
      // In the text view, + and - change the text size; on the printed page, the zoom.
      const sizeBy = (d: number) => setTextPrefsState((p) => { const n = { ...p, size: Math.min(2, Math.max(0.75, +(p.size + d).toFixed(2))) }; saveTextPrefs(n); return n; });
      const text = viewRef.current === 'text';
      if (e.key === '+' || e.key === '=') { if (text) sizeBy(0.05); else setZoom((z) => Math.min(3, +(z + 0.1).toFixed(2))); }
      if (e.key === '-') { if (text) sizeBy(-0.05); else setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2))); }
      if (e.key === '0') { if (text) setTextPrefsState((p) => { const n = { ...p, size: 1 }; saveTextPrefs(n); return n; }); else setZoom(1); }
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
          if (text.length > 2) setPending({ parts: [{ page: pageNo, rects: [], text }], x: Math.min(box.right, window.innerWidth - 150), y: box.bottom + 24 });
          return;
        }
        const parts = selectionParts(sel.getRangeAt(0), root);
        if (parts.length) setPending({ parts, x: Math.min(box.right, window.innerWidth - 150), y: box.bottom + 24 });
      }, 450);
    };
    document.addEventListener('selectionchange', onChange);
    return () => { document.removeEventListener('selectionchange', onChange); window.clearTimeout(t); };
  }, []);

  // ── selection → highlight; click → edit ──
  const onPointerUp = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-popover]')) return;
    const at = { x: e.clientX, y: e.clientY };
    window.setTimeout(() => {
      const sel = window.getSelection();
      if (view === 'text') {
        if (sel && !sel.isCollapsed && sel.rangeCount && scroller.current?.contains(sel.anchorNode)) {
          const text = sel.toString().replace(/\s+/g, ' ').trim();
          const pageNo = +((sel.anchorNode?.parentElement?.closest('[data-page]') as HTMLElement | null)?.dataset.page ?? page);
          const box = sel.getRangeAt(0).getBoundingClientRect();
          if (text.length > 2) { setEditing(null); setPending({ parts: [{ page: pageNo, rects: [], text }], x: Math.min(box.right, window.innerWidth - 150), y: box.bottom }); return; }
        }
        setPending(null);
        return;
      }
      if (sel && !sel.isCollapsed && sel.rangeCount) {
        const parts = selectionParts(sel.getRangeAt(0), scroller.current!);
        if (parts.length) {
          const last = sel.getRangeAt(0).getBoundingClientRect();
          setEditing(null);
          setPending({ parts, x: Math.min(last.right, window.innerWidth - 150), y: last.bottom });
          return;
        }
      }
      setPending(null);
      const node = (document.elementFromPoint(at.x, at.y) as HTMLElement | null)?.closest<HTMLElement>('[data-page]');
      if (!node) { setEditing(null); return; }
      const box = node.getBoundingClientRect();
      const fx = (at.x - box.left) / box.width, fy = (at.y - box.top) / box.height;
      const inside = (rects: Rect[]) => rects.some(([x, y, w, h]) => fx >= x && fx <= x + w && fy >= y - 0.002 && fy <= y + h + 0.002);
      const hit = annsView.find((a) => a.page === +node.dataset.page! && inside(a.rects));
      setEditing(hit ? { id: hit.id, x: at.x, y: at.y + 10 } : null);
      const mark = !hit && showGuide ? [...anchors].find(([, v]) => v.page === +node.dataset.page! && inside(v.rects)) : undefined;
      setGuideOpen(mark ? { key: mark[0], x: at.x, y: at.y + 10 } : null);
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
    const { x, y } = pending;
    setPending(null);
    if (withNote && first) setEditing({ id: first.id, x, y });
  };

  if (!paper && isOpenId(id) && remote === undefined) return <Notice title="Opening the book…" sub="Looking it up in the open-book index." />;
  if (!paper) {
    return (
      <div style={{ padding: 40 }}>
        <p>That paper isn't in the catalog.</p>
        <button style={secondaryBtn} onClick={() => navigate('/discover')}>Back to Discover</button>
      </div>
    );
  }

  const editingAnn = editing ? anns.find((a) => a.id === editing.id) : undefined;
  const byPage = new Map<number, Annotation[]>();
  for (const a of annsView) byPage.set(a.page, [...(byPage.get(a.page) ?? []), a]);
  const quoteAnns = new Map<number, { key: string; quote: string }[]>();
  for (const a of anns) if (!a.rects.length) quoteAnns.set(a.page, [...(quoteAnns.get(a.page) ?? []), { key: `a:${a.id}`, quote: a.text.slice(0, 300) }]);

  return (
    <div style={{ height: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg)' }}>
      {/* toolbar */}
      <header style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 14px', borderBottom: '1px solid var(--line)', background: 'var(--surface)', flex: 'none' }}>
        <button aria-label="Back" onClick={() => goBack(navigate, `/c/${builtInFor(paper.collections[0])?.id ?? (isOpenId(paper.id) ? 'open-library' : 'systems-papers')}`)} style={iconBtn}><I.back size={18} /></button>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontFamily: 'var(--read)', fontSize: 16, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{paper.title}</div>
          <div style={{ fontSize: 11.5, color: 'var(--ink-3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{citeLine(paper)}</div>
        </div>
        {load.kind === 'ready' && (
          <>
            <PageJump page={page} pages={pages} onJump={(n) => scrollToPage(n)} />
            <div className="paper-toolbar-extra" style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <button aria-label="Zoom out" title="Zoom out (-)" style={iconBtn} onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.1).toFixed(2)))}><I.minus size={16} /></button>
              <button title="Fit width (0)" style={{ ...iconBtn, width: 'auto', padding: '0 6px', fontSize: 12, fontFamily: 'var(--mono)' }} onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
              <button aria-label="Zoom in" title="Zoom in (+)" style={iconBtn} onClick={() => setZoom((z) => Math.min(3, +(z + 0.1).toFixed(2)))}><I.plus size={16} /></button>
            </div>
            <button aria-label="Reading options" title="Reading options: text size, font, theme and more" aria-expanded={sheet} onClick={() => setSheet((v) => !v)}
              style={{ ...iconBtn, width: 'auto', padding: '0 9px', fontFamily: 'var(--read)', fontSize: 16, fontWeight: 600, color: sheet ? 'var(--accent)' : 'var(--ink-2)' }}>Aa</button>
            <button className="paper-toolbar-extra" aria-label={view === 'text' ? 'Show the printed pages' : 'Show as text'} title={view === 'text' ? 'Printed pages' : 'Text view: reflowed for any screen'}
              onClick={() => { const at = page; setView(view === 'text' ? 'page' : 'text'); requestAnimationFrame(() => scrollToPage(at)); }}
              style={{ ...iconBtn, width: 'auto', gap: 5, padding: '0 9px', display: 'inline-flex', color: 'var(--ink-2)' }}>
              {view === 'text' ? <I.doc size={16} /> : <I.type size={16} />}<span style={{ fontSize: 12.5, fontWeight: 600 }}>{view === 'text' ? 'Page' : 'Text'}</span>
            </button>
            {marks.length > 0 && (
              <button className="paper-toolbar-extra" aria-label="Reading guide on the page" title="Show the reading guide's notes on the page" aria-pressed={showGuide} onClick={toggleGuide}
                style={{ ...iconBtn, width: 'auto', gap: 5, padding: '0 9px', display: 'inline-flex', color: showGuide ? 'var(--accent)' : 'var(--ink-2)' }}>
                <I.layers size={16} /><span className="paper-toolbar-extra" style={{ fontSize: 12.5, fontWeight: 600 }}>Guide</span>
              </button>
            )}
            <button className="paper-toolbar-extra" aria-label="Dark pages" title="Dark pages" aria-pressed={darkPages} style={{ ...iconBtn, color: darkPages ? 'var(--accent)' : 'var(--ink-2)' }} onClick={() => setDarkPages((d) => !d)}><I.moon size={17} /></button>
          </>
        )}
        <span className="paper-toolbar-extra"><AddToList compact item={{ ref: `paper:${paper.id}`, title: paper.title, by: paper.authors }} /></span>
        {paper.pdfSource && load.kind === 'ready' && !load.own && (
          <a className="paper-toolbar-extra" href={downloadAddress(paper)} download aria-label="Download PDF" title="Download the PDF"
            style={{ ...iconBtn, color: 'var(--ink-2)' }}><I.upload size={16} style={{ transform: 'rotate(180deg)' }} /></a>
        )}
        <button aria-label="Notes panel" title="Notes and highlights" aria-pressed={panel} onClick={() => setPanel((p) => !p)}
          style={{ ...iconBtn, width: 'auto', gap: 6, padding: '0 10px', color: panel ? 'var(--accent)' : 'var(--ink-2)', display: 'inline-flex' }}>
          <I.notes size={17} /> <span style={{ fontSize: 12.5, fontWeight: 600 }}>{anns.length}</span>
        </button>
      </header>

      <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
        <div ref={scroller} className="grove-scroll paper-scroller" onPointerUp={onPointerUp}
          style={{ flex: 1, overflow: 'auto', position: 'relative', touchAction: 'pan-x pan-y', background: view === 'text' && load.kind === 'ready' ? TEXT_THEMES[textPrefs.theme === 'app' && darkPages ? 'night' : textPrefs.theme].bg : 'var(--surface-2)' }}>
          {load.kind === 'loading' && <Notice title="Opening the paper…" sub="Fetching the PDF. Large papers can take a few seconds." />}
          {(load.kind === 'missing' || load.kind === 'error') && (
            <Fallback paper={paper} error={load.kind === 'error' ? load.message : null} own={null}
              onFile={async (f) => { await saveFile(paper.id, f); reopen(); }} />
          )}
          {load.kind === 'ready' && view === 'text' && (
            <TextView doc={load.doc} pages={load.sizes.length} marks={marks} anns={anns} showGuide={showGuide} dark={darkPages} prefs={textPrefs}
              flash={flash?.startsWith('g:') ? flash : flash ? flash : null}
              onGuide={(m, x, y) => { setPending(null); setEditing(null); setGuideOpen({ key: m.key, x, y }); }}
              onAnn={(a, x, y) => { setPending(null); setGuideOpen(null); setEditing({ id: a.id, x, y }); }}
              onViewPage={(n) => { setView('page'); requestAnimationFrame(() => requestAnimationFrame(() => scrollToPage(n))); }} />
          )}
          {load.kind === 'ready' && view === 'page' && (
            <div ref={pagesBox} style={{ padding: '18px 44px 80px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, minWidth: pageWidth + 88 }}>
              {load.sizes.map((size, i) => (
                <PdfPage key={i} doc={load.doc} n={i + 1} width={pageWidth} size={size} dark={darkPages}
                  anns={byPage.get(i + 1) ?? []} flash={flash} active={editing?.id ?? guideOpen?.key ?? null}
                  marks={marksByPage.get(i + 1) ?? []} quoteAnns={quoteAnns.get(i + 1) ?? []} anchors={anchors} showGuide={showGuide} onAnchors={onAnchors}
                  onMarker={(a, x, y) => { setPending(null); setGuideOpen(null); setEditing({ id: a.id, x, y }); }}
                  onGuideMarker={(m, x, y) => { setPending(null); setEditing(null); setGuideOpen({ key: m.key, x, y }); }} />
              ))}
            </div>
          )}
        </div>

        {panel && (
          <SidePanel paper={paper} anns={anns} state={state} own={load.kind === 'ready' ? load.own : null}
            tab={tab} onTab={setTab} guide={guideData} marks={marks} anchored={new Set(anchors.keys())} onJumpMark={jumpToMark}
            onAsk={askAI} onLookup={(term, x, y) => setLookup({ term, x, y, paperId: paper.id, hint: 'computing' })} askSeed={askSeed} page={page} paperText={paperText} paperPdf={paperPdf} guideSummary={guideSummary} onSaveNote={appendNote}
            ready={load.kind === 'ready'}
            onJump={jumpTo} onClose={() => setPanel(false)}
            onEdit={(a, x, y) => setEditing({ id: a.id, x, y })}
            onRemoveOwn={async () => { await removeFile(paper.id); reopen(); }}
            onOwnFile={async (f) => { await saveFile(paper.id, f); reopen(); }} />
        )}
      </div>

      {sheet && load.kind === 'ready' && (
        <ReadingSheet prefs={textPrefs} onPrefs={setTextPrefs} onClose={() => setSheet(false)}
          actions={{
            view, onView: (v) => { const at = page; setView(v); requestAnimationFrame(() => scrollToPage(at)); },
            zoom, onZoom: setZoom, darkPages, onDarkPages: setDarkPages,
            hasGuide: marks.length > 0, showGuide, onShowGuide: toggleGuide,
            onPanel: (t) => { setTab(t); setPanel(true); setSheet(false); },
            highlights: anns.length,
            downloadHref: paper.pdfSource && !load.own ? downloadAddress(paper) : undefined,
            collect: <AddToList compact item={{ ref: `paper:${paper.id}`, title: paper.title, by: paper.authors }} />,
          }} />
      )}
      {lookup && <LookupCard req={lookup} onClose={() => setLookup(null)} onAskAI={(q) => askAI(q, 'low')} />}
      {pending && <NewHighlight at={pending} onPick={create} onCancel={() => setPending(null)}
        onLookup={() => {
          const text = pending.parts.map((p) => p.text).join(' ');
          window.getSelection()?.removeAllRanges();
          setLookup({ term: text, x: pending.x, y: pending.y, paperId: paper.guide ? paper.id : undefined, hint: paper.kind === 'book' && !paper.collections.length ? '' : 'computing' });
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
        return m ? <GuidePopover mark={m} at={guideOpen} onClose={() => setGuideOpen(null)}
          onKeep={async () => {
            const at = anchors.get(m.key);
            if (at) await addAnnotation({ paperId: paper.id, page: at.page, rects: at.rects, text: m.quote, tag: m.kind === 'limitation' ? 'doubt' : 'key', note: m.note });
            setGuideOpen(null);
          }}
          onAsk={() => { setGuideOpen(null); askAI(`On page ${m.page}, the reading guide notes this passage: "${m.quote}"\n\nGuide note: ${m.note}\n\nExplain this in more depth, with the reasoning from the paper.`); }} /> : null;
      })()}
      {editing && editingAnn && <EditHighlight ann={editingAnn} at={editing} onClose={() => setEditing(null)} />}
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
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (!range.intersectsNode(node)) continue;
    const value = node.nodeValue ?? '';
    const from = node === range.startContainer ? range.startOffset : 0;
    const to = node === range.endContainer ? range.endOffset : value.length;
    const piece = value.slice(from, to);
    if (!piece) continue;
    if (/\w-$/.test(out) && /^[a-z]/.test(piece)) out = out.slice(0, -1) + piece;
    else out += (out && !/\s$/.test(out) && !/^\s/.test(piece) ? ' ' : '') + piece;
  }
  return out.replace(/\s+/g, ' ').trim();
}

function PdfPage({ doc, n, width, size, dark, anns, flash, active, onMarker, marks, quoteAnns, anchors, showGuide, onAnchors, onGuideMarker }: {
  doc: PDFDocumentProxy; n: number; width: number; size: { w: number; h: number }; dark: boolean;
  anns: Annotation[]; flash: string | null; active: string | null; onMarker: (a: Annotation, x: number, y: number) => void;
  marks: GuideMark[]; quoteAnns: { key: string; quote: string }[]; anchors: Anchors; showGuide: boolean; onAnchors: (page: number, found: Map<string, Rect[]>) => void;
  onGuideMarker: (m: GuideMark, x: number, y: number) => void;
}) {
  const marksRef = useRef<{ key: string; quote: string }[]>([...marks, ...quoteAnns]);
  const anchorsRef = useRef(onAnchors);
  useEffect(() => { marksRef.current = [...marks, ...quoteAnns]; anchorsRef.current = onAnchors; });
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const text = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const height = Math.round((width * size.h) / size.w);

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
      c.width = Math.floor(viewport.width * dpr);
      c.height = Math.floor(viewport.height * dpr);
      task = page.render({ canvas: c, viewport, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
      const container = text.current;
      container.replaceChildren();
      container.style.setProperty('--total-scale-factor', String(viewport.scale));
      layer = new pdfjs.TextLayer({ textContentSource: page.streamTextContent(), container, viewport });
      try {
        await Promise.all([task.promise, layer.render()]);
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

  return (
    <div ref={box} data-page={n} style={{ position: 'relative', width, height, flex: 'none', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,0.12), 0 8px 24px -12px rgba(0,0,0,0.25)', borderRadius: 2 }}>
      {near && <canvas ref={canvas} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', filter: dark ? 'invert(0.9) hue-rotate(180deg)' : undefined }} />}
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
      {anns.filter((a) => a.note.trim() && a.rects.length).map((a) => (
        <button key={a.id} data-popover title={a.note} aria-label="Open note"
          onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onMarker(a, r.left, r.bottom + 6); }}
          style={{ position: 'absolute', left: 'calc(100% + 8px)', top: `calc(${a.rects[0][1] * 100}% - 2px)`, width: 24, height: 24, borderRadius: 7, border: 'none', display: 'grid', placeItems: 'center', background: 'var(--surface)', color: PAPER_TAGS[a.tag].color, boxShadow: '0 1px 4px rgba(0,0,0,0.18)', padding: 0 }}>
          <I.note size={14} />
        </button>
      ))}
      {showGuide && marks.map((m) => {
        const r = anchors.get(m.key)?.rects[0];
        if (!r) return null;
        return (
          <button key={`gm${m.key}`} data-popover title={`${GUIDE_KINDS[m.kind].label}: ${m.note}`} aria-label={`Guide note: ${GUIDE_KINDS[m.kind].label}`}
            onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); onGuideMarker(m, b.right + 160, b.bottom + 6); }}
            style={{ position: 'absolute', right: 'calc(100% + 8px)', top: `calc(${r[1] * 100}% + 1px)`, width: 18, height: 18, borderRadius: 9, border: 'none', padding: 0, display: 'grid', placeItems: 'center', background: 'var(--surface)', boxShadow: '0 1px 3px rgba(0,0,0,0.18)' }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: GUIDE_KINDS[m.kind].color }} />
          </button>
        );
      })}
      <div style={{ position: 'absolute', right: 'calc(100% + 10px)', top: 4, fontSize: 10.5, color: 'var(--ink-3)', fontFamily: 'var(--mono)' }}>{n}</div>
    </div>
  );
}

function PageJump({ page, pages, onJump }: { page: number; pages: number; onJump: (n: number) => void }) {
  const [v, setV] = useState('');
  return (
    <form onSubmit={(e) => { e.preventDefault(); const n = Math.max(1, Math.min(pages, +v || page)); onJump(n); setV(''); }}
      style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12.5, color: 'var(--ink-3)' }}>
      <input aria-label="Page" value={v} placeholder={String(page)} onChange={(e) => setV(e.target.value.replace(/\D/g, ''))}
        style={{ ...fieldStyle, width: 44, padding: '4px 6px', fontSize: 12.5, textAlign: 'center' }} />
      / {pages}
    </form>
  );
}

const popoverStyle = (x: number, y: number, w: number): CSSProperties => ({
  position: 'fixed', left: Math.max(8, Math.min(x - w / 2, window.innerWidth - w - 8)), top: Math.min(y + 8, window.innerHeight - 220), width: w, zIndex: 70,
  background: 'var(--surface)', border: '1px solid var(--line-2)', borderRadius: 12, boxShadow: '0 16px 40px -14px rgba(0,0,0,0.45)', padding: 8,
  animation: 'groveScaleIn .15s both',
});

function NewHighlight({ at, onPick, onCancel, onAsk, onLookup }: { at: Pending; onPick: (t: PaperTag, note?: boolean) => void; onCancel: () => void; onAsk: () => void; onLookup: () => void }) {
  const short = at.parts.map((p) => p.text).join(' ').split(/\s+/).length <= 6;
  return (
    <div data-popover role="dialog" aria-label="Highlight selection" style={{ ...popoverStyle(at.x, at.y, 300), display: 'flex', flexWrap: 'wrap', gap: 4 }}
      onPointerDown={(e) => e.preventDefault()}>
      {TAGS.map((t) => (
        <button key={t} onClick={() => onPick(t)} style={tagBtn}>
          <span style={{ width: 10, height: 10, borderRadius: 5, background: PAPER_TAGS[t].color }} />{PAPER_TAGS[t].label}
        </button>
      ))}
      <button onClick={() => onPick('key', true)} style={{ ...tagBtn, color: 'var(--accent)' }}><I.note size={14} />Add note</button>
      <button onClick={onAsk} style={{ ...tagBtn, color: 'var(--accent)' }}><I.ask size={14} />Ask AI</button>
      {short && <button onClick={onLookup} style={{ ...tagBtn, color: 'var(--accent)' }}><I.search size={14} />Look up</button>}
      <button onClick={onCancel} aria-label="Cancel" style={{ ...tagBtn, marginLeft: 'auto' }}><I.close size={14} /></button>
    </div>
  );
}

function EditHighlight({ ann, at, onClose }: { ann: Annotation; at: Editing; onClose: () => void }) {
  const [note, setNote] = useState(ann.note);
  const saved = useRef(ann.note);
  useEffect(() => () => { if (note !== saved.current) updateAnnotation(ann.id, { note }); });
  const save = () => { if (note !== saved.current) { saved.current = note; updateAnnotation(ann.id, { note }); } };
  return (
    <div data-popover role="dialog" aria-label="Edit highlight" style={popoverStyle(at.x, at.y, 330)}>
      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 8 }}>
        {TAGS.map((t) => (
          <button key={t} onClick={() => updateAnnotation(ann.id, { tag: t })} aria-pressed={ann.tag === t}
            style={{ ...tagBtn, background: ann.tag === t ? 'var(--surface-2)' : 'transparent', fontWeight: ann.tag === t ? 600 : 500 }}>
            <span style={{ width: 10, height: 10, borderRadius: 5, background: PAPER_TAGS[t].color }} />{PAPER_TAGS[t].label}
          </button>
        ))}
      </div>
      <div style={{ fontFamily: 'var(--read)', fontSize: 13.5, color: 'var(--ink-2)', maxHeight: 72, overflow: 'auto', padding: '0 4px 8px', lineHeight: 1.4 }}>"{ann.text}"</div>
      <textarea autoFocus aria-label="Note" value={note} placeholder="Your note on this passage…" rows={4}
        onChange={(e) => setNote(e.target.value)} onBlur={save}
        style={{ ...fieldStyle, fontSize: 13.5, resize: 'vertical', lineHeight: 1.45 }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8 }}>
        <button style={{ ...linkBtn, color: 'var(--ink-3)' }} onClick={() => { deleteAnnotation(ann.id); onClose(); }}><I.trash size={14} />Delete</button>
        <button style={{ ...primaryBtn, padding: '7px 14px', fontSize: 13 }} onClick={() => { save(); onClose(); }}>Done</button>
      </div>
    </div>
  );
}

function GuidePopover({ mark, at, onClose, onKeep, onAsk }: { mark: GuideMark; at: { x: number; y: number }; onClose: () => void; onKeep: () => void; onAsk: () => void }) {
  const kind = GUIDE_KINDS[mark.kind];
  return (
    <div data-popover role="dialog" aria-label="Reading guide note" style={popoverStyle(at.x, at.y, 340)}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--ink-3)', padding: '2px 4px 6px' }}>
        <span style={{ width: 9, height: 9, borderRadius: 5, background: kind.color }} />
        <b style={{ color: kind.color }}>{kind.label}</b> · {mark.section}
        <button aria-label="Close" onClick={onClose} style={{ ...iconBtn, width: 24, height: 24, marginLeft: 'auto' }}><I.close size={13} /></button>
      </div>
      <div style={{ fontSize: 13.5, lineHeight: 1.55, padding: '0 4px', maxHeight: 220, overflow: 'auto' }}>{mark.note}</div>
      {mark.refs?.length ? <div style={{ padding: '0 4px' }}><Refs ids={mark.refs} /></div> : null}
      <div style={{ display: 'flex', gap: 6, marginTop: 10, flexWrap: 'wrap' }}>
        <button style={{ ...tagBtn, background: 'var(--surface-2)' }} onClick={onKeep}><I.highlight size={14} />Keep as my highlight</button>
        <button style={{ ...tagBtn, background: 'var(--surface-2)', color: 'var(--accent)' }} onClick={onAsk}><I.ask size={14} />Ask AI to go deeper</button>
      </div>
    </div>
  );
}

function SidePanel({ paper, anns, state, own, onJump, onEdit, onClose, onRemoveOwn, onOwnFile, tab, onTab, guide, marks, anchored, onJumpMark, onAsk, onLookup, askSeed, page, paperText, paperPdf, guideSummary, onSaveNote, ready }: {
  paper: Paper; anns: Annotation[]; state?: PaperState; own: string | null;
  onJump: (a: Annotation) => void; onEdit: (a: Annotation, x: number, y: number) => void; onClose: () => void;
  onRemoveOwn: () => void; onOwnFile: (f: File) => void;
  tab: PanelTab; onTab: (t: PanelTab) => void;
  guide: Guide | null | undefined; marks: GuideMark[]; anchored: Set<string>; onJumpMark: (m: GuideMark) => void;
  onAsk: (q: string) => void; onLookup: (term: string, x: number, y: number) => void; askSeed: AskSeed | null; page: number; paperText: () => Promise<string>; paperPdf: () => Promise<string | null>; guideSummary: string;
  onSaveNote: (text: string) => Promise<void>; ready: boolean;
}) {
  const tabs: [PanelTab, string][] = [['guide', 'Guide'], ['marks', `Highlights ${anns.length}`], ['ask', 'Ask AI'], ['paper', 'Notes']];
  return (
    <aside className="grove-scroll paper-panel" style={{ width: 380, flex: 'none', borderLeft: '1px solid var(--line)', background: 'var(--surface)', overflowY: 'auto', display: 'flex', flexDirection: 'column' }}>
      <div role="tablist" style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '10px 10px', borderBottom: '1px solid var(--line)', position: 'sticky', top: 0, background: 'var(--surface)', zIndex: 2 }}>
        {tabs.map(([t, label]) => (
          <button key={t} role="tab" aria-selected={tab === t} style={{ ...chip(tab === t), padding: '6px 10px', fontSize: 12.5 }} onClick={() => onTab(t)}>{label}</button>
        ))}
        <button aria-label="Close panel" style={{ ...iconBtn, marginLeft: 'auto' }} onClick={onClose}><I.close size={16} /></button>
      </div>
      {tab === 'guide' && <GuidePanel paper={paper} guide={guide} marks={marks} anchored={anchored} onJump={onJumpMark} onAsk={onAsk} onLookup={onLookup} />}
      {tab === 'marks' && <MarksTab anns={anns} onJump={onJump} onEdit={onEdit} />}
      {tab === 'ask' && (ready
        ? <AskPanel paper={paper} page={page} seed={askSeed} paperText={paperText} paperPdf={paperPdf} guideSummary={guideSummary} onSaveNote={onSaveNote} />
        : <p style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.55, margin: 16 }}>The AI reads the open PDF, so it is available once the paper has loaded (or after you open your own copy).</p>)}
      {tab === 'paper' && <NotesTab paper={paper} anns={anns} state={state} own={own} onRemoveOwn={onRemoveOwn} onOwnFile={onOwnFile} />}
    </aside>
  );
}

function MarksTab({ anns, onJump, onEdit }: { anns: Annotation[]; onJump: (a: Annotation) => void; onEdit: (a: Annotation, x: number, y: number) => void }) {
  const [filter, setFilter] = useState<PaperTag | ''>('');
  const shown = filter ? anns.filter((a) => a.tag === filter) : anns;
  return (
    <div style={{ padding: 12 }}>
      {anns.length > 0 && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 10 }}>
          <button style={{ ...tagBtn, background: !filter ? 'var(--surface-2)' : 'transparent' }} onClick={() => setFilter('')}>All</button>
          {TAGS.map((t) => (
            <button key={t} style={{ ...tagBtn, background: filter === t ? 'var(--surface-2)' : 'transparent' }} onClick={() => setFilter(filter === t ? '' : t)}>
              <span style={{ width: 9, height: 9, borderRadius: 5, background: PAPER_TAGS[t].color }} />{anns.filter((a) => a.tag === t).length}
            </button>
          ))}
        </div>
      )}
      {anns.length === 0 && (
        <p style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.55, margin: '6px 4px' }}>
          Select text on a page to highlight it as a key point, a question, an idea or a doubt, and add a note. You can also keep any of the guide's notes as your own. Your highlights stay on this device.
        </p>
      )}
      {shown.map((a) => (
        <div key={a.id} className="row-hover" style={{ padding: '9px 10px', borderRadius: 10, cursor: 'pointer', marginBottom: 2 }} onClick={() => onJump(a)}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--ink-3)', marginBottom: 4 }}>
            <span style={{ width: 9, height: 9, borderRadius: 5, background: PAPER_TAGS[a.tag].color }} />
            {PAPER_TAGS[a.tag].label} · p. {a.page}
            <button aria-label="Edit highlight" style={{ ...linkBtn, marginLeft: 'auto', fontSize: 12 }}
              onClick={(e) => { e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); onJump(a); onEdit(a, r.left - 160, r.bottom); }}>Edit</button>
          </div>
          <div style={{ fontFamily: 'var(--read)', fontSize: 14, lineHeight: 1.4, color: 'var(--ink)', display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{a.text}</div>
          {a.note.trim() && <div style={{ fontSize: 13, color: 'var(--ink-2)', marginTop: 5, lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>{a.note}</div>}
        </div>
      ))}
    </div>
  );
}

function NotesTab({ paper, anns, state, own, onRemoveOwn, onOwnFile }: {
  paper: Paper; anns: Annotation[]; state?: PaperState; own: string | null; onRemoveOwn: () => void; onOwnFile: (f: File) => void;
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

  return (
    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <div className="eyebrow" style={{ fontSize: 10, marginBottom: 6 }}>{topicLabel(paper.topicId)}</div>
        <div style={{ fontFamily: 'var(--read)', fontSize: 18, lineHeight: 1.3 }}>{paper.title}</div>
        <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 4 }}>{citeLine(paper)}</div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
        {paper.critique && <a href={paper.critique} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)', fontWeight: 600 }}>Read the critique in the interview library ↗</a>}
        {paper.landing && <a href={paper.landing} target="_blank" rel="noreferrer" style={{ color: 'var(--ink-2)' }}>Paper page ↗</a>}
        {paper.pdfSource && <a href={paper.pdfSource} target="_blank" rel="noreferrer" style={{ color: 'var(--ink-2)' }}>Original PDF ↗</a>}
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--ink-2)' }}>
        Status
        <select value={state?.status ?? ''} onChange={(e) => setStatus(paper.id, (e.target.value || null) as PaperStatus | null)}
          style={{ ...fieldStyle, width: 'auto', padding: '5px 8px', fontSize: 13 }}>
          <option value="">Not saved</option>
          {(Object.keys(STATUS_LABEL) as PaperStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        {state?.minutes ? <span style={{ color: 'var(--ink-3)', fontSize: 12 }}>{Math.round(state.minutes)} min</span> : null}
      </label>
      {paper.abstract && (
        <details>
          <summary style={{ fontSize: 13, fontWeight: 600, cursor: 'pointer', color: 'var(--ink-2)' }}>Abstract</summary>
          <p style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--ink-2)', margin: '8px 0 0' }}>{paper.abstract}</p>
        </details>
      )}
      <div>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>My notes</div>
        <textarea aria-label="My notes on this paper" value={note ?? ''} onChange={(e) => setNote(e.target.value)} rows={10}
          placeholder="The problem, the key idea, what you doubt, what you would ask the authors…"
          style={{ ...fieldStyle, fontSize: 13.5, lineHeight: 1.5, resize: 'vertical' }} />
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button style={{ ...secondaryBtn, padding: '8px 12px', fontSize: 13 }} onClick={copy}><I.doc size={14} />{copied ? 'Copied' : 'Copy as Markdown'}</button>
        <button style={{ ...secondaryBtn, padding: '8px 12px', fontSize: 13 }} onClick={download}>Download .md</button>
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--ink-3)', lineHeight: 1.5, borderTop: '1px solid var(--line)', paddingTop: 12 }}>
        {own ? (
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

function Fallback({ paper, error, onFile }: { paper: Paper; error: string | null; own: string | null; onFile: (f: File) => void }) {
  const original = paper.pdfSource ?? paper.landing;
  return (
    <div style={{ maxWidth: 520, margin: '12vh auto', padding: 28, borderRadius: 18, background: 'var(--surface)', border: '1px solid var(--line)', textAlign: 'center' }}>
      <div style={{ fontFamily: 'var(--read)', fontSize: 21 }}>{error ? "This PDF wouldn't open here" : 'No open copy of this paper on file'}</div>
      <p style={{ fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.55 }}>
        {error
          ? 'The publisher may have moved it or blocked the download. Open it at the source, or open a copy from your device to read and annotate it here.'
          : 'Download it from the publisher (your library or employer may have access), then open the file here to read and annotate it. It stays on this device.'}
      </p>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 16 }}>
        {original && <a href={original} target="_blank" rel="noreferrer" style={{ ...secondaryBtn, textDecoration: 'none', fontSize: 13.5 }}>Open the original ↗</a>}
        <FilePick label="Open a PDF from this device" onFile={onFile} />
      </div>
      {paper.critique && <p style={{ fontSize: 13, marginTop: 18 }}><a href={paper.critique} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)' }}>Read the critique in the interview library ↗</a></p>}
    </div>
  );
}

function Notice({ title, sub }: { title: string; sub: string }) {
  return (
    <div style={{ maxWidth: 420, margin: '18vh auto', textAlign: 'center', color: 'var(--ink-2)' }}>
      <div style={{ fontFamily: 'var(--read)', fontSize: 20, color: 'var(--ink)', animation: 'groveShimmer 1.6s infinite' }}>{title}</div>
      <div style={{ fontSize: 13.5, marginTop: 8 }}>{sub}</div>
    </div>
  );
}

const iconBtn: CSSProperties = {
  width: 32, height: 32, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--ink-2)',
  display: 'grid', placeItems: 'center', padding: 0, flex: 'none',
};
const tagBtn: CSSProperties = {
  display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 9px', borderRadius: 8, border: 'none',
  background: 'transparent', color: 'var(--ink)', fontSize: 12.5, fontWeight: 500,
};
