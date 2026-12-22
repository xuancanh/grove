/**
 * /lib/<article path>: an interview library article, read in Grove with the paper text view's tools: reading
 * options (font, size, theme, width, spacing), highlights with tags and notes, a table of contents, look-up, Ask AI
 * and Collect. The article comes from /api/library/article (free articles for everyone, the rest through a
 * connected interview account) and is never stored on the device; highlights and notes are (src/lib/library/store.ts).
 *
 * The markdown is rendered to sanitised HTML (src/lib/library/markdown.ts). Highlights are anchored by block (the
 * article's top-level paragraph, heading, list, table…) plus the quoted text, and painted into the rendered HTML.
 */
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, useSyncExternalStore } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Cover, I } from '../components/icons';
import { Skeleton, Toast, fieldStyle, linkBtn, primaryBtn, secondaryBtn, useIsPhone } from '../components/ui';
import { useStore } from '../lib/store';
import { goBack } from '../lib/nav';
import { AddToList } from '../components/AddToList';
import { LookupCard, type LookupRequest } from '../components/LookupCard';
import { TranslateCard, type TranslateAsk } from '../components/Translate';
import { AskPanel, type AskSeed } from '../components/papers/AskPanel';
import { PAGED_MAX, ReadingSheet } from '../components/papers/ReadingSheet';
import { FONTS, PHONE_MARGIN, TEXT_BASE, clampSize, isDarkTheme, loadPrefs, savePrefs, textWidth, themeVars, type ReadingPrefs } from '../lib/reading-prefs';
import { usePagedScroll } from '../hooks/usePagedScroll';
import { useKeepAwake, usePageColour } from '../hooks/useReadingSession';
import { EditHighlight, Grabber, NewHighlight, type At } from '../components/papers/Popovers';
import { PAPER_TAGS, TAG_WASH, type Annotation, type PaperTag } from '../lib/papers/store';
import { locateQuote } from '../lib/papers/guide';
import type { Paper } from '../lib/papers/catalog';
import { interviewUrl, type LibraryArticle } from '../lib/library/contract';
import { LibraryError, connectHref, indexCatalog, lectureUrl, lessonUrl, loadArticle, loadCatalog, movedArticles, type Located } from '../lib/library/client';
import { libRoute, renderArticle, routePath, type RenderedArticle } from '../lib/library/markdown';
import { addMark, deleteMark, getArticleNote, getProgress, marksFor, onLibraryChange, saveArticleNote, saveProgress, updateMark, type ArticleProgress } from '../lib/library/store';
import { bookCover, bookRoute, buildBook, chapterLabel, chapterOf, chapterState, type BookChapter, type LibBook } from '../lib/library/books';
import { notConnected, useLibraryStatus } from '../lib/library/status';
import { useProgress } from '../lib/library/useBooks';
import { BookContents } from '../components/BookContents';

const BAR_H = 52;
const TAGS = Object.keys(PAPER_TAGS) as PaperTag[];
type Load = { kind: 'loading' } | { kind: 'ready'; article: LibraryArticle; doc: RenderedArticle } | { kind: 'error'; status: number; message: string };
type PanelTab = 'toc' | 'marks' | 'ask' | 'notes';
type Pending = { block: number; text: string } & At;
type Editing = { id: string; focus?: boolean } & At;

const onResize = (cb: () => void) => { window.addEventListener('resize', cb); return () => window.removeEventListener('resize', cb); };

export default function LibraryReader() {
  const { pathname } = useLocation();
  const path = routePath(pathname);
  return <ArticleReader key={path ?? pathname} path={path} />;
}

