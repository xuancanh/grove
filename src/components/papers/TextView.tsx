/**
 * Text view: the PDF reflowed into readable text that fits any screen. Pages are reflowed lazily as they come near
 * the viewport (see src/lib/papers/reflow.ts). Guide notes and your highlights are found by their quotes, so they
 * show here as well as on the page view; a scanned page (no text layer) is shown as an image instead.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { OPS, type PDFDocumentProxy } from 'pdfjs-dist';
import { reflowPage, hasText, documentBodySize, type Block, type Region, type Style } from '../../lib/papers/reflow';
import { GUIDE_KINDS, locateQuote, type GuideMark } from '../../lib/papers/guide';
import { PAPER_TAGS, TAG_WASH, type Annotation } from '../../lib/papers/store';
import { I } from '../icons';
import { TEXT_FONTS, TEXT_THEMES, TEXT_WIDTHS, type TextPrefs } from './ReadingSheet';

type PageState = { kind: 'text'; blocks: Block[] } | { kind: 'scan'; src: string; w: number; h: number };

export function TextView({ doc, pages, marks, anns, showGuide, dark, prefs, flash, onGuide, onAnn, onViewPage, onShift }: {
  doc: PDFDocumentProxy;
  pages: number;
  marks: GuideMark[];
  anns: Annotation[];
  showGuide: boolean;
  dark: boolean;
  prefs: TextPrefs;
  flash: string | null;
  onGuide: (m: GuideMark, x: number, y: number) => void;
  onAnn: (a: Annotation, x: number, y: number) => void;
  onViewPage: (n: number) => void;
  /** Called just before the view scrolls itself to keep the reader's place (not a scroll by the reader). */
  onShift?: () => void;
}) {
  const jobs = useRef(new Map<number, Promise<PageState>>());
  const [done, setDone] = useState<Map<number, PageState>>(() => new Map());
  const [near, setNear] = useState<Set<number>>(() => new Set([1, 2]));
  const root = useRef<HTMLDivElement>(null);
  const bodySize = useRef<{ doc: PDFDocumentProxy; size: Promise<number | undefined> } | null>(null);
  /** The element at the top of the screen and where it sits in the scrolled content (see below). */
  const anchor = useRef<Anchor | null>(null);
  const shifted = useRef(onShift);
  useEffect(() => { shifted.current = onShift; });

  // Reflow pages as they come within a couple of screens of the viewport.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      const add = entries.filter((e) => e.isIntersecting).map((e) => +(e.target as HTMLElement).dataset.page!);
      if (add.length) setNear((s) => new Set([...s, ...add]));
    }, { rootMargin: '200% 0px' });
    el.querySelectorAll('[data-page]').forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [pages]);

  // One reflow job per page, shared by every run of the effect (React may run it twice), so no page is skipped.
  useEffect(() => {
    let live = true;
    // The document's body text size, read once from a few pages, so a page of references or footnotes still knows
    // which of its lines are prose.
    if (bodySize.current?.doc !== doc) bodySize.current = { doc, size: documentBodySize(doc).catch(() => undefined) };
    const body = bodySize.current.size;
    // A page shown as itself: a scan, a page whose text is not words, or one the reflow could not read.
    const asImage = async (n: number): Promise<PageState> => {
      const page = await doc.getPage(n);
      const vp = page.getViewport({ scale: 1.6 });
      const canvas = document.createElement('canvas');
      canvas.width = vp.width;
      canvas.height = vp.height;
      await page.render({ canvas, viewport: vp }).promise;
      return { kind: 'scan', src: canvas.toDataURL('image/jpeg', 0.82), w: vp.width, h: vp.height };
    };
    const job = (n: number) => {
      let p = jobs.current.get(n);
      if (!p) {
        p = (async (): Promise<PageState> => {
          try {
            const page = await doc.getPage(n);
            const blocks = await reflowPage(page, OPS, { body: await body });
            if (hasText(blocks)) return { kind: 'text', blocks };
          } catch { /* fall back to the page itself */ }
          return asImage(n);
        })();
        jobs.current.set(n, p);
        p.catch(() => jobs.current.delete(n));
      }
      return p;
    };
    for (const n of [...near].sort((a, b) => a - b)) {
      job(n).then((state) => {
        if (!live) return;
        anchor.current = findAnchor(root.current);
        setDone((prev) => (prev.has(n) ? prev : new Map(prev).set(n, state)));
      }).catch(() => undefined);
    }
    return () => { live = false; };
  }, [near, doc]);

  // Pages above the screen grow from their placeholder to their full height as they are reflowed (after a jump to a
  // page, or when reading back up), and the text grows or shrinks when the reading options change. The text being
  // read must not move: the element at the top of the screen (noted as the reader scrolls, and again just before a
  // page arrives) is put back where it was. Its place is kept in content coordinates, so scrolling in between is
  // never undone. Done by hand for every browser alike: iOS Safari has no scroll anchoring, and the browser's own is
  // turned off on the text so the two never both adjust.
  useEffect(() => {
    const sc = scrollerOf(root.current);
    if (!sc) return;
    let frame = 0;
    const note = () => { frame = 0; anchor.current = findAnchor(root.current); };
    const onScroll = () => { if (!frame) frame = requestAnimationFrame(note); };
    sc.addEventListener('scroll', onScroll, { passive: true });
    return () => { sc.removeEventListener('scroll', onScroll); cancelAnimationFrame(frame); };
  }, []);
  useLayoutEffect(() => {
    const a = anchor.current;
    const sc = scrollerOf(root.current);
    if (!a || !sc || !a.el.isConnected) return;
    const moved = contentTop(sc, a.el) - a.at;
    if (Math.abs(moved) >= 1) { shifted.current?.(); sc.scrollTop += moved; }
    anchor.current = findAnchor(root.current);
  }, [done, prefs.size, prefs.font, prefs.lineHeight, prefs.width, prefs.paragraphs, prefs.justify]);

  // Pictures of the page (figures, scans) are dimmed whenever the text is on the night theme, chosen here or by the app.
  const night = prefs.theme === 'night' || (prefs.theme === 'app' && dark);
  const theme = TEXT_THEMES[night ? 'night' : prefs.theme];
  const scale = prefs.size;
  const textStyle: CSSProperties = {
    fontFamily: TEXT_FONTS[prefs.font].family, fontSize: 18 * scale, lineHeight: prefs.lineHeight, color: theme.ink,
    textAlign: prefs.justify ? 'justify' : 'left',
  };
  const para: CSSProperties = prefs.paragraphs === 'indented' ? { margin: 0, textIndent: '1.5em', hyphens: 'auto' } : { margin: '0 0 1em', hyphens: 'auto' };
  return (
    <div ref={root} className="paper-textview" style={{ maxWidth: TEXT_WIDTHS[prefs.width], margin: '0 auto', padding: '20px 18px 120px', overflowWrap: 'anywhere', overflowAnchor: 'none', ...textStyle }}>
      {Array.from({ length: pages }, (_, i) => i + 1).map((n) => {
        const state = done.get(n);
        const pageMarks = showGuide ? marks.filter((m) => Math.abs(m.page - n) <= 1) : [];
        const pageAnns = anns.filter((a) => Math.abs(a.page - n) <= 1);
        return (
          <section key={n} data-page={n} style={{ minHeight: state ? undefined : 500, position: 'relative' }}>
            <div className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: 6, margin: n === 1 ? '4px 0 8px' : '22px 0 10px', userSelect: 'none', WebkitUserSelect: 'none' }}>
              <span aria-hidden style={{ flex: 1, height: 1, background: theme.line }} />
              <button data-popover onClick={() => onViewPage(n)} title="Show this page as printed" aria-label={`Page ${n}: show it as printed`}
                style={{ border: 'none', background: 'none', color: theme.ink2, fontFamily: 'var(--mono)', fontSize: 11, letterSpacing: '0.04em', cursor: 'pointer', padding: '8px 10px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <I.doc size={12} />Page {n}
              </button>
              <span aria-hidden style={{ flex: 1, height: 1, background: theme.line }} />
            </div>
            {!state && (
              <div aria-busy="true" aria-label={`Page ${n} is loading`} style={{ display: 'flex', flexDirection: 'column', gap: '0.95em', paddingTop: 6 }}>
                {[100, 100, 96, 100, 64].map((w, k) => <div key={k} className="grove-skel" style={{ height: '0.6em', width: `${w}%`, background: theme.line, animation: 'groveShimmer 1.6s infinite' }} />)}
              </div>
            )}
            {state?.kind === 'scan' && <img src={state.src} width={state.w} height={state.h} alt={`Page ${n} as printed`} style={{ display: 'block', width: '100%', height: 'auto', borderRadius: 4, filter: night ? 'invert(0.9) hue-rotate(180deg)' : undefined }} />}
            {state?.kind === 'text' && state.blocks.map((b, bi) => {
              if (b.type === 'figure') {
                return b.region ? <div key={bi} style={{ margin: '1em 0' }}><FigureCrop doc={doc} page={n} region={b.region} dark={night} label={`Figure on page ${n}`} onOpen={() => onViewPage(n)} /></div> : null;
              }
              const content = highlight(b.text, b.styles, pageMarks, pageAnns, flash, onGuide, onAnn);
              if (b.type === 'h') {
                // Title, section, sub-section, then minor heads (deeper numbering and run-in heads) in a smaller bold.
                const H = b.level === 1 ? 'h2' : b.level === 2 ? 'h3' : b.level === 3 ? 'h4' : 'h5';
                const size = b.level === 1 ? 25 : b.level === 2 ? 21 : b.level === 3 ? 18.5 : 16.5;
                const margin = b.level === 4 ? '0.9em 0 0.2em' : b.level === 3 ? '1.2em 0 0.35em' : '1.5em 0 0.5em';
                return <H key={bi} style={{ fontFamily: TEXT_FONTS[prefs.font].family, fontSize: size * scale, lineHeight: 1.3, fontWeight: b.level === 4 ? 650 : 600, fontStyle: 'normal', margin, textAlign: 'left', letterSpacing: b.level === 1 ? '-0.01em' : undefined, color: b.level === 4 ? theme.ink : undefined }}>{content}</H>;
              }
              if (b.type === 'caption') {
                return (
                  <figure key={bi} style={{ margin: '1em 0', padding: '10px 12px', borderRadius: 10, background: theme.line, fontSize: 14.5 * scale, lineHeight: 1.5, color: theme.ink2, textAlign: 'left' }}>
                    {b.region && <FigureCrop doc={doc} page={n} region={b.region} dark={night} label={b.text.slice(0, 60)} onOpen={() => onViewPage(n)} />}
                    <figcaption>{content}</figcaption>
                    <button data-popover onClick={() => onViewPage(n)} style={{ marginTop: 6, border: 'none', background: 'none', padding: 0, color: 'var(--accent)', fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <I.doc size={13} />{b.region ? `Full page ${n}` : `See it on page ${n}`}
                    </button>
                  </figure>
                );
              }
              const afterBreak = bi === 0 || state.blocks[bi - 1].type !== 'p';
              // The authors under the title, as one compact group: each author with details is a small card (name in
              // bold, affiliation and email muted below), two or more to a row; a list of names, or the affiliations
              // they share, takes a line of its own.
              if (b.type === 'byline') {
                if (bi > 0 && state.blocks[bi - 1].type === 'byline') return null;
                let end = bi;
                while (end + 1 < state.blocks.length && state.blocks[end + 1].type === 'byline') end++;
                const group = state.blocks.slice(bi, end + 1);
                const cards = group.filter((g) => g.text.includes('\n')).length;
                const name: CSSProperties = { color: theme.ink, fontWeight: 600, fontSize: '1.1em' };
                return (
                  <div key={bi} className="paper-bylines" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.9em 1.2em', margin: '0.3em 0 1.4em', fontSize: 13.5 * scale, lineHeight: 1.4, color: theme.ink2, textAlign: 'center' }}>
                    {group.map((g, k) => (
                      <div key={k} style={g.text.includes('\n') ? { flex: '1 1 9.5em', maxWidth: cards > 1 ? '16em' : '100%', minWidth: 0, whiteSpace: 'pre-line' } : { flex: '1 1 100%', minWidth: 0 }}>
                        {highlight(g.text, g.styles, pageMarks, pageAnns, flash, onGuide, onAnn, name)}
                      </div>
                    ))}
                  </div>
                );
              }
              // Code keeps its lines; a long line scrolls inside the block, never the page.
              if (b.type === 'code') return <pre key={bi} style={{ margin: '0.6em 0 1em', padding: '10px 12px', borderRadius: 8, background: theme.line, color: theme.ink, fontFamily: 'var(--mono)', fontSize: 13 * scale, lineHeight: 1.5, whiteSpace: 'pre', overflowX: 'auto', overflowWrap: 'normal', maxWidth: '100%', textAlign: 'left' }}>{content}</pre>;
              // Notes at the end of the page (footnotes, a permission or copyright box): set apart from the text once.
              if (b.type === 'note') {
                const more = bi > 0 && state.blocks[bi - 1].type === 'note';
                return <p key={bi} style={{ margin: more ? '0 0 1em' : '1em 0', paddingTop: more ? 0 : 8, borderTop: more ? undefined : `1px solid ${theme.line}`, fontSize: 13 * scale, lineHeight: 1.5, color: theme.ink2, textAlign: 'left' }}>{content}</p>;
              }
              return <p key={bi} style={{ ...para, ...(afterBreak && prefs.paragraphs === 'indented' ? { textIndent: 0 } : {}) }}>{content}</p>;
            })}
          </section>
        );
      })}
    </div>
  );
}

/** The element that scrolls the text view. */
function scrollerOf(tv: HTMLElement | null) {
  let el = tv?.parentElement ?? null;
  while (el && !/(auto|scroll)/.test(getComputedStyle(el).overflowY)) el = el.parentElement;
  return el;
}

type Anchor = { el: Element; at: number };
/** Where an element sits in the scrolled content (unchanged by scrolling, changed by layout above it). */
const contentTop = (sc: HTMLElement, el: Element) => el.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop;

/**
 * What is at the top of the screen, and where: the first block of reflowed text that reaches below the top edge or,
 * where the page there is still a placeholder (about to change height), the first page that starts below it.
 */
function findAnchor(tv: HTMLElement | null): Anchor | null {
  const sc = scrollerOf(tv);
  if (!sc || !tv || sc.scrollTop < 1) return null;
  const top = sc.getBoundingClientRect().top;
  for (const sec of tv.querySelectorAll('section[data-page]')) {
    const r = sec.getBoundingClientRect();
    if (r.bottom <= top) continue;
    if (r.top >= top) return { el: sec, at: contentTop(sc, sec) };
    if (sec.querySelector('[aria-busy="true"]')) continue;
    const block = [...sec.children].find((c) => c.getBoundingClientRect().bottom > top);
    if (block) return { el: block, at: contentTop(sc, block) };
  }
  return null;
}

/**
 * One figure or table, cut from the page and drawn sharp at the width it is shown. Rendered only once it is near
 * the screen; tap it to see the whole page.
 */
function FigureCrop({ doc, page, region, dark, label, onOpen }: { doc: PDFDocumentProxy; page: number; region: Region; dark: boolean; label: string; onOpen: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [visible, setVisible] = useState(false);
  const [x0, y0, x1, y1] = region;
  const w = x1 - x0, h = y1 - y0;
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setVisible(true); }, { rootMargin: '100% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => {
    const el = canvas.current;
    if (!visible || !el) return;
    let task: { cancel(): void; promise: Promise<void> } | null = null;
    (async () => {
      const p = await doc.getPage(page);
      const shown = el.parentElement?.clientWidth || 340;
      const scale = Math.min(4, Math.max(1.5, (shown * Math.min(window.devicePixelRatio || 1, 2.5)) / w));
      el.width = Math.ceil(w * scale);
      el.height = Math.ceil(h * scale);
      const viewport = p.getViewport({ scale, offsetX: -x0 * scale, offsetY: -y0 * scale });
      task = p.render({ canvas: el, viewport });
      try { await task.promise; } catch { /* cancelled */ }
    })();
    return () => task?.cancel();
  }, [visible, doc, page, x0, y0, w, h]);
  return (
    // Shown no larger than about its printed size, and never taller than most of the screen: a small icon is not
    // blown up to the full width, and a tall narrow figure does not run on for several screens.
    <button data-popover onClick={onOpen} aria-label={`${label} (tap for the full page)`} title="Tap for the full page"
      style={{ display: 'block', width: '100%', maxWidth: `min(${Math.round(w * 1.7)}px, calc(70vh * ${(w / h).toFixed(4)}))`, padding: 0, border: 'none', background: dark ? 'transparent' : '#fff', borderRadius: 6, overflow: 'hidden', margin: '0 auto 8px', cursor: 'zoom-in' }}>
      <canvas ref={canvas} style={{ display: 'block', width: '100%', aspectRatio: `${w} / ${h}`, filter: dark ? 'invert(0.9) hue-rotate(180deg)' : undefined }} />
    </button>
  );
}

