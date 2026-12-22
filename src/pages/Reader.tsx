/** The reading environment — ported from design/grove-reader.jsx, backed by the API.
 *  Sentence-level highlights with tags + margin notes, chapter map, reading
 *  modes, AI thread digest, dictionary lookup, and reading-time logging.
 *
 *  Any screen can scroll or turn pages (laid out with CSS columns): by swipe, by tapping the sides, or with the
 *  keyboard. From 1100px up it becomes a desktop reader: a persistent contents sidebar, a running header and an
 *  optional two-page spread. The reader's place is a sentence, so it survives a change of font, size or layout. */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, serverMode } from '../lib/data';
import type { BookDetail, ChapterContent, Highlight } from '../lib/types';
import { Glyph, I } from '../components/icons';
import { useStore } from '../lib/store';
import { LookupCard, type LookupRequest } from '../components/LookupCard';
import { TranslateCard, type TranslateAsk } from '../components/Translate';
import { guessLanguage } from '../lib/dictionaries';
import type { AiInit } from '../components/AICompanion';
import { LINE_BREAK } from '../lib/text-import';
import { FONTS, PHONE_MARGIN, loadPrefs, savePrefs, themeVars, type ReadingPrefs } from '../lib/reading-prefs';
import { ReadingOptions } from '../components/ReadingOptions';
import { tapZone, useSwipe } from '../hooks/useSwipe';
import { useKeepAwake, usePageColour, useReadingMinutes } from '../hooks/useReadingSession';
import { covering, hlRange, isPartial, overlapping, pieces, planApply, rangeText, snapToWords, type TextRange } from '../lib/highlight-ranges';

/** Part of one sentence in the current selection: character offsets into the sentence's text. */
interface SelSeg extends TextRange { p: number; s: number }

/**
 * Line length in characters. The column is sized in ems of the text from the font's measured average
 * character width, so it stays near 65–75 characters at every type size and in every reading font
 * (a fixed rem width gave ~35 characters at 150% and ~80 at 80%).
 */
const MEASURE_CHARS: Record<ReadingPrefs['width'], number> = { narrow: 62, medium: 68, wide: 75 };
const MEASURE_SAMPLE = 'However little known the feelings or views of such a man may be on his first entering a neighbourhood, this truth is so well fixed in the minds of the surrounding families, that he is considered the rightful property of some one or other of their daughters.';
const POS_KEY = (bookId: string) => `grove:read-pos:${bookId}`;

/** Desktop reader from this width up. */
const WIDE_MIN = 1100;
const SIDEBAR_W = 288;
/** Paged mode: running header above the pages, folio line below, and the clickable side margins. */
const RUN_H = 40;
const FOOT_H = 46;
const SIDE_MARGIN = 72;

/** Where the reader left this book: the chapter, the sentence at the top of the page, and percent through (older saves). */
interface Place { ch: number; pct: number; ps?: string }
function loadPos(bookId: string, chapterNo: number): number | string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(POS_KEY(bookId)) ?? 'null') as Place | null;
    if (!saved || saved.ch !== chapterNo) return null;
    return saved.ps ?? (saved.pct > 0 ? saved.pct / 100 : null);
  } catch {
    return null;
  }
}
const TURN_HINT = 'grove:turn-hint';
/** Phones: room above the page for the chapter's name and below it for the page number, clear of the notch and home bar. */
const PHONE_TOP = 'calc(38px + env(safe-area-inset-top, 0px))';
const PHONE_FOOT = 'calc(34px + env(safe-area-inset-bottom, 0px))';
const TURN = 'transform 0.32s cubic-bezier(0.2,0.7,0.2,1)';
/** A line with nothing but asterisks, bullets or dashes. */
const isBreak = (sentences: string[]) => /^[\s*•·⁂✻–—-]{1,120}$/.test(sentences.join(''));

const subscribeResize = (cb: () => void) => {
  window.addEventListener('resize', cb);
  return () => window.removeEventListener('resize', cb);
};
const viewportSnapshot = () => `${window.innerWidth}x${window.innerHeight}`;
function useViewport() {
  const [w, h] = useSyncExternalStore(subscribeResize, viewportSnapshot, () => '390x844').split('x').map(Number);
  return { w, h };
}

const TAG_LIST: [string, string][] = [
  ['beautiful', 'Beautiful'],
  ['important', 'Important'],
  ['question', 'Question'],
  ['idea', 'Idea'],
];