function ArticleReader({ path }: { path: string | null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { settings } = useStore();
  const phone = useIsPhone();
  const [load, setLoad] = useState<Load>(path ? { kind: 'loading' } : { kind: 'error', status: 404, message: 'Not found' });
  const [attempt, setAttempt] = useState(0);
  const [located, setLocated] = useState<Located | null>(null);
  const [prefs, setPrefsState] = useState<ReadingPrefs>(loadPrefs);
  const setPrefs = (p: ReadingPrefs) => { setPrefsState(p); savePrefs(p); };
  const [sheet, setSheet] = useState(false);
  const [panel, setPanel] = useState(() => window.innerWidth > 1180);
  const [tab, setTab] = useState<PanelTab>('toc');
  const [marks, setMarks] = useState<Annotation[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const [lookup, setLookup] = useState<LookupRequest | null>(null);
  const [translating, setTranslating] = useState<(TranslateAsk & { block: NonNullable<typeof pending>['block'] }) | null>(null);
  const [askSeed, setAskSeed] = useState<AskSeed | null>(null);
  const [section, setSection] = useState<string>('');
  const [chrome, setChrome] = useState(true);
  const [toast, setToast] = useState('');
  const scroller = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const quietUntil = useRef(0);
  const barShown = chrome || sheet;
  // A mouse at the top edge of the window brings the toolbar back, the way full-screen apps do.
  useEffect(() => {
    const onMove = (e: PointerEvent) => { if (e.pointerType === 'mouse' && e.clientY < 48) setChrome(true); };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  // ── the article ──
  useEffect(() => {
    if (!path) return;
    let live = true;
    const handed = movedArticles.get(path);
    movedArticles.delete(path);
    (handed ? Promise.resolve(handed) : loadArticle(path))
      .then((article) => {
        if (!live) return;
        // Moved: carry on under the article's current address (notes and links anchor to that path).
        if (article.path !== path) {
          movedArticles.set(article.path, article);
          navigate({ pathname: libRoute(article.path), hash: location.hash }, { replace: true });
          return;
        }
        const doc = renderArticle(article.markdown, { path, url: article.url || interviewUrl(path) });
        setLoad({ kind: 'ready', article, doc });
      })
      .catch((e: unknown) => {
        if (!live) return;
        const err = e instanceof LibraryError ? e : new LibraryError(0, String(e));
        setLoad({ kind: 'error', status: err.status === 400 ? 404 : err.status, message: err.message });
      });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, attempt]);
  const retry = () => { setLoad({ kind: 'loading' }); setAttempt((a) => a + 1); };

  // Where it sits in the library (group, summary, lecture), from the public catalogue; not needed to read.
  useEffect(() => {
    if (!path) return;
    let live = true;
    loadCatalog().then((c) => { if (live) setLocated(indexCatalog(c).get(path) ?? null); }).catch(() => undefined);
    return () => { live = false; };
  }, [path]);

  // Back from connecting: drop the flag from the address.
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('connected')) return;
    // Taking the flag out re-runs this effect, so the toast's timers are not tied to its clean-up.
    window.setTimeout(() => setToast('Connected'), 0);
    window.setTimeout(() => setToast(''), 2200);
    navigate({ pathname: location.pathname, hash: location.hash }, { replace: true });
  }, [location.search, location.pathname, location.hash, navigate]);

  // A copy of the interview site's text is not something to index.
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  useEffect(() => {
    if (!path) return;
    const read = () => marksFor(path).then(setMarks);
    read();
    return onLibraryChange(read);
  }, [path]);

  const ready = load.kind === 'ready';
  const article = ready ? load.article : null;
  const doc = ready ? load.doc : null;
  const html = useMemo(() => ({ __html: doc?.html ?? '' }), [doc]);
  const title = article?.title ?? located?.article.title ?? '';
  const group = article?.group ?? located?.group.title ?? '';
  const url = article?.url ?? (path ? interviewUrl(path) : '');
  const isDark = isDarkTheme(prefs.theme, settings.theme);
  // The theme's colours are set on the reader's root (themeVars), so its bars and panels follow the page.
  const theme = { bg: 'var(--page)', ink: 'var(--ink)', ink2: 'var(--ink-2)', line: 'var(--line)' };
  usePageColour(prefs.theme, settings.theme);
  useKeepAwake();

  // ── paint highlights into the rendered article ──
  useLayoutEffect(() => {
    if (body.current && ready) paintMarks(body.current, marks, flash);
  }, [html, marks, flash, ready]);

  // ── open at the #section asked for, or where the reader stopped ──
  const restored = useRef(false);
  useEffect(() => {
    if (!ready || restored.current || !path) return;
    restored.current = true;
    const el = scroller.current;
    const target = location.hash ? body.current?.querySelector<HTMLElement>(`#${CSS.escape(decodeURIComponent(location.hash.slice(1)))}`) : null;
    if (target) { quietUntil.current = Date.now() + 600; requestAnimationFrame(() => target.scrollIntoView({ block: 'start' })); return; }
    getProgress(path).then((p) => {
      const block = p ? body.current?.children[p.block] as HTMLElement | undefined : undefined;
      if (el && block && p!.block > 0) { quietUntil.current = Date.now() + 600; el.scrollTop = block.offsetTop - BAR_H + 8; }
    });
  }, [ready, path, location.hash]);

  // ── scrolling: popovers close, the phone toolbar hides, the section and progress follow ──
  useEffect(() => {
    const el = scroller.current;
    if (!el || !ready || !path) return;
    let last = el.scrollTop;
    let t: number | undefined;
    // Where the reader is: the first block on screen, and whether the last block has been on screen (read to the end).
    const record = () => {
      const root = body.current;
      if (!root) return;
      const box = el.getBoundingClientRect();
      const top = box.top + BAR_H;
      const blocks = [...root.children] as HTMLElement[];
      const at = Math.max(0, blocks.findIndex((b) => b.getBoundingClientRect().bottom > top + 4));
      const end = blocks.length > 0 && blocks[blocks.length - 1].getBoundingClientRect().bottom <= box.bottom;
      saveProgress({ path, title: title || path, block: at, blocks: blocks.length, done: end });
    };
    // Opening an article counts as starting it (after the place is restored); a short one may be read already.
    const opened = window.setTimeout(record, 1500);
    const onScroll = () => {
      const dy = el.scrollTop - last;
      last = el.scrollTop;
      if (Date.now() > quietUntil.current) {
        setPending(null);
        setEditing(null);
        // Hide the toolbar when reading on; show it when the reader scrolls back or reaches the top.
        if (el.scrollTop < 40 || dy < -8) setChrome(true);
        else if (dy > 8) setChrome(false);
      }
      const root = body.current;
      if (!root) return;
      const line = el.getBoundingClientRect().top + el.clientHeight * 0.3;
      let current = '';
      for (const h of root.querySelectorAll<HTMLElement>('h2, h3')) { if (h.getBoundingClientRect().top <= line) current = h.id; else break; }
      setSection(current);
      window.clearTimeout(t);
      t = window.setTimeout(record, 1200);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => { el.removeEventListener('scroll', onScroll); window.clearTimeout(t); window.clearTimeout(opened); };
  }, [ready, path, title]);

  // ── keyboard: Escape closes, + and - change the text size ──
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest('input, textarea, select');
      if (e.key === 'Escape') {
        setPending(null); setEditing(null); setLookup(null); setTranslating(null);
        if (!typing && window.matchMedia('(max-width: 900px)').matches) setPanel(false);
        return;
      }
      if (typing) return;
      const by = (d: number) => setPrefsState((p) => { const n = { ...p, size: clampSize(p.size + d) }; savePrefs(n); return n; });
      if (e.key === '+' || e.key === '=') by(0.05);
      if (e.key === '-') by(-0.05);
      if (e.key === '0') setPrefsState((p) => { const n = { ...p, size: 1 }; savePrefs(n); return n; });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ── selecting text ──
  const pickSelection = (fallback?: At): Pending | null => {
    const sel = window.getSelection();
    const root = body.current;
    if (!root || !sel || sel.isCollapsed || !sel.rangeCount || !root.contains(sel.anchorNode)) return null;
    const anchor = sel.anchorNode?.nodeType === Node.TEXT_NODE ? sel.anchorNode.parentElement : sel.anchorNode as Element | null;
    if (anchor?.closest('svg')) return null;
    const range = sel.getRangeAt(0);
    const startEl = range.startContainer.nodeType === Node.TEXT_NODE ? range.startContainer.parentElement : range.startContainer as Element;
    let block = startEl;
    while (block && block.parentElement !== root) block = block.parentElement;
    const index = block ? [...root.children].indexOf(block) : -1;
    const text = sel.toString().replace(/\s+/g, ' ').trim();
    if (index < 0 || text.length < 2) return null;
    const box = range.getBoundingClientRect();
    return { block: index, text, x: box.width ? box.left + box.width / 2 : fallback?.x ?? 0, y: box.height ? box.bottom : fallback?.y ?? 0, top: box.top };
  };
  useEffect(() => {
    if (!window.matchMedia('(pointer: coarse)').matches) return;
    let t: number | undefined;
    const onChange = () => {
      window.clearTimeout(t);
      t = window.setTimeout(() => { const p = pickSelection(); if (p) { setEditing(null); setPending({ ...p, y: p.y + 24 }); } }, 450);
    };
    document.addEventListener('selectionchange', onChange);
    return () => { document.removeEventListener('selectionchange', onChange); window.clearTimeout(t); };
  }, []);

  const onPointerUp = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-popover], a, button, mark[data-hl]') || turning.swiped()) return;
    const touchTap = e.pointerType === 'touch' && phone;
    const hadPopover = !!(pending || editing || translating);
    setTranslating(null);
    const at = { x: e.clientX, y: e.clientY };
    window.setTimeout(() => {
      const p = pickSelection(at);
      if (p) { setEditing(null); setPending(p); return; }
      setPending(null);
      setEditing(null);
      // A tap toggles the toolbar; a mouse click only brings it back.
      if (!hadPopover) { if (paged && !chrome && turning.tap(at.x)) return; if (touchTap) setChrome((c) => !c); else setChrome(true); }
    }, 0);
  };

  // Links, highlights and diagrams inside the article.
  const onClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    const mark = target.closest<HTMLElement>('mark[data-hl]');
    if (mark && window.getSelection()?.isCollapsed !== false) {
      const id = mark.dataset.hl!.slice(2);
      setPending(null);
      setEditing({ id, x: e.clientX, y: e.clientY + 10, top: e.clientY - 14 });
      return;
    }
    const a = target.closest<HTMLAnchorElement>('a[href]');
    if (a) {
      const href = a.getAttribute('href') ?? '';
      if (a.hasAttribute('data-lib')) { e.preventDefault(); navigate(href); return; }
      if (href.startsWith('#')) { e.preventDefault(); jumpTo(href.slice(1)); return; }
      return;
    }
    const fig = target.closest<HTMLElement>('figure.lib-svg.animated');
    if (fig) fig.classList.toggle('paused');
  };

  const jumpTo = (id: string) => {
    const el = body.current?.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
    if (!el) return;
    quietUntil.current = Date.now() + 600;
    el.scrollIntoView({ block: 'start', behavior: 'smooth' });
    if (window.matchMedia('(max-width: 900px)').matches) setPanel(false);
  };
  const jumpToMark = (a: Annotation) => {
    const el = body.current?.querySelector<HTMLElement>(`mark[data-hl="a:${a.id}"]`) ?? body.current?.children[a.page] as HTMLElement | undefined;
    if (!el) return;
    quietUntil.current = Date.now() + 600;
    el.scrollIntoView({ block: 'center' });
    setFlash(a.id);
    window.setTimeout(() => setFlash((f) => (f === a.id ? null : f)), 1600);
    if (window.matchMedia('(max-width: 900px)').matches) setPanel(false);
  };

  const create = async (tag: PaperTag, withNote = false) => {
    if (!pending || !path) return;
    const row = await addMark(path, pending.block, pending.text, tag);
    window.getSelection()?.removeAllRanges();
    const { x, y, top } = pending;
    setPending(null);
    if (withNote) setEditing({ id: row.id, x, y, top, focus: true });
  };

  // ── Ask AI: the article as the model reads it ──
  const askPaper = useMemo<Paper>(() => ({
    id: `lib:${path ?? ''}`, short: title, title: title || 'Library article', authors: 'Interview library', venue: group || 'Interview library',
    year: null, topicId: '', collections: [],
  }), [path, title, group]);
  const articleText = () => Promise.resolve((body.current?.innerText ?? '').replace(/\n{3,}/g, '\n\n').trim());
  const askAI = (question: string, effort: 'low' | 'medium' = 'medium') => {
    setAskSeed({ id: Date.now(), question, effort });
    setTab('ask');
    setPanel(true);
  };
  const appendNote = async (text: string) => {
    if (!path) return;
    const current = (await getArticleNote(path)).trim();
    await saveArticleNote(path, `${current ? `${current}\n\n` : ''}${text.trim()}`);
  };
  const sectionTitle = doc?.toc.find((t) => t.id === section)?.text;

  const collect = path ? <AddToList compact item={{ ref: `lib:${path}`, title: title || path, by: group || undefined }} /> : null;
  const editingAnn = editing ? marks.find((m) => m.id === editing.id) : undefined;
  // ── the book this article is a chapter of (its catalogue group); an article outside any group reads on its own ──
  const book = useMemo<LibBook | null>(() => (located ? buildBook(located.group, located.shelf) : null), [located]);
  const chapter = book && path ? chapterOf(book, path) : undefined;
  const prevChapter = book && chapter ? book.order[chapter.order - 1] : undefined;
  const nextChapter = book && chapter ? book.order[chapter.order + 1] : undefined;
  const bookPaths = useMemo(() => book?.order.map((c) => c.article.path) ?? null, [book]);
  const bookProgressRows = useProgress(bookPaths);
  const [status] = useLibraryStatus();
  const goChapter = (c: BookChapter) => {
    if (c.article.path === path) { scroller.current?.scrollTo({ top: 0 }); if (window.matchMedia('(max-width: 900px)').matches) setPanel(false); return; }
    navigate(libRoute(c.article.path));
  };
  const backTo = book ? bookRoute(book.group.id) : '/c/interview';
  const access = article?.access ?? located?.article.access;

  // Phones and tablets can read a page at a time; past the end of a chapter, a turn opens the next one.
  const small = useSyncExternalStore(onResize, () => window.innerWidth < PAGED_MAX, () => false);
  const paged = ready && small && prefs.layout !== 'scroll';
  const turning = usePagedScroll({
    scroller, enabled: paged, content: () => scroller.current?.querySelector<HTMLElement>('article') ?? null,
    onTurn: () => { quietUntil.current = Date.now() + 500; setChrome(false); setPending(null); setEditing(null); },
    onEdge: (dir) => { const to = dir > 0 ? nextChapter : prevChapter; if (to) goChapter(to); },
  });
  const margin = phone ? PHONE_MARGIN[prefs.width] : 28;

  const textStyle: CSSProperties = {
    fontFamily: FONTS[prefs.font].family, fontSize: TEXT_BASE * prefs.size, lineHeight: prefs.lineHeight,
    ['--lp-bg' as string]: theme.bg, ['--lp-ink' as string]: theme.ink, ['--lp-ink2' as string]: theme.ink2, ['--lp-line' as string]: theme.line,
  };

  return (
    <div className="lib-reader" data-dark={isDark} data-paged={paged || undefined} style={{ ...rootStyle, ...themeVars(prefs.theme), ['--lr-bar-offset' as string]: barShown ? 'var(--lr-bar-h)' : '0px' }}>
      <style>{READER_CSS}</style>
      <header className="lr-bar grove-chrome" onFocus={() => setChrome(true)} style={{ ...barStyle, position: 'absolute', top: 0, left: 0, right: 0, zIndex: 50, transform: barShown ? 'none' : 'translateY(-100%)' }}>
        <button className="lr-icon" aria-label={book ? `Back to ${book.group.title}` : 'Back'} title={book ? book.group.title : 'Back'} onClick={() => (book ? navigate(backTo) : goBack(navigate, backTo))} style={iconBtn}><I.back size={19} /></button>
        <div style={{ minWidth: 0, flex: 1, paddingRight: 4 }}>
          {title ? (
            <>
              <div style={{ fontFamily: 'var(--read)', fontSize: phone ? 15.5 : 16, lineHeight: 1.25, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</div>
              <div style={{ fontSize: 11.5, color: 'var(--ink-3)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {(book && chapter ? [chapterLabel(book, chapter), book.group.title] : ['Interview library', group, access === 'free' ? 'Free' : access === 'paid' ? 'Subscriber' : '']).filter(Boolean).join(' · ')}
              </div>
            </>
          ) : load.kind === 'loading'
            ? <div><Skeleton h={13} w="55%" style={{ marginBottom: 6 }} /><Skeleton h={9} w="30%" /></div>
            : <div style={{ fontFamily: 'var(--read)', fontSize: 16 }}>Interview library</div>}
        </div>
        {ready && doc && (
          <>
            {(doc.toc.length > 0 || !!book) && (
              <button className="lr-icon lr-wide" aria-label="Contents" title="Contents" aria-pressed={panel && tab === 'toc'} onClick={() => { setTab('toc'); setPanel((p) => !(p && tab === 'toc')); }} style={iconBtn}><I.contents size={18} /></button>
            )}
            <button className="lr-icon" aria-label="Reading options" title="Reading options: font, size, theme and more" aria-expanded={sheet} onClick={() => setSheet((v) => !v)}
              style={{ ...iconBtn, fontFamily: 'var(--read)', fontSize: 17, fontWeight: 600 }}>Aa</button>
            <span className="lr-wide" style={{ display: 'inline-flex' }}>{collect}</span>
            <a className="lr-icon lr-wide" href={url} target="_blank" rel="noopener noreferrer" aria-label="Open on the interview site" title="Open on the interview site" style={iconBtn}><I.link size={17} /></a>
            <button className="lr-icon" aria-label="Side panel" title="Contents, highlights, Ask AI and notes" aria-pressed={panel} onClick={() => setPanel((p) => !p)} style={{ ...iconBtn, position: 'relative' }}>
              <PanelIcon />
              {marks.length > 0 && <span aria-label={`${marks.length} highlights`} style={badge}>{marks.length}</span>}
            </button>
          </>
        )}
      </header>

      <div style={{ flex: 1, display: 'flex', minHeight: 0, position: 'relative' }}>
        <div ref={scroller} className="grove-scroll lr-scroll" onPointerUp={ready ? onPointerUp : undefined}
          style={{ flex: 1, overflowY: paged ? 'hidden' : 'auto', overflowX: 'hidden', position: 'relative', touchAction: paged ? 'none' : undefined, background: theme.bg }}>
          <div aria-hidden style={{ height: 'var(--lr-bar-h)' }} />
          {load.kind === 'loading' && <ArticleSkeleton />}
          {load.kind === 'error' && <ErrorState status={load.status} path={path} url={url} title={located?.article.title} summary={located?.article.summary} onRetry={retry} onLibrary={() => navigate(backTo)} inBook={!!book} />}
          {ready && doc && (
            <article style={{ maxWidth: textWidth(prefs) + 2 * margin, margin: '0 auto', padding: `${phone ? 16 : 28}px ${margin}px ${paged ? '100dvh' : phone ? 'calc(96px + env(safe-area-inset-bottom, 0px))' : '120px'}` }}>
              {(located?.article.hasLecture || located?.article.hasLesson || doc.interactive > 0) && (
                <div className="grove-chrome" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                  {located?.article.hasLecture && <a className="lr-pill" href={lectureUrl(located.article.path)} target="_blank" rel="noopener noreferrer"><I.layers size={13} />Narrated lecture ↗</a>}
                  {located?.article.hasLesson && <a className="lr-pill" href={lessonUrl(located.article.path)} target="_blank" rel="noopener noreferrer"><I.cards size={13} />Interactive lesson ↗</a>}
                  {doc.interactive > 0 && <a className="lr-pill" href={url} target="_blank" rel="noopener noreferrer"><I.spark size={13} />{doc.interactive} interactive {doc.interactive === 1 ? 'piece' : 'pieces'} on the interview site ↗</a>}
                </div>
              )}
              <div ref={body} className="lib-prose" data-justify={prefs.justify} data-indent={prefs.paragraphs === 'indented'} style={textStyle}
                onClick={onClick} dangerouslySetInnerHTML={html} />
              {book && chapter ? (
                <ChapterEnd chapter={chapter} prev={prevChapter} next={nextChapter} url={url} line={theme.line} ink={theme.ink} ink2={theme.ink2}
                  marks={marks.length} lockedNext={!!nextChapter && nextChapter.article.access === 'paid' && notConnected(status)}
                  onGo={goChapter} onBook={() => navigate(backTo)} />
              ) : (
                <div className="grove-chrome" style={{ marginTop: 40, paddingTop: 16, borderTop: `1px solid ${theme.line}`, display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', fontSize: 13, color: theme.ink2 }}>
                  <a href={url} target="_blank" rel="noopener noreferrer" style={{ ...secondaryBtn, padding: '0 14px', height: 38, fontSize: 13, textDecoration: 'none', color: theme.ink, borderColor: theme.line }}>Open on the interview site ↗</a>
                </div>
              )}
            </article>
          )}
        </div>

        {turning.covers(theme.bg)}
        {panel && ready && phone && <div aria-hidden onClick={() => setPanel(false)} style={{ position: 'fixed', inset: 0, zIndex: 59, background: 'rgba(0,0,0,0.32)', animation: 'groveFadeIn .2s both' }} />}
        {panel && ready && !phone && <div aria-hidden className="lr-scrim" onClick={() => setPanel(false)} />}
        {panel && ready && doc && path && (
          <SidePanel tab={tab} onTab={setTab} phone={phone} toc={doc.toc} section={section} onJump={jumpTo} marks={marks} onJumpMark={jumpToMark} root={body}
            book={book && chapter ? { book, chapter, progress: bookProgressRows, locked: notConnected(status), onGo: goChapter, onBook: () => navigate(backTo) } : undefined}
            onEdit={(a, r) => { jumpToMark(a); setEditing({ id: a.id, x: r.left - 196, y: r.top - 8, top: r.top }); }}
            onClose={() => setPanel(false)}
            ask={<AskPanel paper={askPaper} subject="article" section={sectionTitle} page={1} seed={askSeed} paperText={articleText} paperPdf={() => Promise.resolve(null)} guideSummary="" onSaveNote={appendNote} />}
            notes={<NotesTab path={path} title={title} group={group} url={url} located={located} marks={marks} onCopied={() => { setToast('Copied'); window.setTimeout(() => setToast(''), 1600); }} />} />
        )}
      </div>

      {sheet && ready && (
        <ReadingSheet prefs={prefs} onPrefs={setPrefs} onClose={() => setSheet(false)}
          actions={{
            hasGuide: false, showGuide: false, onShowGuide: () => {},
            onPanel: (t) => { setTab(t === 'paper' ? 'notes' : t); setPanel(true); setSheet(false); },
            onContents: doc?.toc.length ? () => { setTab('toc'); setPanel(true); setSheet(false); } : undefined,
            highlights: marks.length, collect,
            original: { label: 'Interview site', href: url },
          }} />
      )}
      {lookup && <LookupCard req={lookup} subject="article" onClose={() => setLookup(null)} onAskAI={(q) => askAI(q, 'low')} />}
      {translating && path && <TranslateCard key={`${translating.x}|${translating.text}`} ask={translating} phone={phone} onClose={() => setTranslating(null)}
        onAddKey={() => { setTranslating(null); setTab('ask'); setPanel(true); }}
        onLookup={translating.text.split(/\s+/).length <= 6 ? () => { setLookup({ term: translating.text, x: translating.x, y: translating.y, hint: 'computing', lang: 'en' }); setTranslating(null); } : undefined}
        onSave={async (note) => { const row = await addMark(path, translating.block, translating.text, 'key'); await updateMark(row.id, { note }); setTranslating(null); }} />}
      {pending && (
        <NewHighlight at={pending} short={pending.text.split(/\s+/).length <= 6} phone={phone} onPick={create}
          onCancel={() => { window.getSelection()?.removeAllRanges(); setPending(null); }}
          onTranslate={() => { const { text, x, y, top, block } = pending; window.getSelection()?.removeAllRanges(); setTranslating({ text, x, y, top, block, lang: 'en', title }); setPending(null); }}
          onLookup={() => { window.getSelection()?.removeAllRanges(); setLookup({ term: pending.text, x: pending.x, y: pending.y, hint: 'computing', lang: 'en' }); setPending(null); }}
          onAsk={() => {
            const text = pending.text;
            const where = sectionTitle ? ` in the section "${sectionTitle}"` : '';
            window.getSelection()?.removeAllRanges();
            setPending(null);
            askAI(`Explain this passage${where} in plain words: what it says, why it matters for the topic, and anything a reader might miss.\n\n"${text}"`, 'low');
          }} />
      )}
      {editing && editingAnn && (
        <EditHighlight ann={editingAnn} at={editing} focus={editing.focus} phone={phone} onClose={() => setEditing(null)}
          onTag={(t) => updateMark(editingAnn.id, { tag: t })} onNote={(note) => updateMark(editingAnn.id, { note })} onDelete={() => deleteMark(editingAnn.id)} />
      )}
      {toast && <Toast message={toast} />}
    </div>
  );
}

// ── painting highlights ──

/**
 * Wraps each highlight's quote in <mark> elements inside the rendered article (one per text node it spans), after
 * taking the previous marks out. The quote is looked for from its block onwards (a selection may cross blocks),
 * with whitespace folded; diagrams are skipped.
 */
function paintMarks(root: HTMLElement, marks: Annotation[], flash: string | null) {
  for (const m of [...root.querySelectorAll('mark[data-hl]')]) {
    const parent = m.parentNode!;
    while (m.firstChild) parent.insertBefore(m.firstChild, m);
    parent.removeChild(m);
    parent.normalize();
  }
  const blocks = root.children;
  for (const a of marks) {
    if (!blocks[a.page]) continue;
    const chars: ({ node: Text; at: number } | null)[] = [];
    let flat = '';
    for (let i = a.page; i < Math.min(blocks.length, a.page + 12); i++) {
      if (flat && !flat.endsWith(' ')) { flat += ' '; chars.push(null); }
      const walker = document.createTreeWalker(blocks[i], NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.parentElement?.closest('svg') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT) });
      for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
        const v = n.nodeValue ?? '';
        for (let k = 0; k < v.length; k++) {
          if (/\s/.test(v[k])) { if (flat && !flat.endsWith(' ')) { flat += ' '; chars.push({ node: n, at: k }); } continue; }
          flat += v[k];
          chars.push({ node: n, at: k });
        }
      }
      if (flat.length > 60_000) break;
    }
    const quote = a.text.replace(/\s+/g, ' ').trim();
    let from = flat.indexOf(quote);
    let to = from + quote.length;
    if (from < 0) {
      const near = locateQuote(flat, quote);
      if (!near) continue;
      [from, to] = near;
    }
    // Runs of characters per text node, wrapped last to first so earlier offsets stay valid.
    const runs: { node: Text; start: number; end: number }[] = [];
    for (let k = from; k < to; k++) {
      const c = chars[k];
      if (!c) continue;
      const run = runs[runs.length - 1];
      if (run && run.node === c.node && run.end === c.at) run.end = c.at + 1;
      else runs.push({ node: c.node, start: c.at, end: c.at + 1 });
    }
    runs.reverse().forEach((run, i) => {
      const piece = run.node.splitText(run.start);
      piece.splitText(run.end - run.start);
      const mark = document.createElement('mark');
      mark.dataset.hl = `a:${a.id}`;
      if (a.note.trim()) {
        mark.title = a.note.trim().slice(0, 300);
        // The note dot goes after the highlight's last piece (the first one wrapped here).
        if (i === 0) mark.dataset.note = '';
      }
      mark.style.background = TAG_WASH[a.tag];
      mark.style.setProperty('--mk', PAPER_TAGS[a.tag].color);
      if (flash === a.id) mark.style.outline = '2px solid rgba(0,0,0,0.35)';
      piece.parentNode!.replaceChild(mark, piece);
      mark.appendChild(piece);
    });
  }
}

// ── side panel ──

/** The book an article is a chapter of, for the contents tab. */
interface PanelBook { book: LibBook; chapter: BookChapter; progress: Map<string, ArticleProgress> | null; locked: boolean; onGo: (c: BookChapter) => void; onBook: () => void }

function SidePanel({ tab, onTab, phone, toc, section, onJump, marks, onJumpMark, onEdit, onClose, ask, notes, root, book }: {
  tab: PanelTab; onTab: (t: PanelTab) => void; phone: boolean;
  toc: RenderedArticle['toc']; section: string; onJump: (id: string) => void;
  marks: Annotation[]; onJumpMark: (a: Annotation) => void; onEdit: (a: Annotation, r: DOMRect) => void;
  onClose: () => void; ask: ReactNode; notes: ReactNode; root: React.RefObject<HTMLDivElement | null>;
  book?: PanelBook;
}) {
  const hasContents = toc.length > 0 || !!book;
  const tabs: [PanelTab, string, number?][] = [...(hasContents ? [['toc', 'Contents'] as [PanelTab, string]] : []), ['marks', 'Highlights', marks.length], ['ask', 'Ask AI'], ['notes', 'Notes']];
  const shown = tab === 'toc' && !hasContents ? 'marks' : tab;
  const headings = toc.length > 0 && (
    <nav aria-label="In this chapter" style={book ? { padding: '0 0 6px 38px' } : { padding: '8px 8px 24px' }}>
      {toc.map((t) => (
        <button key={t.id} className="lr-row" aria-current={section === t.id ? 'location' : undefined} onClick={() => onJump(t.id)}
          style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', background: section === t.id ? 'var(--surface-2)' : 'transparent', borderRadius: 9,
            padding: t.depth === 2 ? '9px 10px' : '7px 10px 7px 24px', minHeight: 38, color: section === t.id ? 'var(--ink)' : t.depth === 2 ? 'var(--ink)' : 'var(--ink-2)',
            fontSize: t.depth === 2 ? 14 : 13, fontWeight: section === t.id ? 600 : t.depth === 2 ? 500 : 400, lineHeight: 1.35 }}>
          {t.text}
        </button>
      ))}
    </nav>
  );
  return (
    <aside className="grove-scroll lr-side" role={phone ? 'dialog' : 'complementary'} aria-label="Side panel">
      <div className="grove-chrome" style={{ position: 'sticky', top: 0, background: 'var(--surface)', zIndex: 2, borderBottom: '1px solid var(--line)', padding: phone ? '6px 12px 10px' : '10px 10px 10px 12px' }}>
        <div className="lr-grab"><Grabber /></div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <div role="tablist" aria-label="Side panel" style={{ display: 'flex', flex: 1, minWidth: 0, padding: 2, borderRadius: 10, background: 'var(--surface-2)' }}>
            {tabs.map(([t, label, n]) => (
              <button key={t} role="tab" aria-selected={shown === t} onClick={() => onTab(t)}
                style={{ flex: 1, minWidth: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 5, height: phone ? 36 : 30, padding: '0 6px', border: 'none', borderRadius: 8,
                  fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', background: shown === t ? 'var(--surface)' : 'transparent', color: shown === t ? 'var(--ink)' : 'var(--ink-3)',
                  boxShadow: shown === t ? '0 1px 2px rgba(0,0,0,0.14)' : 'none' }}>
                {label}{n ? <span style={{ fontSize: 11, color: shown === t ? 'var(--accent)' : 'var(--ink-3)', fontVariantNumeric: 'tabular-nums' }}>{n}</span> : null}
              </button>
            ))}
          </div>
          <button className="lr-icon" aria-label="Close panel" title="Close" style={iconBtn} onClick={onClose}><I.close size={16} /></button>
        </div>
      </div>
      {shown === 'toc' && (book ? <BookTab {...book} headings={headings} /> : headings)}
      {shown === 'marks' && <MarksTab marks={marks} root={root} onJump={onJumpMark} onEdit={onEdit} />}
      {shown === 'ask' && ask}
      {shown === 'notes' && notes}
    </aside>
  );
}