/**
 * Renders a block's text with its bold and italic ranges (`bold` styles the bold ones, as for author names), and
 * with guide notes and highlights (found by their quotes) as clickable marks. The text is cut at every style and mark
 * boundary; each piece gets its style and, when inside a mark, the mark's colour (a mark may span several pieces).
 */
function highlight(text: string, styles: Style[] | undefined, marks: GuideMark[], anns: Annotation[], flash: string | null,
  onGuide: (m: GuideMark, x: number, y: number) => void, onAnn: (a: Annotation, x: number, y: number) => void, bold?: CSSProperties): ReactNode {
  type Mark = { from: number; to: number; key: string; style: CSSProperties; onClick: (e: React.MouseEvent) => void; note?: ReactNode };
  const found: Mark[] = [];
  for (const a of anns) {
    const at = locateQuote(text, a.text.slice(0, 400));
    if (!at) continue;
    const key = `a:${a.id}`;
    found.push({ from: at[0], to: at[1], key, onClick: (e) => onAnn(a, e.clientX, e.clientY + 10),
      style: { background: TAG_WASH[a.tag], outline: flash === a.id ? '2px solid rgba(0,0,0,0.35)' : 'none' },
      note: a.note.trim() ? <sup style={{ color: PAPER_TAGS[a.tag].color, marginLeft: 2 }}><I.note size={11} /></sup> : undefined });
  }
  for (const m of marks) {
    const at = locateQuote(text, m.quote);
    if (!at) continue;
    const key = `g:${m.key}`;
    found.push({ from: at[0], to: at[1], key, onClick: (e) => onGuide(m, e.clientX, e.clientY + 10),
      style: { background: GUIDE_KINDS[m.kind].wash, borderBottom: `2px solid ${GUIDE_KINDS[m.kind].color}`, outline: flash === key ? '2px solid rgba(0,0,0,0.35)' : 'none' } });
  }
  // Overlapping marks: keep the first.
  found.sort((p, q) => p.from - q.from);
  const marksKept: Mark[] = [];
  for (const m of found) if (!marksKept.length || m.from >= marksKept[marksKept.length - 1].to) marksKept.push(m);
  const st = styles ?? [];
  if (!marksKept.length && !st.length) return text;
  const cuts = new Set([0, text.length]);
  for (const [a, b] of st) { cuts.add(a); cuts.add(b); }
  for (const m of marksKept) { cuts.add(m.from); cuts.add(m.to); }
  const points = [...cuts].filter((x) => x >= 0 && x <= text.length).sort((a, b) => a - b);
  const out: ReactNode[] = [];
  for (let k = 0; k < points.length - 1; k++) {
    const a = points[k], b = points[k + 1];
    if (b <= a) continue;
    const piece = text.slice(a, b);
    const flag = st.find(([x, y]) => a >= x && b <= y)?.[2];
    let node: ReactNode = flag === 'b' ? <strong key={`s${a}`} style={bold}>{piece}</strong> : flag === 'i' ? <em key={`s${a}`}>{piece}</em> : flag === 'bi' ? <strong key={`s${a}`} style={bold}><em>{piece}</em></strong> : piece;
    const m = marksKept.find((x) => a >= x.from && b <= x.to);
    if (m) {
      node = (
        <mark key={`m${a}`} data-hl={m.key} data-popover onClick={m.onClick} style={{ color: 'inherit', borderRadius: 3, cursor: 'pointer', ...m.style }}>
          {node}{b === m.to ? m.note : null}
        </mark>
      );
    } else if (typeof node === 'string') node = <span key={`t${a}`}>{node}</span>;
    out.push(node);
  }
  return out;
}