export default function Reader({ openAI }: { openAI: (init?: AiInit) => void }) {
  const { bookId = '', chapterNo: chapterParam } = useParams();
  const navigate = useNavigate();
  const { settings, refreshLibrary } = useStore();

  const chapterNo = Number(chapterParam) || 1;
  const chapterKey = `${bookId}/${chapterNo}`;

  const [book, setBook] = useState<BookDetail | null>(null);
  // Loaded chapter, keyed so a stale chapter never shows while the next one loads.
  const [loaded, setLoaded] = useState<{ key: string; data: ChapterContent } | null>(null);
  const content = loaded?.key === chapterKey ? loaded.data : null;
  const [error, setError] = useState('');
  const [prefs, setPrefsState] = useState<ReadingPrefs>(loadPrefs);
  const setPrefs = (next: ReadingPrefs) => { setPrefsState(next); savePrefs(next); };
  const setPref = <K extends keyof ReadingPrefs>(key: K, value: ReadingPrefs[K]) => {
    setPrefsState((prev) => {
      const next = { ...prev, [key]: value };
      savePrefs(next);
      return next;
    });
  };
  const [digestKey, setDigestKey] = useState<string | null>(null);
  const digest = digestKey === chapterKey ? 'thread' : null;
  const [threadState, setThreadState] = useState<{ key: string; beats: string[]; summary: string } | null>(null);
  const thread = threadState?.key === chapterKey ? threadState : null;
  const [threadBusy, setThreadBusy] = useState(false);
  const [showChrome, setShowChrome] = useState(true);
  const [showType, setShowType] = useState(false);
  const [showTOC, setShowTOC] = useState(false);
  const [focusPara, setFocusPara] = useState(1);
  // The passage the popover acts on: a tapped sentence (whole), or the exact words of a drag or long-press
  // selection (`exact`). `wash` draws the pending words when no native selection shows them.
  const [sel, setSel] = useState<{ segs: SelSeg[]; bottom: number; exact: boolean; wash?: boolean } | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [noteFor, setNoteFor] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [toast, setToast] = useState<{ icon: string; msg: string } | null>(null);
  const [lookup, setLookup] = useState<LookupRequest | null>(null);
  const [translating, setTranslating] = useState<TranslateAsk | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);
  const flowRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLSpanElement>(null);
  const activeRowRef = useRef<HTMLButtonElement>(null);
  const tocActiveRef = useRef<HTMLButtonElement>(null);

  // Desktop layout.
  const vp = useViewport();
  const wide = vp.w >= WIDE_MIN;
  const sidebarOpen = wide && prefs.sidebar;
  const paged = prefs.layout !== 'scroll' && !digest;
  /** Without side margins to click, taps at the sides of the text turn the page; a long press selects. */
  const tapTurns = paged && !wide;
  const [headerH, setHeaderH] = useState(66);
  const [pastTitle, setPastTitle] = useState(false);
  // Percent through the chapter in scroll mode, and the page state in paged mode (both per chapter).
  const [scrollPct, setScrollPct] = useState({ key: '', pct: 0 });
  const [pageState, setPageState] = useState({ key: '', page: 0, count: 1 });
  const page = pageState.key === chapterKey ? pageState.page : 0;
  const pageCount = pageState.key === chapterKey ? pageState.count : 1;
  // Where the next laid-out chapter should open: a fraction (a restored position) or its last page.
  const [initialPos] = useState(() => loadPos(bookId, chapterNo));
  const pendingPos = useRef<number | string | null>(initialPos);
  /** The sentence at the top of the page ("paragraph-sentence"): what a change of layout, font or size returns to. */
  const anchor = useRef<string | null>(null);
  const place = useRef<Place>({ ch: chapterNo, pct: 0 });
  const scrollRaf = useRef(0);
  const wheelAt = useRef(0);
  /** Until when scrolling is the reader's own doing (a jump, a new layout), not the person's. */
  const quietUntil = useRef(0);
  const lastTop = useRef(0);
  const placeTimer = useRef<number | undefined>(undefined);

  useEffect(() => {
    api.fetchBook(bookId).then(setBook).catch((e) => setError(e.message));
  }, [bookId]);

  useEffect(() => {
    const key = `${bookId}/${chapterNo}`;
    api.fetchChapter(bookId, chapterNo).then((data) => setLoaded({ key, data })).catch((e) => setError(e.message));
    anchor.current = null;
    scrollRef.current?.scrollTo({ top: 0 });
    // Keep keyboard focus on the page (Space and PageDown scroll it), not on the contents row just clicked.
    if (window.innerWidth >= WIDE_MIN) scrollRef.current?.focus({ preventScroll: true });
  }, [bookId, chapterNo]);

  // Track reading progress: entering a chapter updates library state.
  useEffect(() => {
    if (!book) return;
    const total = book.chapters.length || 1;
    api
      .updateLibraryBook(bookId, {
        status: 'reading',
        currentChapter: chapterNo,
        progress: Math.min(1, (chapterNo - 1) / total),
      })
      .then(() => refreshLibrary())
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bookId, chapterNo, !!book]);

  useReadingMinutes(() => { api.logSession(bookId, 1).catch(() => {}); });
  useKeepAwake();
  usePageColour(prefs.theme, settings.theme);

  // Average character width of the reading font as loaded.
  const [charEm, setCharEm] = useState<{ font: ReadingPrefs['font']; em: number } | null>(null);
  useEffect(() => {
    let live = true;
    const font = prefs.font;
    const family = FONTS[font].family;
    const run = () => {
      const ctx = document.createElement('canvas').getContext('2d');
      if (!ctx || !live) return;
      ctx.font = `20px ${family}`;
      const em = ctx.measureText(MEASURE_SAMPLE).width / MEASURE_SAMPLE.length / 20;
      if (em > 0.25 && em < 0.75) setCharEm({ font, em });
    };
    (document.fonts ? document.fonts.load(`20px ${family}`) : Promise.resolve()).then(run, run);
    return () => { live = false; };
  }, [prefs.font]);

  // The top bar's height, for placing the sidebar, the running header and the pages under it.
  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setHeaderH(Math.round(el.getBoundingClientRect().height)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const readFont = FONTS[prefs.font];
  const fsize = prefs.size;
  const textPx = fsize * (wide ? 20 : 18);
  const measureEm = MEASURE_CHARS[prefs.width] * (charEm?.font === prefs.font ? charEm.em : readFont.charEm);
  const highlights = useMemo(() => content?.highlights ?? [], [content]);
  // The book's language for look-ups: what its source said, or a guess from this chapter for older imports.
  const bookLang = useMemo(() => book?.language
    ?? guessLanguage((content?.paragraphs ?? []).slice(0, 60).map((p) => p.sentences.join(' ')).join(' ')), [book, content]);

  // Highlights by sentence. One sentence can hold several partial highlights (they never overlap) or one whole one.
  const bySentence = useMemo(() => {
    const m = new Map<string, Highlight[]>();
    for (const h of highlights) {
      const k = `${h.paragraphIdx}-${h.sentenceIdx}`;
      m.set(k, [...(m.get(k) ?? []), h]);
    }
    return m;
  }, [highlights]);
  const hlsIn = useCallback((p: number, s: number) => bySentence.get(`${p}-${s}`) ?? [], [bySentence]);
  const sentenceAt = (p: number, s: number) => content?.paragraphs[p]?.sentences[s] ?? '';

  const setHighlights = (fn: (prev: Highlight[]) => Highlight[]) =>
    setLoaded((c) => (c ? { ...c, data: { ...c.data, highlights: fn(c.data.highlights) } } : c));

  const showToast = (icon: string, msg: string) => {
    setToast({ icon, msg });
    setTimeout(() => setToast((t) => (t && t.msg === msg ? null : t)), 2400);
  };

  /** The highlight that contains a whole selected stretch, if one does. */
  const coverOf = (seg: SelSeg) => covering(sentenceAt(seg.p, seg.s), hlsIn(seg.p, seg.s), seg);

  const removeHighlights = (gone: Highlight[]) => {
    if (!gone.length) return;
    const ids = new Set(gone.map((h) => h.id));
    setHighlights((prev) => prev.filter((h) => !ids.has(h.id)));
    for (const h of gone) api.deleteHighlight(h.id).catch(() => {});
  };

  /** Tags one selected stretch: retags the highlight it sits in, or makes a new one that absorbs any it overlaps. */
  const tagSeg = async (seg: SelSeg, tag: string): Promise<Highlight | undefined> => {
    if (!content) return;
    const text = sentenceAt(seg.p, seg.s);
    const plan = planApply(text, hlsIn(seg.p, seg.s), seg);
    if (plan.kind === 'retag') {
      if (plan.target.tag === tag) return plan.target;
      setHighlights((prev) => prev.map((h) => (h.id === plan.target.id ? { ...h, tag } : h)));
      api.patchHighlight(plan.target.id, { tag }).catch(() => {});
      return { ...plan.target, tag };
    }
    removeHighlights(plan.remove);
    const range = plan.range;
    const created = await api.createHighlight({
      bookId,
      chapterId: content.chapter.id,
      paragraphIdx: seg.p,
      sentenceIdx: seg.s,
      ...(range ? { start: range.start, end: range.end } : {}),
      tag,
      text: rangeText(text, range ?? { start: 0, end: text.length }),
      ...(plan.note ? { note: plan.note } : {}),
    });
    setHighlights((prev) => [...prev, created]);
    return created;
  };

  /** The native selection inside the reader, if there is one. */
  const readerSelection = () => {
    const ns = window.getSelection();
    const root = scrollRef.current;
    if (!ns || ns.isCollapsed || !ns.rangeCount || !root || !root.contains(ns.anchorNode)) return null;
    return ns;
  };
  const clearNativeSel = () => { readerSelection()?.removeAllRanges(); };

  // Until when (event time) a click is the tail of a drag selection, not a tap.
  const suppressUntil = useRef(0);

  const onSentenceTap = (p: number, s: number, e: React.MouseEvent) => {
    if (digest) return;
    const marked = (e.target as Element).closest?.('mark[data-hl]') || hlsIn(p, s).some((x) => !isPartial(x));
    // Turning pages by tap: only a highlight answers a tap itself; the page handles the rest (long-press selects).
    if (tapTurns && !marked) return;
    e.stopPropagation();
    // The click that ends a drag, or a tap while a long-press selection is still up, is not a tap on the sentence.
    if (e.timeStamp < suppressUntil.current || readerSelection()) return;
    setNoteOpen(false);
    setShowChrome(false);
    // A tap on a partial highlight opens that highlight.
    const mark = (e.target as Element).closest?.('mark[data-hl]') as HTMLElement | null;
    const h = mark && hlsIn(p, s).find((x) => x.id === mark.dataset.hl);
    if (mark && h) {
      const r = hlRange(h, sentenceAt(p, s).length);
      setSel({ segs: [{ p, s, ...r }], bottom: mark.getBoundingClientRect().bottom, exact: true, wash: true });
      return;
    }
    // A plain tap takes the whole sentence, as it always has.
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setSel({ segs: [{ p, s, start: 0, end: sentenceAt(p, s).length }], bottom: r.bottom, exact: false });
  };

  const closeSel = () => {
    if (sel?.exact) clearNativeSel();
    setSel(null);
    setNoteOpen(false);
    setNoteDraft('');
    setNoteFor(null);
  };

  /** The selected words, sentence by sentence. */
  const selText = () =>
    (sel?.segs ?? []).map((g) => rangeText(sentenceAt(g.p, g.s), g)).filter(Boolean).join(' ');

  /** Applies a tag across the whole selection; if every part already
      carries it, removes it from all (same toggle semantics as single tap). */
  const applyTagToSel = async (tag: string) => {
    if (!sel) return;
    // The new marks replace the selected text nodes: drop the native selection and show the wash instead.
    clearNativeSel();
    setSel((cur) => (cur ? { ...cur, wash: true } : cur));
    const allSame = sel.segs.length > 0 && sel.segs.every((g) => coverOf(g)?.tag === tag);
    if (allSame) {
      removeHighlights(sel.segs.flatMap((g) => overlapping(sentenceAt(g.p, g.s), hlsIn(g.p, g.s), g)));
      return;
    }
    for (const g of sel.segs) await tagSeg(g, tag);
  };

  /** Highlights the parts of the selection that are not highlighted yet (keeping the tag of any they join). */
  const ensureHighlighted = async (): Promise<Highlight | undefined> => {
    if (!sel) return;
    let first: Highlight | undefined;
    for (const g of sel.segs) {
      let h = coverOf(g);
      if (!h) {
        if (sel.exact) clearNativeSel();
        const joins = overlapping(sentenceAt(g.p, g.s), hlsIn(g.p, g.s), g)[0];
        h = await tagSeg(g, joins?.tag ?? 'idea');
      }
      first ??= h;
    }
    return first;
  };

  /** Drag and long-press selections keep exactly the selected words: map the native range onto sentence offsets. */
  const selectionFromNative = (): { segs: SelSeg[]; bottom: number } | null => {
    const ns = readerSelection();
    const root = scrollRef.current;
    if (!ns || !root || !content) return null;
    const range = ns.getRangeAt(0);
    const spans = [...root.querySelectorAll<HTMLElement>('[data-ps]')].filter((el) => range.intersectsNode(el));
    const segs: SelSeg[] = [];
    spans.forEach((el, i) => {
      const [p, s] = (el.dataset.ps ?? '').split('-').map(Number);
      const text = sentenceAt(p, s);
      const box = el.querySelector<HTMLElement>('[data-st]');
      if (!text || !box) return;
      const start = i === 0 ? pointOffset(box, range.startContainer, range.startOffset) : 0;
      const end = i === spans.length - 1 ? pointOffset(box, range.endContainer, range.endOffset) : text.length;
      const r = snapToWords(text, start, end);
      if (r) segs.push({ p, s, ...r });
    });
    if (!segs.length) return null;
    return { segs, bottom: range.getBoundingClientRect().bottom };
  };

  const onTextSelectEnd = (e?: React.SyntheticEvent) => {
    if (digest || noteOpen) return;
    if (e && (e.target as Element).closest?.('[data-sel-popover]')) return;
    const picked = selectionFromNative();
    if (!picked) return;
    // The click that follows this mouseup must not count as a tap on a sentence or the page.
    if (e) suppressUntil.current = e.timeStamp + 600;
    // The native selection stays on screen (it is drawn in the highlight wash) until the popover acts or closes.
    setSel((cur) =>
      cur && cur.exact && !cur.wash && JSON.stringify(cur.segs) === JSON.stringify(picked.segs) ? cur : { ...picked, exact: true },
    );
    setNoteOpen(false);
    setShowChrome(false);
  };

  // Touch screens select with a long press and drag handles, without a mouseup on the text: watch the selection
  // and open the popover once it has settled (the paper reader does the same).
  const onSelectionSettled = () => {
    if (readerSelection()) { onTextSelectEnd(); return; }
    // The selection was dismissed (a tap elsewhere): a popover that only had it to show its words goes too.
    if (sel?.exact && !sel.wash && !noteOpen) setSel(null);
  };
  const selectEndRef = useRef(onSelectionSettled);
  useEffect(() => { selectEndRef.current = onSelectionSettled; });
  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    let t: number | undefined;
    const onChange = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => selectEndRef.current(), 450);
    };
    document.addEventListener('selectionchange', onChange);
    return () => { document.removeEventListener('selectionchange', onChange); window.clearTimeout(t); };
  }, []);

  const startNote = async () => {
    if (!sel) return;
    const h = await ensureHighlighted();
    if (!h) return;
    setNoteFor(h.id);
    setNoteDraft(h.note ?? '');
    setNoteOpen(true);
  };

  const saveNote = async () => {
    if (!sel) return;
    const id = noteFor;
    if (id) {
      setHighlights((prev) => prev.map((x) => (x.id === id ? { ...x, note: noteDraft } : x)));
      api.patchHighlight(id, { note: noteDraft }).catch(() => {});
    }
    closeSel();
    showToast('note', 'Margin note saved');
  };

  const makeCard = async () => {
    if (!sel || !content) return;
    const sentence = selText();
    await ensureHighlighted();
    const words = sentence.split(' ');
    const front =
      words.length > 8
        ? `Complete the passage from ${book?.title}: “${words.slice(0, Math.ceil(words.length / 2)).join(' ')}…”`
        : `Recall this passage from ${book?.title} (${content.chapter.title}).`;
    await api.createCard({
      bookId,
      front,
      back: sentence,
      source: sentence,
      chapterTitle: content.chapter.title,
    });
    showToast('cards', 'Card added to your deck');
    closeSel();
  };

  const doLookup = () => {
    if (!sel || !content) return;
    const sentence = selText();
    // A few selected words are looked up as they are; otherwise the longest uncommon word.
    const picked = sel.exact ? sentence.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '') : '';
    const common = new Set('the a an and or but of to in on at for with as is are was were be been being i we you he she it they them this that these those not no so if then than when while which who whom whose our your their his her its my me us do did does have has had will would could should may might must can'.split(' '));
    const words = (sentence.toLowerCase().match(/\p{L}+/gu) || []).filter((w) => !common.has(w));
    const term = picked && picked.split(/\s+/).length <= 5 ? picked : words.sort((a, b) => b.length - a.length)[0];
    const y = sel.bottom;
    closeSel();
    if (term) setLookup({ term, x: window.innerWidth / 2, y: Math.min(y, window.innerHeight - 300), lang: bookLang });
  };

  const doTranslate = () => {
    if (!sel) return;
    setTranslating({ text: selText(), x: window.innerWidth / 2, y: sel.bottom, lang: bookLang, title: book?.title });
    closeSel();
  };

  const openThread = async () => {
    setDigestKey(chapterKey);
    setShowType(false);
    setShowTOC(false);
    if (thread || threadBusy) return;
    setThreadBusy(true);
    try {
      setThreadState({ key: chapterKey, ...(await api.aiThread(bookId, chapterNo)) });
    } catch (err) {
      showToast('sparkle', (err as Error).message);
      setDigestKey(null);
    } finally {
      setThreadBusy(false);
    }
  };

  const chapters = useMemo(() => book?.chapters ?? [], [book]);
  const chapterIndex = chapters.findIndex((c) => c.no === chapterNo);
  const nextChapter = chapterIndex >= 0 ? chapters[chapterIndex + 1] : undefined;
  const prevChapter = chapterIndex > 0 ? chapters[chapterIndex - 1] : undefined;

  const finishBook = async () => {
    await api.updateLibraryBook(bookId, { status: 'finished', progress: 1 });
    refreshLibrary();
    navigate(`/book/${bookId}`);
  };

  /** Opens another chapter; going back a page from a chapter's first page lands on the previous one's last. */
  const goChapter = (no: number, at: 'start' | 'end' = 'start') => {
    pendingPos.current = at === 'end' ? 'end' : null;
    closeSel();
    navigate(`/read/${bookId}/${no}`);
  };

  // ── Paged mode geometry ──
  const geom = useMemo(() => {
    if (!paged) return null;
    const left = sidebarOpen ? SIDEBAR_W : 0;
    // Phones on their side keep the text clear of the notch.
    const side = wide ? SIDE_MARGIN : vp.w > vp.h && vp.h < 500 ? 56 : vp.w > 640 ? 56 : PHONE_MARGIN[prefs.width];
    const avail = vp.w - left - 2 * side;
    const measurePx = measureEm * textPx;
    const gap = Math.round(Math.max(48, textPx * 3));
    let cols = prefs.layout === 'spread' && wide ? 2 : 1;
    let colW = Math.min(measurePx, (avail - gap * (cols - 1)) / cols);
    // A spread whose pages would fall under ~45 characters reads worse than one good page.
    if (cols === 2 && colW < 21 * textPx) { cols = 1; colW = Math.min(measurePx, avail); }
    colW = Math.floor(colW);
    const pageW = cols * colW + (cols - 1) * gap;
    return {
      cols, colW, gap, pageW, left, x: Math.round(left + (vp.w - left - pageW) / 2),
      // On phones the bars lie over the page, so showing them never lays the text out again.
      top: wide ? `${headerH + RUN_H}px` : PHONE_TOP, foot: wide ? `${FOOT_H}px` : PHONE_FOOT,
    };
  }, [paged, wide, sidebarOpen, vp.w, vp.h, measureEm, textPx, prefs.layout, prefs.width, headerH]);
  const step = geom ? geom.pageW + geom.gap : 0;

  /** Notes the sentence at the top of what is on screen, and saves the place. */
  const keepPlace = useCallback((pageNo?: number) => {
    const root = scrollRef.current;
    if (!root) return;
    const flow = flowRef.current;
    let first: string | null = null;
    if (flow && pageNo !== undefined) {
      const x0 = flow.getBoundingClientRect().left;
      // The first sentence that starts on this page, or the one running through it.
      for (const el of flow.querySelectorAll<HTMLElement>('[data-ps]')) {
        const rects = el.getClientRects();
        if (!rects.length) continue;
        const from = Math.floor((rects[0].left - x0 + 1) / step);
        if (from === pageNo) { first = el.dataset.ps!; break; }
        if (from > pageNo) break;
        first = el.dataset.ps!;
      }
    } else if (!flow) {
      const line = root.getBoundingClientRect().top + 60;
      for (const el of root.querySelectorAll<HTMLElement>('[data-ps]')) {
        // The first sentence that starts on screen, or the one filling it.
        const from = el.getClientRects()[0]?.top ?? 0;
        if (from >= line - 4) { if (!first || from < line + root.clientHeight * 0.7) first = el.dataset.ps!; break; }
        first = el.dataset.ps!;
      }
      // At the very start, stay there: the title belongs to the page.
      if (root.scrollTop < 40) first = null;
    }
    anchor.current = pageNo === 0 ? null : first;
    if (first && prefs.dim) setFocusPara(Number(first.split('-')[0]));
    place.current = { ...place.current, ps: anchor.current ?? undefined };
    try { localStorage.setItem(POS_KEY(bookId), JSON.stringify(place.current)); } catch { /* storage full or blocked */ }
  }, [bookId, step, prefs.dim]);

  // Count pages once the chapter is laid out (and again when fonts arrive or the layout changes), staying at the
  // sentence that was at the top.
  useEffect(() => {
    if (!geom || !content) return;
    const key = chapterKey;
    const measure = () => {
      const flow = flowRef.current;
      const end = endRef.current;
      if (!flow || !end) return;
      const x0 = flow.getBoundingClientRect().left;
      const pageOf = (el: Element) => Math.max(0, Math.floor(((el.getClientRects()[0]?.left ?? x0) - x0 + 1) / (geom.pageW + geom.gap)));
      const count = pageOf(end) + 1;
      const want = pendingPos.current;
      pendingPos.current = null;
      if (typeof want === 'string' && want !== 'end') anchor.current = want;
      const at = anchor.current && flow.querySelector(`[data-ps="${CSS.escape(anchor.current)}"]`);
      let p = at ? pageOf(at) : 0;
      if (want === 'end') p = count - 1;
      else if (typeof want === 'number') p = Math.round(want * (count - 1));
      p = Math.min(Math.max(0, p), count - 1);
      setPageState((s) => (s.key === key && s.count === count && s.page === p ? s : { key, page: p, count }));
      if (want === 'end' || typeof want === 'number') keepPlace(p);
    };
    let raf = requestAnimationFrame(measure);
    let live = true;
    // Asking for the font by name waits for it even when nothing has started loading it yet.
    document.fonts?.load(`${textPx}px ${readFont.family}`).then(() => document.fonts.ready).then(() => { if (live) raf = requestAnimationFrame(measure); }).catch(() => undefined);
    return () => { live = false; cancelAnimationFrame(raf); };
  }, [geom, content, chapterKey, textPx, readFont.family, prefs.lineHeight, prefs.justify, prefs.paragraphs, keepPlace]);

  // Scroll mode: return to where the reader left off in this chapter, and stay there when the text changes shape.
  useEffect(() => {
    if (paged || !content) return;
    const want = pendingPos.current;
    pendingPos.current = null;
    if (typeof want === 'string' && want !== 'end') anchor.current = want;
    const go = () => {
      const el = scrollRef.current;
      if (!el) return;
      if (typeof want === 'number') { el.scrollTop = want * (el.scrollHeight - el.clientHeight); return; }
      const at = anchor.current && el.querySelector(`[data-ps="${CSS.escape(anchor.current)}"]`);
      if (at) { quietUntil.current = performance.now() + 400; el.scrollTop += (at.getClientRects()[0]?.top ?? 0) - el.getBoundingClientRect().top - 72; }
    };
    const raf = requestAnimationFrame(go);
    return () => cancelAnimationFrame(raf);
  }, [paged, content, textPx, readFont.family, prefs.lineHeight, prefs.justify, prefs.paragraphs, prefs.width]);

  // Scroll mode: the running header appears once the chapter title has scrolled away.
  useEffect(() => {
    const el = titleRef.current;
    const root = scrollRef.current;
    if (!wide || paged || !el || !root) return;
    const io = new IntersectionObserver(
      ([e]) => setPastTitle(!e.isIntersecting && e.boundingClientRect.top < headerH + 4),
      { root, rootMargin: `-${headerH}px 0px 0px 0px` },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [wide, paged, content, headerH]);

  const onScroll = () => {
    if (paged || scrollRaf.current) return;
    scrollRaf.current = requestAnimationFrame(() => {
      scrollRaf.current = 0;
      const el = scrollRef.current;
      if (!el) return;
      const max = el.scrollHeight - el.clientHeight;
      const pct = max > 0 ? Math.min(100, Math.round((el.scrollTop / max) * 100)) : 0;
      setScrollPct((s) => (s.key === chapterKey && s.pct === pct ? s : { key: chapterKey, pct }));
      window.clearTimeout(placeTimer.current);
      placeTimer.current = window.setTimeout(() => { if (performance.now() > quietUntil.current) keepPlace(); }, 200);
      // Like the other readers: the bars leave while reading on and return when scrolling back.
      const dy = el.scrollTop - lastTop.current;
      lastTop.current = el.scrollTop;
      if (wide || performance.now() < quietUntil.current) return;
      if (el.scrollTop < 40 || dy < -8) setShowChrome(true);
      else if (dy > 8) setShowChrome(false);
    });
  };

  const chapterPct = paged
    ? (pageCount > 1 ? Math.round((page / (pageCount - 1)) * 100) : 0)
    : scrollPct.key === chapterKey ? scrollPct.pct : 0;

  // Book progress weighted by each chapter's length, not just the chapter count.
  const totalMin = chapters.reduce((n, c) => n + (c.estMinutes || 1), 0) || 1;
  const beforeMin = chapters.slice(0, Math.max(0, chapterIndex)).reduce((n, c) => n + (c.estMinutes || 1), 0);
  const currentMin = chapters[chapterIndex]?.estMinutes || 1;
  const progress = book ? Math.min(1, (beforeMin + (currentMin * chapterPct) / 100) / totalMin) : 0;
  const chapterMinLeft = Math.max(0, Math.round(currentMin * (1 - chapterPct / 100)));
  const bookMinLeft = Math.max(0, Math.round(totalMin - beforeMin - (currentMin * chapterPct) / 100));

  // Remember the place in this chapter.
  useEffect(() => {
    if (!content) return;
    place.current = { ch: chapterNo, pct: chapterPct, ps: anchor.current ?? undefined };
    try { localStorage.setItem(POS_KEY(bookId), JSON.stringify(place.current)); } catch { /* storage full or blocked */ }
  }, [bookId, chapterNo, chapterPct, content]);

  // Keep the current chapter visible in the sidebar, and in the phone contents sheet when it opens.
  useEffect(() => {
    activeRowRef.current?.scrollIntoView({ block: 'nearest' });
  }, [chapterNo, sidebarOpen, book]);
  useEffect(() => {
    if (showTOC) tocActiveRef.current?.scrollIntoView({ block: 'center' });
  }, [showTOC]);

  const setPage = (p: number) => {
    const to = Math.min(Math.max(0, p), pageCount - 1);
    setPageState({ key: chapterKey, page: to, count: pageCount });
    keepPlace(to);
  };
  /** Next or previous page; past either end of a chapter, into the neighbouring chapter. */
  const turn = (dir: 1 | -1) => {
    closeSel();
    if (dir > 0) {
      if (page < pageCount - 1) setPage(page + 1);
      else if (nextChapter) goChapter(nextChapter.no);
    } else if (page > 0) setPage(page - 1);
    else if (prevChapter) goChapter(prevChapter.no, 'end');
  };

  // Swipes: the page follows the finger, then turns or springs back.
  const drag = (dx: number | null) => {
    const flow = flowRef.current;
    if (!flow) return;
    const edge = dx !== null && ((dx > 0 && page === 0 && !prevChapter) || (dx < 0 && page >= pageCount - 1 && !nextChapter));
    flow.style.transition = dx === null ? TURN : 'none';
    flow.style.transform = `translateX(${-page * step + (dx ?? 0) * (edge ? 0.25 : 1)}px)`;
  };
  const swiped = useSwipe(scrollRef, {
    enabled: paged,
    onDrag: drag,
    onTurn: (dir) => {
      // Back to its place first: if there is no page that way, it stays there.
      drag(null);
      if (!wide) setShowChrome(false);
      turn(dir);
    },
  });
  // The first time pages turn by touch, say how.
  useEffect(() => {
    if (!tapTurns || !content) return;
    try { if (localStorage.getItem(TURN_HINT)) return; } catch { return; }
    let t = window.setTimeout(() => {
      try { localStorage.setItem(TURN_HINT, '1'); } catch { /* storage blocked */ }
      setToast({ icon: 'book', msg: 'Swipe or tap the sides to turn the page. Tap the middle for the menu.' });
      t = window.setTimeout(() => setToast(null), 5000);
    }, 700);
    return () => window.clearTimeout(t);
  }, [tapTurns, content]);

  const onWheel = (e: React.WheelEvent) => {
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    // One turn per gesture: a trackpad's momentum keeps sending events, so only a fresh burst turns.
    const fresh = e.timeStamp - wheelAt.current > 320;
    wheelAt.current = e.timeStamp;
    if (fresh && Math.abs(d) >= 4) turn(d > 0 ? 1 : -1);
  };

  // Keyboard: pages in paged mode, chapters in scroll mode. Reads the latest state through a ref.
  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    keyHandler.current = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key === 'Escape') {
        if (sel) closeSel();
        else if (showType || showTOC) { setShowType(false); setShowTOC(false); }
        return;
      }
      if (digest || noteOpen || lookup || translating) return;
      const k = e.key;
      if (paged) {
        if (k === 'ArrowRight' || k === 'PageDown' || (k === ' ' && !e.shiftKey)) { e.preventDefault(); turn(1); }
        else if (k === 'ArrowLeft' || k === 'PageUp' || (k === ' ' && e.shiftKey)) { e.preventDefault(); turn(-1); }
        else if (k === 'Home') { e.preventDefault(); setPage(0); }
        else if (k === 'End') { e.preventDefault(); setPage(pageCount - 1); }
        else if (k === ']' && nextChapter) goChapter(nextChapter.no);
        else if (k === '[' && prevChapter) goChapter(prevChapter.no);
        return;
      }
      if ((k === 'ArrowRight' || k === ']') && nextChapter) { e.preventDefault(); goChapter(nextChapter.no); }
      else if ((k === 'ArrowLeft' || k === '[') && prevChapter) { e.preventDefault(); goChapter(prevChapter.no); }
    };
  });
  useEffect(() => {
    const on = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  const muted = 'var(--ink-3)';
  const hairline = 'var(--line)';

  if (error) {
    return (
      <div style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 14, padding: 32, textAlign: 'center', background: 'var(--page)', color: 'var(--ink)' }}>
        <I.book size={30} style={{ color: 'var(--ink-3)' }} />
        <div style={{ fontFamily: 'var(--read)', fontSize: 21 }}>This chapter couldn't be opened</div>
        <div style={{ fontSize: 14, color: 'var(--ink-2)', maxWidth: 380, lineHeight: 1.5 }}>{error}</div>
        <div style={{ display: 'flex', gap: 10, marginTop: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
          <button onClick={() => window.location.reload()} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 44, padding: '0 18px', borderRadius: 12, border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 14, fontWeight: 600 }}><I.refresh size={15} /> Try again</button>
          <button onClick={() => navigate(`/book/${bookId}`)} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, height: 44, padding: '0 18px', borderRadius: 12, border: '1px solid var(--line-2)', background: 'transparent', color: 'var(--ink)', fontSize: 14, fontWeight: 500 }}>Back to the book</button>
        </div>
      </div>
    );
  }

  const chromeVisible = wide || showChrome;
  const chapterTitle = content?.chapter.title ?? '';
  // "Chapter 2" over a heading that already says "Chapter I" reads as a contradiction; count instead.
  const eyebrow = /^(chapter|letter|book|part)\b/i.test(chapterTitle) ? `${chapterNo} of ${chapters.length || '…'}` : `Chapter ${chapterNo}`;
  const textClass = `reader-text${prefs.justify ? ' reader-justify' : ''}${prefs.paragraphs === 'indented' ? ' reader-indented' : ''}`;

  const chapterHead = (
    <div ref={titleRef} className="reader-head" style={{ marginBottom: paged ? 36 : 44, paddingTop: tapTurns ? 28 : 0, animation: 'groveFade 0.6s both' }}>
      <div className="eyebrow" style={{ color: 'var(--accent)', marginBottom: 14 }}>{eyebrow}</div>
      <h1 style={{ fontFamily: 'var(--read)', fontWeight: 400, fontSize: 'clamp(28px, 5vw, 40px)', lineHeight: 1.12, margin: 0, letterSpacing: '-0.01em' }}>
        {content?.chapter.title ?? <span className="grove-skel" style={{ display: 'inline-block', width: '60%', height: '0.9em' }} />}
      </h1>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 16, fontSize: 12.5, color: muted }}>
        <I.clock size={14} /> about {content?.chapter.estMinutes ?? '–'} min
      </div>
    </div>
  );

  const paragraphs = (content?.paragraphs ?? []).map((para, p) => {
    // Dimming follows the mouse or the scroll; a phone page shows whole.
    const dimmed = prefs.dim && !tapTurns && p !== focusPara;
    // Verse and letters carry line breaks: keep them ragged, unindented and unhyphenated.
    const lines = para.sentences.some((s) => s.includes(LINE_BREAK));
    return (
      <p
        key={p}
        className={isBreak(para.sentences) ? 'reader-p reader-break' : lines ? 'reader-p reader-lines' : 'reader-p'}
        onMouseEnter={() => prefs.dim && setFocusPara(p)}
        style={{
          fontFamily: readFont.family, fontSize: '1em', lineHeight: prefs.lineHeight,
          color: 'inherit', opacity: dimmed ? 0.32 : 1, transition: 'opacity 0.4s ease',
        }}
      >
        {para.sentences.map((sent, s) => {
          const inSentence = hlsIn(p, s);
          const h = inSentence.find((x) => !isPartial(x));
          const partials = inSentence.filter(isPartial);
          const seg = sel?.segs.find((g) => g.p === p && g.s === s);
          // A tapped sentence washes whole; exact words wash only once no native selection draws them.
          const isSel = !!seg && !sel?.exact;
          const pending = seg && sel?.exact && sel.wash && !h ? seg : null;
          return (
            <span
              key={s}
              data-ps={`${p}-${s}`}
              onClick={(e) => onSentenceTap(p, s, e)}
              style={{
                cursor: 'pointer', borderRadius: 3,
                background: h
                  ? `color-mix(in srgb, var(--tag-${h.tag}) 22%, transparent)`
                  : isSel ? 'var(--hl)' : 'transparent',
                boxShadow: h ? `inset 0 -0.5em 0 color-mix(in srgb, var(--tag-${h.tag}) 16%, transparent)` : 'none',
                padding: '0.05em 0', transition: 'background 0.45s, box-shadow 0.45s',
              }}
            >
              <SentenceText text={sent} partials={partials} pending={pending} />{' '}
              {h && h.note ? (
                <I.note size={13} style={{ verticalAlign: 'super', margin: '0 1px', color: `var(--tag-${h.tag})`, opacity: 0.8 }} />
              ) : null}
            </span>
          );
        })}
      </p>
    );
  });

  // While a chapter loads: lines the shape of a page, not a blank screen.
  const loadingLines = !content && (
    <div role="status" aria-label="Loading the chapter" style={{ display: 'grid', gap: '0.85em' }}>
      {[96, 100, 92, 98, 64, 0, 100, 94, 99, 88, 97, 52].map((w, i) => w ? <span key={i} className="grove-skel" style={{ width: `${w}%`, height: '0.75em' }} /> : <span key={i} style={{ height: '0.4em' }} />)}
    </div>
  );

  const endOfChapter = content && (
    <div className="reader-end" style={{ marginTop: paged ? 40 : 64, paddingTop: 32, borderTop: `1px solid var(--line)`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, textAlign: 'center', fontSize: 14 }}>
      <div className="eyebrow">End of chapter</div>
      {highlights.length > 0 && <div style={{ fontFamily: 'var(--read)', fontSize: 19, maxWidth: 360, lineHeight: 1.4 }}>
        You marked {highlights.length} passage{highlights.length === 1 ? '' : 's'} here.
      </div>}
      {nextChapter ? (
        <button
          onClick={(e) => { e.stopPropagation(); goChapter(nextChapter.no); }}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '12px 20px', borderRadius: 12, border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 14, fontWeight: 600, maxWidth: '100%' }}
        >
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Next: {nextChapter.title}</span> <I.arrowRight size={16} />
        </button>
      ) : (
        <button
          onClick={(e) => { e.stopPropagation(); finishBook(); }}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '12px 20px', borderRadius: 12, border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 14, fontWeight: 600 }}
        >
          Finish book <I.check size={16} />
        </button>
      )}
    </div>
  );

  const optionsBody = (
    <>
      <ReadingOptions prefs={prefs} onPrefs={setPrefs} phone={!wide} book layouts={wide ? ['scroll', 'page', 'spread'] : ['scroll', 'page']} />
      {wide && (
        <div style={{ fontSize: 11.5, color: muted, lineHeight: 1.6, marginTop: 6 }}>
          Keys: ← → or [ ] change chapter; in pages, ← → Space and Page Up/Down turn the page.
        </div>
      )}
    </>
  );

  const tocBody = (
    <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <div className="eyebrow">Contents</div>
              <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: muted }}>{book?.chapters.length} chapters</span>
            </div>
            <div style={{ display: 'grid', gap: 2 }}>
              {(book?.chapters ?? []).map((ch) => {
                const active = ch.no === chapterNo;
                const done = ch.no < chapterNo;
                return (
                  <button
                    key={ch.no}
                    ref={active ? tocActiveRef : undefined}
                    aria-current={active ? 'true' : undefined}
                    className="reader-chapter-row"
                    onClick={() => { setShowTOC(false); goChapter(ch.no); }}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 14, padding: '10px 12px', minHeight: 52, borderRadius: 10,
                      textAlign: 'left', width: '100%', border: 'none',
                      background: active ? 'color-mix(in srgb, var(--accent) 12%, transparent)' : 'transparent',
                      color: 'inherit',
                    }}
                  >
                    <span style={{ fontFamily: 'var(--mono)', fontSize: 12, width: 22, flex: 'none', color: active ? 'var(--accent)' : muted }}>
                      {String(ch.no).padStart(2, '0')}
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: 'block', fontFamily: 'var(--read)', fontSize: 15, lineHeight: 1.25, fontWeight: active ? 600 : 400, opacity: done ? 0.6 : 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {ch.title}
                      </span>
                      <span style={{ fontSize: 11.5, color: muted }}>
                        {ch.estMinutes} min{(ch.marked ?? 0) > 0 ? ` · ${ch.marked} marked` : ''}
                      </span>
                    </span>
                    {active ? (
                      <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--accent)' }}>Here</span>
                    ) : done ? (
                      <I.check size={15} style={{ color: 'var(--tag-idea)' }} />
                    ) : (
                      <span style={{ width: 6, height: 6, borderRadius: 4, background: 'var(--line-2)', flex: 'none' }} />
                    )}
                  </button>
                );
              })}
            </div>
    </>
  );

  const runningBook = book?.title ?? '';
  const runningChapter = chapterTitle ? `${chapterTitle}` : '';

  return (
    <div
      className="grove-scroll"
      data-paged={paged || undefined}
      ref={scrollRef}
      data-testid="reader"
      tabIndex={-1}
      onScroll={paged ? (e) => { if (e.target === e.currentTarget) e.currentTarget.scrollTop = 0; } : onScroll}
      onMouseUp={onTextSelectEnd}
      onTouchEnd={onTextSelectEnd}
      onClick={(e) => {
        // The click that ends a drag, or a tap while a long-press selection is up, keeps the popover.
        if (e.timeStamp < suppressUntil.current || readerSelection()) return;
        if (swiped()) return;
        if (sel) { closeSel(); return; }
        // On a phone a tap shows or hides the bars; reading by the page, one at the sides turns it.
        if (wide) return;
        const zone = tapTurns && !showChrome ? tapZone(e.clientX, vp.w) : 0;
        if (zone) turn(zone); else setShowChrome((s) => !s);
      }}
      style={{ position: 'fixed', inset: 0, overflowY: paged ? 'hidden' : 'auto', overscrollBehavior: 'contain', outline: 'none', ...themeVars(prefs.theme), background: 'var(--page)', color: 'var(--ink)', transition: 'background 0.4s, color 0.4s' }}
    >
      {/* ── TOP CHROME ── */}
      <div
        ref={headerRef}
        style={{
          position: 'sticky', top: 0, zIndex: 30,
          transform: chromeVisible ? 'none' : 'translateY(-102%)',
          transition: 'transform 0.32s cubic-bezier(0.2,0.7,0.2,1)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="grove-chrome"
          style={{
            display: 'flex', alignItems: 'center', gap: wide ? 8 : 2, padding: wide ? '13px 16px' : '6px 6px',
            paddingTop: `calc(${wide ? 13 : 6}px + env(safe-area-inset-top, 0px))`,
            background: 'color-mix(in srgb, var(--page) 86%, transparent)',
            backdropFilter: 'blur(14px)',
            borderBottom: `1px solid ${hairline}`,
          }}
        >
          <button onClick={() => navigate(`/book/${bookId}`)} style={iconBtn(false)} title="Back to the book" aria-label="Back to the book"><I.back size={20} /></button>
          {wide && (
            <button
              onClick={() => setPref('sidebar', !prefs.sidebar)}
              style={iconBtn(prefs.sidebar)}
              title={prefs.sidebar ? 'Hide contents' : 'Show contents'}
              aria-label={prefs.sidebar ? 'Hide contents' : 'Show contents'}
              aria-pressed={prefs.sidebar}
            >
              <I.contents size={19} />
            </button>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: 'var(--read)', fontSize: 16, fontWeight: 500, lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {book?.title ?? '…'}
            </div>
            <div style={{ fontSize: 11.5, color: muted, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {digest === 'thread' ? 'Chapter summary' : content ? `Ch. ${chapterNo} · ${content.chapter.title}` : 'Loading…'}
            </div>
          </div>
          {wide && !digest && (
            <span style={{ fontSize: 11.5, color: muted, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }} title="Through the book">
              {Math.round(progress * 100)}% · {formatMinutes(bookMinLeft)} left
            </span>
          )}
          <button
            onClick={() => (digest ? setDigestKey(null) : openThread())}
            style={iconBtn(digest === 'thread')}
            title={digest ? 'Back to the text' : 'Chapter summary (AI)'}
            aria-label={digest ? 'Back to the text' : 'Chapter summary'}
            aria-pressed={digest === 'thread'}
          >
            <I.thread size={19} />
          </button>
          {!wide && (
            <button
              onClick={() => { setShowTOC((v) => !v); setShowType(false); }}
              style={iconBtn(showTOC)}
              title="Contents"
              aria-label="Contents"
              aria-expanded={showTOC}
            >
              <I.contents size={19} />
            </button>
          )}
          <button
            onClick={() => { setShowType((v) => !v); setShowTOC(false); }}
            style={{ ...iconBtn(showType), fontFamily: 'var(--read)', fontSize: 17, fontWeight: 600 }}
            title="Reading options: theme, layout, type size and more"
            aria-label="Reading options"
            aria-expanded={showType}
          >
            Aa
          </button>
        </div>

        <div style={{ height: 2, background: hairline }}>
          <div style={{ height: '100%', width: `${progress * 100}%`, background: 'var(--accent)', transition: 'width 0.3s' }} />
        </div>

        {showType && wide && (
          <div className="grove-enter grove-scroll" role="dialog" aria-label="Reading options" style={{ ...popover, left: 'auto', right: 16, width: 400, maxHeight: '74vh', overflowY: 'auto' }}>
            <div className="eyebrow" style={{ marginBottom: 12 }}>Reading options</div>
            {optionsBody}
          </div>
        )}
      </div>

      {/* ── DESKTOP CONTENTS SIDEBAR ── */}
      {sidebarOpen && (
        <aside
          className="grove-scroll reader-sidebar"
          aria-label="Contents"
          onClick={(e) => e.stopPropagation()}
          onMouseUp={(e) => e.stopPropagation()}
          style={{
            position: 'fixed', top: headerH, left: 0, bottom: 0, width: SIDEBAR_W, zIndex: 25, overflowY: 'auto',
            padding: '18px 12px 28px', borderRight: `1px solid ${hairline}`,
            background: 'color-mix(in srgb, var(--surface) 55%, transparent)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', padding: '0 8px', marginBottom: 10 }}>
            <span className="eyebrow">Contents</span>
            <button onClick={() => setPref('sidebar', false)} title="Hide contents" aria-label="Hide contents" style={{ ...iconBtn(false), width: 28, height: 28, marginLeft: 'auto', color: muted }}>
              <I.back size={16} />
            </button>
          </div>
          <div style={{ padding: '0 8px 14px', borderBottom: `1px solid ${hairline}`, marginBottom: 8 }}>
            <div style={{ fontFamily: 'var(--read)', fontSize: 17, lineHeight: 1.2 }}>{book?.title ?? '…'}</div>
            {book?.author && <div style={{ fontSize: 12, color: muted, marginTop: 3 }}>{book.author}</div>}
            <div style={{ height: 4, borderRadius: 4, background: hairline, marginTop: 12, overflow: 'hidden' }}>
              <div style={{ height: '100%', width: `${progress * 100}%`, background: 'var(--accent)', borderRadius: 4, transition: 'width 0.3s' }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, color: muted, marginTop: 6, fontVariantNumeric: 'tabular-nums' }}>
              <span>{Math.round(progress * 100)}% read</span>
              <span>{chapterIndex + 1} of {chapters.length} · {formatMinutes(bookMinLeft)} left</span>
            </div>
          </div>
          <nav style={{ display: 'grid', gap: 1 }}>
            {chapters.map((ch, i) => {
              const active = ch.no === chapterNo;
              const done = i < chapterIndex;
              return (
                <button
                  key={ch.no}
                  ref={active ? activeRowRef : undefined}
                  className="reader-chapter-row"
                  aria-current={active ? 'true' : undefined}
                  onClick={() => goChapter(ch.no)}
                  style={{
                    display: 'grid', gridTemplateColumns: '26px 1fr auto', alignItems: 'center', gap: 8,
                    padding: '7px 8px', borderRadius: 8, border: 'none', textAlign: 'left', width: '100%', color: 'inherit',
                    background: active ? 'color-mix(in srgb, var(--accent) 13%, transparent)' : 'transparent',
                  }}
                >
                  <span style={{ fontFamily: 'var(--mono)', fontSize: 10.5, color: active ? 'var(--accent)' : muted }}>{String(i + 1).padStart(2, '0')}</span>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ display: 'block', fontFamily: 'var(--read)', fontSize: 14, lineHeight: 1.3, fontWeight: active ? 600 : 400, opacity: done ? 0.62 : 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {ch.title}
                    </span>
                    {active && (
                      <span style={{ display: 'block', height: 2, borderRadius: 2, background: hairline, marginTop: 5, overflow: 'hidden' }}>
                        <span style={{ display: 'block', height: '100%', width: `${chapterPct}%`, background: 'var(--accent)', transition: 'width 0.3s' }} />
                      </span>
                    )}
                  </span>
                  <span style={{ fontSize: 11, color: muted, fontVariantNumeric: 'tabular-nums' }}>
                    {active ? `${chapterPct}%` : done ? <I.check size={13} style={{ color: 'var(--tag-idea)' }} /> : `${ch.estMinutes}m`}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>
      )}

      {/* ── READING SURFACE ── */}
      {digest === 'thread' ? (
        <div style={{ marginLeft: sidebarOpen ? SIDEBAR_W : 0 }}>
          <ThreadView
            title={content?.chapter.title ?? ''}
            chapterNo={chapterNo}
            thread={thread}
            busy={threadBusy}
          />
        </div>
      ) : geom ? (
        <>
          {/* Running header: the book over the left page, the chapter over the right (hidden on a chapter's first page). */}
          {!wide ? (
            <div aria-hidden style={{ position: 'absolute', top: 'env(safe-area-inset-top, 0px)', left: geom.x, width: geom.pageW, height: 38, lineHeight: '38px', textAlign: 'center', fontSize: 11.5, color: muted, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', opacity: page === 0 ? 0 : 1 }}>{runningChapter}</div>
          ) : <div aria-hidden style={{ position: 'absolute', top: headerH, left: geom.x, width: geom.pageW, height: RUN_H, display: 'flex', alignItems: 'center', gap: geom.gap, fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: muted }}>
            <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{runningBook}</span>
            <span style={{ flex: 1, minWidth: 0, textAlign: 'right', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', opacity: page === 0 ? 0 : 1, transition: 'opacity 0.3s' }}>{runningChapter}</span>
          </div>}
          <div
            className="reader-pages"
            data-touch=""
            onWheel={onWheel}
            // Selecting past the edge scrolls the hidden columns; the page must not slip.
            onScroll={(e) => { e.currentTarget.scrollLeft = 0; }}
            style={{ position: 'absolute', top: geom.top, bottom: geom.foot, left: geom.x, width: geom.pageW, overflow: 'hidden' }}
          >
            <div
              key={chapterKey}
              ref={flowRef}
              className={`${textClass} reader-flow`}
              lang={bookLang}
              data-testid="reader-flow"
              style={{
                width: geom.pageW, height: '100%', fontSize: textPx,
                columnCount: geom.cols, columnGap: geom.gap, columnFill: 'auto',
                transform: `translateX(${-page * step}px)`, transition: TURN,
              }}
            >
              {chapterHead}
              {paragraphs}
              {endOfChapter}
              <span ref={endRef} style={{ display: 'inline-block', width: 1, height: 1 }} />
            </div>
          </div>
          {/* Folio: page within the chapter, time left. */}
          <div style={{ position: 'absolute', bottom: 0, left: geom.x, width: geom.pageW, height: geom.foot, paddingBottom: wide ? 0 : 'env(safe-area-inset-bottom, 0px)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 12, color: muted, fontVariantNumeric: 'tabular-nums' }}>
            <span data-testid="reader-folio">{content ? `Page ${page + 1} of ${pageCount}` : ''}</span>
            <span>{content ? (chapterMinLeft > 0 ? `${chapterMinLeft} min left in chapter` : 'End of chapter') : ''}</span>
          </div>
          {/* The side margins turn pages. */}
          {wide && <><button
            className="reader-turn"
            aria-label="Previous page"
            title="Previous page"
            onClick={(e) => { e.stopPropagation(); turn(-1); }}
            disabled={page === 0 && !prevChapter}
            style={{ position: 'absolute', top: geom.top, bottom: geom.foot, left: geom.left, width: Math.max(48, geom.x - geom.left), color: muted }}
          >
            <span className="reader-turn-icon"><I.back size={26} /></span>
          </button>
          <button
            className="reader-turn"
            aria-label="Next page"
            title="Next page"
            onClick={(e) => { e.stopPropagation(); turn(1); }}
            disabled={page >= pageCount - 1 && !nextChapter}
            style={{ position: 'absolute', top: geom.top, bottom: geom.foot, left: geom.x + geom.pageW, right: 0, color: muted }}
          >
            <span className="reader-turn-icon"><I.chevron size={26} /></span>
          </button></>}
        </>
      ) : (
        <div style={{ marginLeft: sidebarOpen ? SIDEBAR_W : 0 }}>
          {wide && (
            // Smart running header: book and chapter, shown once the chapter title has scrolled out of view.
            <div aria-hidden style={{ position: 'sticky', top: headerH, height: 0, zIndex: 20 }}>
              <div style={{
                height: 34, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 24,
                maxWidth: `calc(${measureEm * textPx}px + 56px)`, margin: '0 auto', padding: '0 28px',
                fontSize: 11, letterSpacing: '0.12em', textTransform: 'uppercase', color: muted,
                background: 'linear-gradient(var(--page) 70%, transparent)',
                opacity: pastTitle ? 1 : 0, transition: 'opacity 0.3s', pointerEvents: 'none',
              }}>
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{runningBook}</span>
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'right' }}>{runningChapter} · {chapterPct}%</span>
              </div>
            </div>
          )}
          <div className={textClass} lang={bookLang} style={{ maxWidth: `calc(${measureEm}em + 56px)`, fontSize: textPx, margin: '0 auto', padding: wide ? '56px 28px 200px' : `40px ${vp.w > 640 ? 28 : PHONE_MARGIN[prefs.width]}px 160px` }}>
            {chapterHead}
            {loadingLines}
            {paragraphs}
            {endOfChapter}
          </div>
        </div>
      )}

      {/* ── PHONE BOTTOM BAR: where you are in the chapter, and moving through it ── */}
      {!wide && !digest && content && (
        <div className="grove-chrome" inert={!showChrome} onClick={(e) => e.stopPropagation()}
          style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 30, padding: '8px 10px calc(8px + env(safe-area-inset-bottom, 0px))', background: 'color-mix(in srgb, var(--page) 92%, transparent)', backdropFilter: 'blur(14px)', WebkitBackdropFilter: 'blur(14px)', borderTop: `1px solid ${hairline}`,
            transform: showChrome ? 'none' : 'translateY(102%)', transition: 'transform 0.32s cubic-bezier(0.2,0.7,0.2,1)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <button aria-label="Previous chapter" title="Previous chapter" disabled={!prevChapter} onClick={() => prevChapter && goChapter(prevChapter.no)} style={{ ...iconBtn(false), opacity: prevChapter ? 1 : 0.35 }}><I.back size={19} /></button>
            {paged
              ? <input className="reader-slider" type="range" aria-label="Page in this chapter" aria-valuetext={`Page ${page + 1} of ${pageCount}`} min={0} max={Math.max(1, pageCount - 1)} disabled={pageCount < 2} value={page} onChange={(e) => setPage(+e.target.value)} />
              : <input className="reader-slider" type="range" aria-label="Place in this chapter" aria-valuetext={`${chapterPct}%`} min={0} max={100} value={chapterPct} onChange={(e) => { const el = scrollRef.current; if (el) { quietUntil.current = performance.now() + 400; el.scrollTop = (+e.target.value / 100) * (el.scrollHeight - el.clientHeight); } }} />}
            <button aria-label="Next chapter" title="Next chapter" disabled={!nextChapter} onClick={() => nextChapter && goChapter(nextChapter.no)} style={{ ...iconBtn(false), opacity: nextChapter ? 1 : 0.35 }}><I.chevron size={19} /></button>
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '0 10px', fontSize: 12, color: muted, fontVariantNumeric: 'tabular-nums' }}>
            <span>{paged ? `Page ${page + 1} of ${pageCount}` : `${chapterPct}% of chapter`}</span>
            <span>{chapterMinLeft > 0 ? `${chapterMinLeft} min left · ` : ''}{Math.round(progress * 100)}% of book</span>
          </div>
        </div>
      )}

      {/* ── PHONE SHEETS: reading options and contents slide up from the bottom ── */}
      {!wide && (showType || showTOC) && (
        <>
          <div aria-hidden onClick={(e) => { e.stopPropagation(); setShowType(false); setShowTOC(false); }}
            style={{ position: 'fixed', inset: 0, zIndex: 44, background: showType ? 'rgba(0,0,0,0.12)' : 'rgba(0,0,0,0.32)', animation: 'groveFadeIn 0.2s both' }} />
          <div
            role="dialog"
            aria-label={showType ? 'Reading options' : 'Contents'}
            className="grove-scroll"
            onClick={(e) => e.stopPropagation()}
            onMouseUp={(e) => e.stopPropagation()}
            onTouchEnd={(e) => e.stopPropagation()}
            style={{
              position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 45, maxHeight: showTOC ? '78dvh' : '66dvh', overflowY: 'auto', overscrollBehavior: 'contain',
              padding: '0 16px calc(16px + env(safe-area-inset-bottom, 0px))', borderRadius: '20px 20px 0 0',
              background: 'var(--surface)', color: 'var(--ink)',
              boxShadow: '0 -16px 40px -16px rgba(0,0,0,0.4)', animation: 'groveSheetUp 0.3s cubic-bezier(0.2,0.7,0.2,1) both',
            }}
          >
            <div style={{ position: 'sticky', top: 0, zIndex: 1, background: 'inherit', padding: '8px 0 10px', display: 'flex', flexDirection: 'column' }}>
              <span aria-hidden style={{ alignSelf: 'center', width: 38, height: 5, borderRadius: 3, background: 'var(--line-2)', marginBottom: 8 }} />
              <div style={{ display: 'flex', alignItems: 'center' }}>
                <span style={{ fontFamily: 'var(--read)', fontSize: 19, flex: 1 }}>{showType ? 'Reading options' : book?.title ?? 'Contents'}</span>
                <button onClick={() => { setShowType(false); setShowTOC(false); }} aria-label="Close" style={{ ...iconBtn(false), color: muted }}><I.close size={18} /></button>
              </div>
            </div>
            {showType ? optionsBody : tocBody}
          </div>
        </>
      )}

      {/* ── PASSAGE SELECTION BAR ── */}
      {sel && content && (
        <div
          data-sel-popover=""
          onClick={(e) => e.stopPropagation()}
          // Pressing a button must not clear the selected words before the button acts on them.
          onMouseDown={(e) => { if (!(e.target as Element).closest('textarea, input')) e.preventDefault(); }}
          role="dialog"
          aria-label="Highlight"
          className="grove-chrome"
          style={{
            // Centred with margins, not translateX: the scale-in animation's final transform would undo it.
            position: 'fixed', left: sidebarOpen ? SIDEBAR_W : 0, right: 0, margin: '0 auto',
            top: Math.min(Math.max(70, sel.bottom + 12), window.innerHeight - 220),
            zIndex: 35, width: 'min(440px, calc(100% - 32px))',
            background: 'var(--surface)', color: 'var(--ink)',
            border: `1px solid var(--line)`,
            borderRadius: 16, boxShadow: '0 16px 44px -14px rgba(0,0,0,0.5)',
            padding: 14, animation: 'groveScaleIn 0.18s both',
          }}
        >
          {!noteOpen ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span className="eyebrow">{sel.segs.every((g) => coverOf(g)) ? 'Highlighted' : !sel.exact && sel.segs.length > 1 ? `Highlight ${sel.segs.length} sentences` : 'Highlight colour'}</span>
                <button onClick={closeSel} aria-label="Close" style={{ ...barBtn(), width: 36, height: 36, padding: 0, justifyContent: 'center' }}><I.close size={16} /></button>
              </div>
              <div style={{ display: 'flex', gap: 7 }}>
                {TAG_LIST.map(([t, label]) => {
                  const on = sel.segs.every((g) => coverOf(g)?.tag === t);
                  return (
                    <button
                      key={t}
                      onClick={() => applyTagToSel(t)}
                      title={label}
                      aria-label={label}
                      aria-pressed={on}
                      style={{
                        flex: 1, height: 40, borderRadius: 10,
                        border: on ? `2px solid var(--tag-${t})` : `1px solid var(--line-2)`,
                        background: on ? `color-mix(in srgb, var(--tag-${t}) 22%, transparent)` : 'transparent',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                      }}
                    >
                      <span style={{ width: 13, height: 13, borderRadius: 8, background: `var(--tag-${t})` }} />
                      {on && <I.check size={13} style={{ marginLeft: 5, color: `var(--tag-${t})` }} />}
                    </button>
                  );
                })}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, borderTop: `1px solid var(--line)`, paddingTop: 10 }}>
                <button onClick={startNote} style={{ ...barBtn(), flex: 1, justifyContent: 'center' }}><I.note size={17} /> Note</button>
                {serverMode && <button onClick={makeCard} style={{ ...barBtn(), flex: 1, justifyContent: 'center' }}><I.cards size={17} /> Card</button>}
                <button onClick={doLookup} style={{ ...barBtn(), flex: 1, justifyContent: 'center' }}><I.book size={17} /> Look up</button>
                <button onClick={doTranslate} style={{ ...barBtn(), flex: 1, justifyContent: 'center' }}><I.translate size={17} /> Translate</button>
                {serverMode && (
                  <button
                    onClick={() => {
                      openAI({ bookId, chapterNo, passage: selText() });
                      closeSel();
                    }}
                    style={{ ...barBtn(), flex: 1, justifyContent: 'center' }}
                  >
                    <I.sparkle size={17} /> Ask
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div>
              <div className="eyebrow" style={{ marginBottom: 10 }}>Margin note</div>
              <textarea
                autoFocus
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="What does this passage make you think?"
                style={{
                  width: '100%', minHeight: 84, resize: 'none',
                  border: `1px solid var(--line-2)`,
                  borderRadius: 10, padding: 12, background: 'var(--page)', color: 'inherit',
                  fontFamily: 'var(--read)', fontSize: 15, lineHeight: 1.5, outline: 'none',
                }}
              />
              <div style={{ display: 'flex', gap: 8, marginTop: 10, justifyContent: 'flex-end' }}>
                <button onClick={closeSel} style={barBtn()}>Cancel</button>
                <button onClick={saveNote} style={{ ...barBtn(), background: 'var(--accent)', color: 'var(--accent-ink)', padding: '8px 16px' }}>Save</button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* LOOK UP SHEET */}
      {translating && <TranslateCard key={translating.text} ask={translating} phone={vp.w < 640} onClose={() => setTranslating(null)} />}
      {lookup && <LookupCard req={lookup} onClose={() => setLookup(null)} />}

      {/* TOAST */}
      {toast && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed', left: 0, right: 0, margin: '0 auto', width: 'fit-content', maxWidth: 'calc(100% - 32px)', bottom: `calc(${wide ? 28 : 100}px + env(safe-area-inset-bottom))`,
            zIndex: 50, display: 'flex', alignItems: 'center', gap: 11, padding: '12px 18px', borderRadius: 30,
            background: 'var(--ink)', color: 'var(--page)',
            boxShadow: '0 12px 36px -10px rgba(0,0,0,0.5)', animation: 'groveFade 0.3s both',
          }}
        >
          <span style={{ width: 26, height: 26, borderRadius: 8, background: 'var(--accent)', color: 'var(--accent-ink)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
            <Glyph name={toast.icon} size={16} />
          </span>
          <span style={{ fontSize: 13.5, fontWeight: 500 }}>{toast.msg}</span>
        </div>
      )}

      {/* AI SUMMON */}
      {serverMode && <button
        onClick={(e) => { e.stopPropagation(); openAI({ bookId, chapterNo }); }}
        style={{
          position: 'fixed', right: 'max(24px, env(safe-area-inset-right))', bottom: `calc(${wide ? 24 : 92}px + env(safe-area-inset-bottom))`,
          zIndex: 40, width: 52, height: 52, borderRadius: 26, border: 'none',
          background: 'var(--accent)', color: 'var(--accent-ink)',
          display: chromeVisible ? 'flex' : 'none', alignItems: 'center', justifyContent: 'center',
          boxShadow: '0 8px 26px -8px color-mix(in srgb, var(--accent) 70%, black)',
          animation: 'groveScaleIn 0.3s both',
        }}
        title="Ask about this book"
        aria-label="Ask about this book"
      >
        <I.sparkle size={23} />
      </button>}
    </div>
  );
}

/**
 * A sentence's text, with partial highlights drawn as marks and verse line breaks (LINE_BREAK) as <br>.
 * Everything inside [data-st] maps one to one onto the sentence string (each break is one character), so a
 * selection's position in it is a character offset; the note icons are skipped ([data-skip]).
 */
function SentenceText({ text, partials, pending }: { text: string; partials: Highlight[]; pending: TextRange | null }) {
  const runs = partials.length || pending ? pieces(text, partials, pending) : [{ start: 0, end: text.length }];
  return (
    <span data-st="">
      {runs.map((run, i) => {
        const body = withBreaks(text.slice(run.start, run.end));
        if ('hl' in run && run.hl) {
          const h = run.hl;
          return (
            <Fragment key={i}>
              <mark
                data-hl={h.id}
                style={{
                  color: 'inherit', borderRadius: 3, padding: '0.05em 0',
                  background: `color-mix(in srgb, var(--tag-${h.tag}) 22%, transparent)`,
                  boxShadow: `inset 0 -0.5em 0 color-mix(in srgb, var(--tag-${h.tag}) 16%, transparent)`,
                  transition: 'background 0.45s, box-shadow 0.45s',
                }}
              >
                {body}
              </mark>
              {h.note ? (
                <span data-skip="">
                  <I.note size={13} style={{ verticalAlign: 'super', margin: '0 1px', color: `var(--tag-${h.tag})`, opacity: 0.8 }} />
                </span>
              ) : null}
            </Fragment>
          );
        }
        if ('pending' in run && run.pending) {
          return <mark key={i} data-pending="" style={{ color: 'inherit', background: 'var(--hl)', borderRadius: 3, padding: '0.05em 0' }}>{body}</mark>;
        }
        return <Fragment key={i}>{body}</Fragment>;
      })}
    </span>
  );
}

/** Text with each verse line break drawn as a <br> (one element per break, keeping offsets one to one). */
function withBreaks(text: string) {
  if (!text.includes(LINE_BREAK)) return text;
  return text.split(LINE_BREAK).map((part, i) => <Fragment key={i}>{i > 0 && <br />}{part}</Fragment>);
}

/** Characters before a point inside a sentence's [data-st] box: text counts its length, a <br> counts one. */
function pointOffset(box: Element, node: Node, offset: number): number {
  const r = document.createRange();
  r.selectNodeContents(box);
  let cmp: number;
  try { cmp = r.comparePoint(node, offset); } catch { return 0; }
  if (cmp < 0) return 0;
  if (cmp > 0) return countChars(box);
  r.setEnd(node, offset);
  return countChars(r.cloneContents());
}

function countChars(n: Node): number {
  if (n.nodeType === Node.TEXT_NODE) return (n as Text).data.length;
  if (n.nodeType === Node.ELEMENT_NODE) {
    const el = n as Element;
    if (el.tagName === 'BR') return 1;
    if (el.hasAttribute('data-skip')) return 0;
  }
  let c = 0;
  n.childNodes.forEach((ch) => { c += countChars(ch); });
  return c;
}

function formatMinutes(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

function ThreadView({ title, chapterNo, thread, busy }: { title: string; chapterNo: number; thread: { beats: string[]; summary: string } | null; busy: boolean }) {
  return (
    <div style={{ maxWidth: '40rem', margin: '0 auto', padding: '52px 24px 200px' }}>
      <div style={{ marginBottom: 36 }}>
        <div className="eyebrow" style={{ color: 'var(--accent)', marginBottom: 12 }}>Chapter {chapterNo} summary</div>
        <h1 style={{ fontFamily: 'var(--read)', fontWeight: 400, fontSize: 'clamp(26px, 4.5vw, 34px)', margin: 0, lineHeight: 1.15 }}>{title}</h1>
        <p style={{ fontSize: 14, color: 'var(--ink-2)', marginTop: 12 }}>
          {busy ? 'Summarising the chapter…' : thread ? `${thread.beats.length} key points` : ''}
        </p>
      </div>
      {busy && (
        <div style={{ display: 'grid', gap: 18 }}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} style={{ height: 22, borderRadius: 8, background: 'var(--surface-2)', animation: `groveShimmer 1.4s ${i * 0.15}s infinite` }} />
          ))}
        </div>
      )}
      {thread && (
        <>
          <div style={{ position: 'relative', paddingLeft: 30 }}>
            <div style={{ position: 'absolute', left: 7, top: 6, bottom: 6, width: 2, background: 'var(--line-2)' }} />
            {thread.beats.map((beat, i) => (
              <div key={i} style={{ position: 'relative', marginBottom: 26, animation: `groveFade 0.5s ${i * 0.05}s both` }}>
                <div style={{ position: 'absolute', left: -30, top: 4, width: 16, height: 16, borderRadius: 10, background: 'var(--page)', border: '2px solid var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <span style={{ width: 5, height: 5, borderRadius: 5, background: 'var(--accent)' }} />
                </div>
                <div style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--accent)', marginBottom: 5 }}>{String(i + 1).padStart(2, '0')}</div>
                <div style={{ fontFamily: 'var(--read)', fontSize: 18, lineHeight: 1.5 }}>{beat}</div>
              </div>
            ))}
          </div>
          {thread.summary && (
            <div style={{ marginTop: 40, paddingTop: 24, borderTop: `1px solid var(--line)` }}>
              <div className="eyebrow" style={{ marginBottom: 12 }}>Summary</div>
              <p style={{ fontFamily: 'var(--read)', fontSize: 17, lineHeight: 1.6, margin: 0 }}>{thread.summary}</p>
            </div>
          )}
        </>
      )}
    </div>
  );
}

const iconBtn = (on: boolean) => ({
  width: 40, height: 40, borderRadius: 10, border: 'none', flex: 'none', padding: 0,
  background: on ? 'color-mix(in srgb, var(--accent) 16%, transparent)' : 'transparent',
  color: on ? 'var(--accent)' : 'inherit',
  display: 'flex', alignItems: 'center', justifyContent: 'center',
} as const);

const popover: CSSProperties = {
  margin: '0 auto', maxWidth: 460, marginTop: 10, padding: 16,
  background: 'color-mix(in srgb, var(--surface) 97%, transparent)',
  backdropFilter: 'blur(14px)', borderRadius: 16,
  border: `1px solid var(--line)`,
  boxShadow: '0 16px 40px -16px rgba(0,0,0,0.4)',
  position: 'absolute', left: 16, right: 16, zIndex: 28,
};

const barBtn = () => ({
  display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 40, padding: '8px 11px', borderRadius: 9,
  border: 'none', background: 'transparent', color: 'inherit', fontSize: 13, fontWeight: 500,
} as const);