/** Contents of a chapter in a book: the book's chapters, this one marked and opened up into its headings. */
function BookTab({ book, chapter, progress, locked, onGo, onBook, headings }: PanelBook & { headings: ReactNode }) {
  const here = useRef<HTMLButtonElement>(null);
  useEffect(() => { here.current?.scrollIntoView({ block: 'center' }); }, []);
  const read = progress ? book.parts.filter((p) => chapterState(progress.get(p.chapter.article.path)) === 'done').length : 0;
  return (
    <div style={{ padding: '10px 8px 24px' }}>
      <button type="button" className="lr-row" onClick={onBook}
        style={{ display: 'flex', alignItems: 'center', gap: 12, width: '100%', textAlign: 'left', border: 'none', background: 'transparent', borderRadius: 10, padding: '8px 10px', marginBottom: 6, color: 'inherit' }}>
        <Cover book={{ ...bookCover(book), title: '', author: '' }} w={34} h={50} radius={3} style={{ boxShadow: '0 1px 0 rgba(0,0,0,0.04), 0 4px 10px -6px rgba(0,0,0,0.45)' }} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontFamily: 'var(--read)', fontSize: 16, lineHeight: 1.25 }}>{book.group.title}</span>
          <span className="grove-chrome" style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-3)', marginTop: 2 }}>
            {chapterLabel(book, chapter)} · {read} of {book.parts.length} read
          </span>
        </span>
        <I.chevron size={15} style={{ color: 'var(--ink-3)', flex: 'none' }} />
      </button>
      <BookContents book={book} progress={progress} current={chapter.article.path} hereLabel="Here" locked={locked} onOpen={onGo} below={headings} activeRef={here} />
    </div>
  );
}

/** The end of a chapter, as the book reader ends one: how many passages were marked, then on to the next chapter. */
function ChapterEnd({ chapter, prev, next, lockedNext, marks, url, line, ink, ink2, onGo, onBook }: {
  chapter: BookChapter; prev?: BookChapter; next?: BookChapter; lockedNext: boolean; marks: number;
  url: string; line: string; ink: string; ink2: string; onGo: (c: BookChapter) => void; onBook: () => void;
}) {
  const quiet: CSSProperties = { ...secondaryBtn, padding: '0 14px', height: 38, fontSize: 13, textDecoration: 'none', color: ink, borderColor: line, maxWidth: '100%' };
  const big: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 8, padding: '12px 20px', borderRadius: 12, border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 14, fontWeight: 600, maxWidth: '100%', textDecoration: 'none' };
  const ellipsis: CSSProperties = { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' };
  return (
    <div className="grove-chrome lr-end" style={{ marginTop: 64, paddingTop: 32, borderTop: `1px solid ${line}`, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 16, textAlign: 'center', fontSize: 14, color: ink2 }}>
      <div className="eyebrow">End of chapter {chapter.label}</div>
      <div style={{ fontFamily: 'var(--read)', fontSize: 19, maxWidth: 360, lineHeight: 1.4, color: ink }}>
        You marked {marks} passage{marks === 1 ? '' : 's'} here.
      </div>
      {next && lockedNext ? (
        <div style={{ display: 'grid', gap: 10, justifyItems: 'center', maxWidth: 420 }}>
          <div style={{ fontSize: 13.5, lineHeight: 1.5 }}>
            Next is chapter {next.label}, <span style={{ color: ink }}>{next.article.title}</span>. It is for subscribers: connect your interview account to read it.
          </div>
          <a href={connectHref(libRoute(next.article.path))} style={big}><I.link size={16} /> Connect to read</a>
        </div>
      ) : next ? (
        <button type="button" onClick={() => onGo(next)} style={big}>
          <span style={ellipsis}>Next: {next.article.title}</span> <I.arrowRight size={16} />
        </button>
      ) : (
        <button type="button" onClick={onBook} style={big}>
          Finish book <I.check size={16} />
        </button>
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 8 }}>
        {prev && <button type="button" onClick={() => onGo(prev)} style={quiet}><I.back size={14} /><span style={ellipsis}>Previous: {prev.article.title}</span></button>}
        <button type="button" onClick={onBook} style={quiet}>Contents</button>
        <a href={url} target="_blank" rel="noopener noreferrer" style={quiet}>Open on the interview site ↗</a>
      </div>
    </div>
  );
}

/** The heading a block sits under (for the highlights list). */
function sectionOf(root: HTMLElement | null, block: number) {
  const kids = root?.children;
  if (!kids) return '';
  for (let i = Math.min(block, kids.length - 1); i >= 0; i--) if (/^H[1-4]$/.test(kids[i].tagName)) return kids[i].textContent ?? '';
  return '';
}

function MarksTab({ marks, root, onJump, onEdit }: { marks: Annotation[]; root: React.RefObject<HTMLDivElement | null>; onJump: (a: Annotation) => void; onEdit: (a: Annotation, r: DOMRect) => void }) {
  const [filter, setFilter] = useState<PaperTag | ''>('');
  const shown = filter ? marks.filter((a) => a.tag === filter) : marks;
  const used = TAGS.filter((t) => marks.some((a) => a.tag === t));
  const pill = (on: boolean): CSSProperties => ({ display: 'inline-flex', alignItems: 'center', gap: 6, height: 30, padding: '0 10px', borderRadius: 15, border: `1px solid ${on ? 'var(--ink-3)' : 'var(--line)'}`, background: on ? 'var(--surface-2)' : 'transparent', color: 'var(--ink)', fontSize: 12.5, fontWeight: on ? 600 : 500 });
  if (!marks.length) {
    return (
      <div style={{ padding: '28px 22px', textAlign: 'center', color: 'var(--ink-2)' }}>
        <div style={{ display: 'flex', justifyContent: 'center', color: 'var(--ink-3)', marginBottom: 10 }}><I.highlight size={26} /></div>
        <div style={{ fontFamily: 'var(--read)', fontSize: 18, color: 'var(--ink)' }}>No highlights yet</div>
        <p style={{ fontSize: 13.5, lineHeight: 1.55, margin: '8px 0 0' }}>Select text to mark it as a key point, a question, an idea or a doubt, and add a note.</p>
      </div>
    );
  }
  return (
    <div style={{ padding: '10px 10px 24px' }}>
      {used.length > 1 && (
        <div className="grove-chrome" style={{ display: 'flex', gap: 5, flexWrap: 'wrap', margin: '0 2px 8px' }}>
          <button aria-pressed={!filter} style={pill(!filter)} onClick={() => setFilter('')}>All {marks.length}</button>
          {used.map((t) => (
            <button key={t} aria-pressed={filter === t} style={pill(filter === t)} onClick={() => setFilter(filter === t ? '' : t)}>
              <span style={{ width: 9, height: 9, borderRadius: 5, background: PAPER_TAGS[t].color }} />{PAPER_TAGS[t].label} <span style={{ color: 'var(--ink-3)' }}>{marks.filter((a) => a.tag === t).length}</span>
            </button>
          ))}
        </div>
      )}
      {shown.map((a) => {
        const where = sectionOf(root.current, a.page);
        return (
          <div key={a.id} className="lr-row" style={{ padding: '10px 10px', borderRadius: 10, cursor: 'pointer', marginBottom: 2 }} onClick={() => onJump(a)}>
            <div className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--ink-3)', marginBottom: 4, minWidth: 0 }}>
              <span style={{ width: 9, height: 9, borderRadius: 5, background: PAPER_TAGS[a.tag].color, flex: 'none' }} />
              <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{PAPER_TAGS[a.tag].label}{where ? ` · ${where}` : ''}</span>
              <button aria-label="Edit highlight" style={{ ...linkBtn, fontSize: 12, padding: '4px 6px', margin: '-4px -6px -4px auto', flex: 'none' }}
                onClick={(e) => { e.stopPropagation(); onEdit(a, e.currentTarget.getBoundingClientRect()); }}>Edit</button>
            </div>
            <div role="button" tabIndex={0} aria-label={`Show in the article: ${a.text.slice(0, 80)}`} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onJump(a); } }}
              style={{ fontFamily: 'var(--read)', fontSize: 14.5, lineHeight: 1.42, color: 'var(--ink)', display: '-webkit-box', WebkitLineClamp: 4, WebkitBoxOrient: 'vertical', overflow: 'hidden', borderRadius: 4 }}>{a.text}</div>
            {a.note.trim() && <div style={{ fontSize: 13, color: 'var(--ink-2)', marginTop: 5, lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>{a.note}</div>}
          </div>
        );
      })}
    </div>
  );
}

function notesMarkdown(title: string, group: string, url: string, note: string, marks: Annotation[]) {
  const head = `# ${title}\n\n${[group ? `Interview library, ${group}` : 'Interview library', url].join(': ')}\n`;
  const mine = note.trim() ? `\n## My notes\n\n${note.trim()}\n` : '';
  const list = marks.length
    ? `\n## Highlights\n\n${marks.map((a) => `- ${PAPER_TAGS[a.tag].label}: "${a.text.replace(/\s+/g, ' ').trim()}"${a.note.trim() ? `\n  - ${a.note.trim().replace(/\n+/g, ' ')}` : ''}`).join('\n')}\n`
    : '';
  return head + mine + list;
}

function NotesTab({ path, title, group, url, located, marks, onCopied }: { path: string; title: string; group: string; url: string; located: Located | null; marks: Annotation[]; onCopied: () => void }) {
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => { getArticleNote(path).then(setNote); }, [path]);
  useEffect(() => {
    if (note === null) return;
    const t = window.setTimeout(() => saveArticleNote(path, note), 600);
    return () => window.clearTimeout(t);
  }, [note, path]);
  const md = () => notesMarkdown(title, group, url, note ?? '', marks);
  const copy = async () => { try { await navigator.clipboard.writeText(md()); onCopied(); } catch { /* clipboard blocked */ } };
  const download = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([md()], { type: 'text/markdown' }));
    a.download = `${path.split('/').pop()!.replace(/\.md$/, '')}-notes.md`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const links: [string, string][] = [
    ['On the interview site', url],
    ...(located?.article.hasLecture ? [['Narrated lecture', lectureUrl(path)] as [string, string]] : []),
    ...(located?.article.hasLesson ? [['Interactive lesson', lessonUrl(path)] as [string, string]] : []),
  ];
  return (
    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div>
        <div className="eyebrow" style={{ fontSize: 10, marginBottom: 6 }}>{located?.shelf?.title ?? 'Interview library'}</div>
        <div style={{ fontFamily: 'var(--read)', fontSize: 18, lineHeight: 1.3 }}>{title}</div>
        {group && <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 4 }}>{group}</div>}
        {located?.article.summary && <p style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--ink-2)', margin: '8px 0 0' }}>{located.article.summary}</p>}
      </div>
      <div className="grove-chrome" style={{ border: '1px solid var(--line)', borderRadius: 12, overflow: 'hidden' }}>
        {links.map(([label, href], i) => (
          <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="lr-row"
            style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 42, padding: '0 12px', fontSize: 13.5, color: 'var(--ink)', fontWeight: 500, textDecoration: 'none', borderTop: i ? '1px solid var(--line)' : 'none' }}>
            <span style={{ flex: 1 }}>{label}</span><span aria-hidden style={{ color: 'var(--ink-3)' }}>↗</span>
          </a>
        ))}
      </div>
      <div>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>My notes</div>
        <textarea aria-label="My notes on this article" value={note ?? ''} onChange={(e) => setNote(e.target.value)} rows={9}
          placeholder="What it says, what you would say in the interview, what to look up"
          style={{ ...fieldStyle, fontSize: 13.5, lineHeight: 1.5, resize: 'vertical' }} />
      </div>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button style={{ ...secondaryBtn, padding: '8px 12px', fontSize: 13 }} onClick={copy}><I.doc size={14} />Copy as Markdown</button>
        <button style={{ ...secondaryBtn, padding: '8px 12px', fontSize: 13 }} onClick={download}><I.upload size={14} style={{ transform: 'rotate(180deg)' }} />Download .md</button>
      </div>
    </div>
  );
}

// ── states ──

function ArticleSkeleton() {
  return (
    <div aria-busy="true" aria-label="Opening the article" style={{ maxWidth: 680, margin: '0 auto', padding: '32px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
      <Skeleton h={28} w="78%" />
      <Skeleton h={12} w="40%" style={{ marginBottom: 16 }} />
      {Array.from({ length: 18 }, (_, k) => <Skeleton key={k} h={13} w={k % 6 === 5 ? '55%' : '100%'} style={{ marginBottom: k % 6 === 5 ? 16 : 0 }} />)}
    </div>
  );
}

function ErrorState({ status, path, url, title, summary, onRetry, onLibrary, inBook }: {
  status: number; path: string | null; url: string; title?: string; summary?: string; onRetry: () => void; onLibrary: () => void; inBook?: boolean;
}) {
  const offline = status === 0 && typeof navigator !== 'undefined' && navigator.onLine === false;
  const back = <button style={{ ...secondaryBtn, fontSize: 13.5, padding: '11px 16px' }} onClick={onLibrary}>{inBook ? 'Back to the book' : 'Back to the library'}</button>;
  const external = (label: string, primary = false) => (
    <a href={url} target="_blank" rel="noopener noreferrer" style={{ ...(primary ? primaryBtn : secondaryBtn), textDecoration: 'none', fontSize: 13.5, padding: '11px 16px' }}>{label} ↗</a>
  );
  const preview = (title || summary) && (
    <div style={{ textAlign: 'left', margin: '16px 0 0', padding: '12px 14px', borderRadius: 12, background: 'var(--surface-2)' }}>
      {title && <div style={{ fontFamily: 'var(--read)', fontSize: 16, lineHeight: 1.3 }}>{title}</div>}
      {summary && <div style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.5, marginTop: 4 }}>{summary}</div>}
    </div>
  );
  if (status === 401) {
    return (
      <StateCard title="Connect your interview account to read this" body="This article is for subscribers. Connect the interview account whose plan includes it: Grove gets read-only access to library articles, nothing else." extra={preview}>
        <a href={connectHref(path ? libRoute(path) : undefined)} style={{ ...primaryBtn, textDecoration: 'none', fontSize: 13.5, padding: '11px 18px' }}><I.link size={15} />Connect</a>
        {back}
      </StateCard>
    );
  }
  if (status === 402) {
    return (
      <StateCard title="Your plan does not include this article" body="Your interview account is connected, but its plan does not cover this one. You can see what each plan includes on the interview site." extra={preview}>
        {external('Open it on the interview site', true)}
        {back}
      </StateCard>
    );
  }
  if (status === 404) {
    return (
      <StateCard title="This article is not in the library" body="The link may be out of date, or the article has moved. Find it again in the library.">
        <button style={{ ...primaryBtn, fontSize: 13.5, padding: '11px 18px' }} onClick={onLibrary}>Go to the library</button>
      </StateCard>
    );
  }
  if (status === 429) {
    return (
      <StateCard title="Too many articles at once" body="The interview site limits how quickly one account can open articles. Wait a minute, then try again.">
        <button style={{ ...primaryBtn, fontSize: 13.5, padding: '11px 18px' }} onClick={onRetry}><I.refresh size={15} />Try again</button>
        {back}
      </StateCard>
    );
  }
  if (offline) {
    return (
      <StateCard title="You're offline" body="Library articles are not kept on this device. Connect to the internet and try again. Your highlights and notes are still here.">
        <button style={{ ...primaryBtn, fontSize: 13.5, padding: '11px 18px' }} onClick={onRetry}><I.refresh size={15} />Try again</button>
      </StateCard>
    );
  }
  if (status === 503) {
    return (
      <StateCard title="The interview library is not available right now" body="Grove could not reach the interview library. Try again in a moment, or read the article on the interview site.">
        <button style={{ ...primaryBtn, fontSize: 13.5, padding: '11px 18px' }} onClick={onRetry}><I.refresh size={15} />Try again</button>
        {external('Open it on the interview site')}
      </StateCard>
    );
  }
  return (
    <StateCard title="The library did not answer" body="The interview site could not send this article just now. Try again in a moment.">
      <button style={{ ...primaryBtn, fontSize: 13.5, padding: '11px 18px' }} onClick={onRetry}><I.refresh size={15} />Try again</button>
      {external('Open it on the interview site')}
    </StateCard>
  );
}

function StateCard({ title, body, children, extra }: { title: string; body: string; children?: ReactNode; extra?: ReactNode }) {
  return (
    <div style={{ padding: '0 16px' }}>
      <div role="status" style={{ maxWidth: 520, margin: 'max(40px, 10vh) auto', padding: '28px 24px', borderRadius: 18, background: 'var(--surface)', border: '1px solid var(--line)', textAlign: 'center' }}>
        <div style={{ fontFamily: 'var(--read)', fontSize: 21, lineHeight: 1.25 }}>{title}</div>
        <p style={{ fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.55, margin: '10px 0 0' }}>{body}</p>
        {extra}
        {children && <div className="grove-chrome" style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 18 }}>{children}</div>}
      </div>
    </div>
  );
}

const PanelIcon = () => (
  <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><path d="M14.5 4.5v15M17 8.5h1M17 11.5h1" />
  </svg>
);

const rootStyle: CSSProperties = { height: '100dvh', display: 'flex', flexDirection: 'column', background: 'var(--bg)', position: 'relative', overflow: 'hidden' };
const barStyle: CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 2, padding: 'env(safe-area-inset-top, 0px) 8px 0 4px', boxSizing: 'content-box', height: BAR_H,
  borderBottom: '1px solid var(--line)', background: 'var(--surface)', flex: 'none', transition: 'transform .22s cubic-bezier(.2,.8,.2,1)',
};
const iconBtn: CSSProperties = { width: 40, height: 40, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--ink-2)', display: 'grid', placeItems: 'center', padding: 0, flex: 'none', textDecoration: 'none' };
const badge: CSSProperties = {
  position: 'absolute', top: 2, right: 0, minWidth: 16, height: 16, padding: '0 4px', borderRadius: 8, background: 'var(--accent)', color: 'var(--accent-ink)',
  fontSize: 10, fontWeight: 700, lineHeight: '16px', textAlign: 'center', fontVariantNumeric: 'tabular-nums',
};

/**
 * The reader's chrome (as the paper reader's) and the article's typography. Prose colours come from the reading
 * theme (--lp-*); code, tables, diagrams and highlights follow it. Diagram class names are the interview app's.
 */
const READER_CSS = `
.lib-reader { --lr-bar-h: calc(${BAR_H}px + env(safe-area-inset-top, 0px)); }
.lib-reader .lr-bar { transition: transform .22s cubic-bezier(.2,.8,.2,1); }
.lib-reader .lr-icon { transition: background .12s, color .12s; }
.lib-reader .lr-icon:hover { background: var(--surface-2); }
.lib-reader .lr-icon[aria-pressed="true"], .lib-reader .lr-icon[aria-expanded="true"] { background: var(--surface-2); color: var(--accent) !important; }
.lib-reader .lr-row { transition: background .12s; }
.lib-reader .lr-row:hover, .lib-reader .lr-row:active { background: var(--surface-2) !important; }
.lib-reader .lr-scroll { overscroll-behavior: contain; }
.lib-reader .lr-side { padding-top: var(--lr-bar-offset); transition: padding-top .22s cubic-bezier(.2,.8,.2,1); width: 360px; flex: none; border-left: 1px solid var(--line); background: var(--surface); overflow-y: auto; display: flex; flex-direction: column; overscroll-behavior: contain; }
.lib-reader .lr-grab { display: none; }
.lib-reader .lr-scrim { display: none; }
.lib-reader .lr-pill { display: inline-flex; align-items: center; gap: 6px; min-height: 32px; padding: 0 11px; border-radius: 16px; border: 1px solid var(--lp-line, var(--line));
  color: var(--lp-ink2, var(--ink-2)); font-size: 12.5px; font-weight: 600; text-decoration: none; font-family: var(--ui); }
@media (max-width: 900px) {
  .lib-reader .lr-side { position: fixed; top: var(--lr-bar-offset); padding-top: 0; transition: top .22s cubic-bezier(.2,.8,.2,1); right: 0; bottom: 0; width: min(380px, 100vw); z-index: 60; box-shadow: -18px 0 40px -20px rgba(0,0,0,0.4); animation: groveDrawerIn .24s cubic-bezier(.2,.8,.2,1) both; }
  .lib-reader .lr-scrim { display: block; position: fixed; left: 0; right: 0; bottom: 0; top: var(--lr-bar-offset); z-index: 59; background: rgba(0,0,0,0.14); animation: groveFadeIn .2s both; }
}
@media (max-width: 760px) {
  .lib-reader .lr-wide { display: none !important; }
  .lib-reader .grove-scroll::-webkit-scrollbar { display: none; }
}
@media (max-width: 640px) {
  .lib-reader .lr-side { top: auto; left: 0; right: 0; width: auto !important; height: 88dvh; border-left: none; border-top: 1px solid var(--line-2); border-radius: 18px 18px 0 0; box-shadow: 0 -18px 40px -20px rgba(0,0,0,0.45); animation: groveSheetUp .26s cubic-bezier(.2,.8,.2,1) both; padding-bottom: env(safe-area-inset-bottom, 0px); }
  .lib-reader .lr-grab { display: block; }
  .lib-reader .lr-scrim { display: none; }
}

.lib-prose { color: var(--lp-ink); overflow-wrap: break-word; --lp-code: color-mix(in srgb, var(--lp-ink) 6%, var(--lp-bg)); }
.lib-prose > * { margin-top: 0; margin-bottom: 1em; }
.lib-prose p, .lib-prose li { hyphens: auto; -webkit-hyphens: auto; }
.lib-prose[data-justify="true"] p, .lib-prose[data-justify="true"] li { text-align: justify; }
.lib-prose[data-indent="true"] > p { margin-bottom: 0; }
.lib-prose[data-indent="true"] > p + p { text-indent: 1.5em; }
.lib-prose[data-indent="true"] > p:has(+ :not(p)) { margin-bottom: 1em; }
.lib-prose h1, .lib-prose h2, .lib-prose h3, .lib-prose h4, .lib-prose h5, .lib-prose h6 { line-height: 1.28; font-weight: 600; scroll-margin-top: 16px; hyphens: manual; text-align: left; }
.lib-prose h1 { font-size: 1.62em; letter-spacing: -0.01em; margin: 0.1em 0 0.7em; }
.lib-prose h2 { font-size: 1.3em; margin: 1.7em 0 0.55em; }
.lib-prose h3 { font-size: 1.1em; margin: 1.4em 0 0.4em; }
.lib-prose h4, .lib-prose h5, .lib-prose h6 { font-size: 1em; margin: 1.2em 0 0.3em; font-weight: 650; }
.lib-prose h1, .lib-prose h2, .lib-prose h3, .lib-prose h4 { scroll-margin-top: calc(var(--lr-bar-h) + 12px); }
.lib-prose a { color: var(--accent); text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 2px; }
.lib-prose ul, .lib-prose ol { padding-left: 1.4em; }
.lib-prose li { margin: 0.3em 0; }
.lib-prose li > p { margin: 0.3em 0; }
.lib-prose blockquote { margin-left: 0; margin-right: 0; padding: 0.1em 0 0.1em 1em; border-left: 3px solid var(--lp-line); color: var(--lp-ink2); }
.lib-prose hr { border: none; border-top: 1px solid var(--lp-line); margin: 2em 0; }
.lib-prose strong { font-weight: 650; }
.lib-prose code { font-family: var(--mono); font-size: 0.8em; background: var(--lp-code); padding: 0.12em 0.36em; border-radius: 5px; overflow-wrap: anywhere; }
.lib-prose pre { font-family: var(--mono); font-size: max(12px, 0.74em); line-height: 1.55; background: var(--lp-code); border: 1px solid var(--lp-line); border-radius: 10px;
  padding: 12px 14px; overflow-x: auto; white-space: pre; tab-size: 4; text-align: left; hyphens: manual; overscroll-behavior-x: contain; }
.lib-prose pre code { background: none; padding: 0; font-size: inherit; border-radius: 0; overflow-wrap: normal; }
.lib-prose pre[data-lang]::before { content: attr(data-lang); display: block; font-family: var(--ui); font-size: 11px; letter-spacing: 0.06em; text-transform: uppercase; color: var(--lp-ink2); margin-bottom: 8px; }
.lib-prose .lib-table { overflow-x: auto; border: 1px solid var(--lp-line); border-radius: 10px; margin: 1.2em 0; overscroll-behavior-x: contain; }
.lib-prose table { border-collapse: collapse; width: 100%; font-size: 0.84em; line-height: 1.45; font-family: var(--ui); }
.lib-prose th, .lib-prose td { padding: 8px 11px; border-bottom: 1px solid var(--lp-line); text-align: left; vertical-align: top; hyphens: manual; }
.lib-prose th { font-weight: 600; background: var(--lp-code); }
.lib-prose tr:last-child td { border-bottom: none; }
.lib-prose .lib-image-link { font-family: var(--ui); font-size: 0.85em; }
.lib-prose .lib-interactive { border: 1px solid var(--lp-line); border-radius: 12px; padding: 12px 14px; background: var(--lp-code); font-family: var(--ui); line-height: 1.45; margin: 1.2em 0; }
.lib-prose .lib-interactive-kind { font-size: 10.5px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; color: var(--lp-ink2); }
.lib-prose .lib-interactive-title { font-family: var(--read); font-size: 17px; margin-top: 4px; color: var(--lp-ink); }
.lib-prose .lib-interactive-detail { font-size: 13px; color: var(--lp-ink2); margin-top: 2px; }
.lib-prose .lib-interactive-link { display: inline-flex; align-items: center; min-height: 36px; margin-top: 10px; padding: 0 14px; border-radius: 10px; background: var(--accent);
  color: var(--accent-ink); font-size: 13px; font-weight: 600; text-decoration: none; -webkit-user-select: none; user-select: none; }
.lib-prose .lib-interactive-link::after { content: ' ↗'; white-space: pre; }
.lib-prose mark[data-hl] { color: inherit; border-radius: 3px; cursor: pointer; padding: 0 1px; transition: outline .2s; }
.lib-prose mark[data-note]::after { content: ''; display: inline-block; width: 6px; height: 6px; border-radius: 3px; background: var(--mk); margin-left: 2px; vertical-align: super; }
.lib-prose ::selection { background: var(--hl); }

/* Hand-written SVG diagrams: their class names pick colours from the reading theme. */
.lib-prose figure.lib-svg { margin: 1.4em 0; padding: 16px 12px; overflow-x: auto; border: 1px solid var(--lp-line); border-radius: 12px; overscroll-behavior-x: contain;
  background: color-mix(in srgb, var(--lp-ink) 3%, var(--lp-bg));
  --d-ink: var(--lp-ink); --d-muted: var(--lp-ink2); --d-line: var(--lp-line); --d-strong: color-mix(in srgb, var(--lp-ink2) 55%, var(--lp-bg));
  --d-surface: var(--lp-bg); --d-surface-2: var(--lp-code); --d-accent: var(--accent); --d-accent-soft: color-mix(in srgb, var(--accent) 16%, var(--lp-bg));
  --d-ok: var(--tag-idea); --d-warn: #C9A03A; --d-risk: #C2554D; }
.lib-svg svg { display: block; margin: 0 auto; max-width: 100%; height: auto; min-width: min(520px, var(--fig-w, 520px)); font-family: var(--ui); }
.lib-svg text { fill: var(--d-ink); font-size: 13px; }
.lib-svg .t-sm { font-size: 11.5px; fill: var(--d-muted); }
.lib-svg .t-b { font-weight: 600; }
.lib-svg .t-lg { font-size: 14px; font-weight: 600; }
.lib-svg .t-mono { font-family: var(--mono); font-size: 12px; }
.lib-svg .t-accent { fill: var(--d-accent); } .lib-svg .t-ok { fill: var(--d-ok); } .lib-svg .t-warn { fill: var(--d-warn); } .lib-svg .t-risk { fill: var(--d-risk); } .lib-svg .t-muted { fill: var(--d-muted); }
.lib-svg .box { fill: var(--d-surface-2); stroke: var(--d-strong); stroke-width: 1.5; }
.lib-svg .box.accent { fill: var(--d-accent-soft); stroke: var(--d-accent); }
.lib-svg .box.ok { fill: color-mix(in srgb, var(--d-ok) 16%, var(--lp-bg)); stroke: var(--d-ok); }
.lib-svg .box.warn { fill: color-mix(in srgb, var(--d-warn) 16%, var(--lp-bg)); stroke: var(--d-warn); }
.lib-svg .box.risk { fill: color-mix(in srgb, var(--d-risk) 16%, var(--lp-bg)); stroke: var(--d-risk); }
.lib-svg .box.plain { fill: var(--d-surface); } .lib-svg .box.ghost { fill: none; stroke-dasharray: 5 4; }
.lib-svg .group { fill: none; stroke: var(--d-strong); stroke-width: 1; stroke-dasharray: 6 5; }
.lib-svg .band { fill: var(--d-surface-2); stroke: none; }
.lib-svg .ln { stroke: var(--d-muted); stroke-width: 1.5; fill: none; }
.lib-svg .ln.accent { stroke: var(--d-accent); } .lib-svg .ln.ok { stroke: var(--d-ok); } .lib-svg .ln.warn { stroke: var(--d-warn); } .lib-svg .ln.risk { stroke: var(--d-risk); }
.lib-svg .ln.dash { stroke-dasharray: 5 4; } .lib-svg .ln.thick { stroke-width: 2.5; } .lib-svg .ln.faint { stroke: var(--d-strong); stroke-width: 1; }
.lib-svg .grid { stroke: var(--d-line); stroke-width: 1; }
.lib-svg .ah { fill: var(--d-muted); } .lib-svg .ah.accent { fill: var(--d-accent); } .lib-svg .ah.ok { fill: var(--d-ok); } .lib-svg .ah.warn { fill: var(--d-warn); } .lib-svg .ah.risk { fill: var(--d-risk); }
.lib-svg .bar { fill: var(--d-accent); } .lib-svg .bar.muted { fill: var(--d-strong); } .lib-svg .bar.ok { fill: var(--d-ok); } .lib-svg .bar.warn { fill: var(--d-warn); } .lib-svg .bar.risk { fill: var(--d-risk); }
.lib-svg .dot { fill: var(--d-accent); } .lib-svg .dot.ok { fill: var(--d-ok); } .lib-svg .dot.warn { fill: var(--d-warn); } .lib-svg .dot.risk { fill: var(--d-risk); } .lib-svg .dot.muted { fill: var(--d-muted); }
.lib-svg .hl { fill: var(--d-accent-soft); stroke: none; }
.lib-svg .anim-flow { stroke-dasharray: 6 6; animation: libFlow 1.2s linear infinite; }
.lib-svg .anim-flow.slow { animation-duration: 2.4s; } .lib-svg .anim-flow.reverse { animation-direction: reverse; }
.lib-svg .anim-pulse { animation: libPulse 1.8s ease-in-out infinite; transform-box: fill-box; transform-origin: center; }
.lib-svg .anim-blink { animation: libBlink 1.2s step-end infinite; }
${Array.from({ length: 10 }, (_, i) => `.lib-svg svg.anim-steps .step-${i + 1} { animation: libStep${i + 1} 14.4s ease-out infinite; }
@keyframes libStep${i + 1} { 0%, ${(i * 8.33).toFixed(1)}% { opacity: .08; } ${(i * 8.33 + 2.8).toFixed(1)}%, 96% { opacity: 1; } 100% { opacity: .08; } }`).join('\n')}
@keyframes libFlow { to { stroke-dashoffset: -24; } }
@keyframes libPulse { 0%, 100% { opacity: 1; transform: scale(1); } 50% { opacity: .55; transform: scale(1.04); } }
@keyframes libBlink { 50% { opacity: .25; } }
.lib-svg.animated { cursor: pointer; }
.lib-svg.paused * { animation-play-state: paused !important; }
@media (prefers-reduced-motion: reduce) { .lib-svg * { animation: none !important; opacity: 1 !important; } }

/* Code colours: the theme's tag colours, lifted on dark pages. */
.lib-reader { --hl-kw: var(--tag-question); --hl-str: var(--tag-idea); --hl-num: var(--tag-beautiful); --hl-fn: var(--tag-important); }
.lib-reader[data-dark="true"] { --hl-kw: color-mix(in srgb, var(--tag-question) 62%, white); --hl-str: color-mix(in srgb, var(--tag-idea) 62%, white);
  --hl-num: color-mix(in srgb, var(--tag-beautiful) 70%, white); --hl-fn: color-mix(in srgb, var(--tag-important) 60%, white); }
.lib-prose .hljs-keyword, .lib-prose .hljs-built_in, .lib-prose .hljs-type, .lib-prose .hljs-literal, .lib-prose .hljs-selector-tag { color: var(--hl-kw); }
.lib-prose .hljs-string, .lib-prose .hljs-regexp, .lib-prose .hljs-attr, .lib-prose .hljs-symbol { color: var(--hl-str); }
.lib-prose .hljs-number, .lib-prose .hljs-meta, .lib-prose .hljs-variable.language_ { color: var(--hl-num); }
.lib-prose .hljs-title, .lib-prose .hljs-title.function_, .lib-prose .hljs-title.class_, .lib-prose .hljs-section, .lib-prose .hljs-name { color: var(--hl-fn); }
.lib-prose .hljs-comment, .lib-prose .hljs-quote { color: var(--lp-ink2); font-style: italic; }
.lib-prose .hljs-addition { color: var(--hl-str); } .lib-prose .hljs-deletion { color: var(--hl-num); }
.lib-prose .hljs-emphasis { font-style: italic; } .lib-prose .hljs-strong { font-weight: 700; }
@media (prefers-reduced-motion: reduce) { .lib-reader *, .lib-reader *::before { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; } }
`;
