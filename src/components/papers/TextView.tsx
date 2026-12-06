/**
 * Text view: the PDF reflowed into readable text that fits any screen. Pages are reflowed lazily as they come near
 * the viewport (see src/lib/papers/reflow.ts). Guide notes and your highlights are found by their quotes, so they
 * show here as well as on the page view; a scanned page (no text layer) is shown as an image instead.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { OPS, type PDFDocumentProxy } from 'pdfjs-dist';
import { reflowPage, hasText, type Block, type Region, type Style } from '../../lib/papers/reflow';
import { GUIDE_KINDS, locateQuote, type GuideMark } from '../../lib/papers/guide';
import { PAPER_TAGS, TAG_WASH, type Annotation } from '../../lib/papers/store';
import { I } from '../icons';
import { TEXT_FONTS, TEXT_THEMES, TEXT_WIDTHS, type TextPrefs } from './ReadingSheet';

type PageState = { kind: 'text'; blocks: Block[] } | { kind: 'scan'; src: string };

export function TextView({ doc, pages, marks, anns, showGuide, dark, prefs, flash, onGuide, onAnn, onViewPage }: {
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
}) {
  const jobs = useRef(new Map<number, Promise<PageState>>());
  const [done, setDone] = useState<Map<number, PageState>>(() => new Map());
  const [near, setNear] = useState<Set<number>>(() => new Set([1, 2]));
  const root = useRef<HTMLDivElement>(null);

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
    const job = (n: number) => {
      let p = jobs.current.get(n);
      if (!p) {
        p = (async (): Promise<PageState> => {
          const page = await doc.getPage(n);
          const blocks = await reflowPage(page, OPS);
          if (hasText(blocks)) return { kind: 'text', blocks };
          // A scan: show the page itself, rendered once at a readable width.
          const vp = page.getViewport({ scale: 1.6 });
          const canvas = document.createElement('canvas');
          canvas.width = vp.width;
          canvas.height = vp.height;
          await page.render({ canvas, viewport: vp }).promise;
          return { kind: 'scan', src: canvas.toDataURL('image/jpeg', 0.82) };
        })();
        jobs.current.set(n, p);
        p.catch(() => jobs.current.delete(n));
      }
      return p;
    };
    for (const n of [...near].sort((a, b) => a - b)) {
      job(n).then((state) => { if (live) setDone((prev) => (prev.has(n) ? prev : new Map(prev).set(n, state))); }).catch(() => undefined);
    }
    return () => { live = false; };
  }, [near, doc]);

  const theme = TEXT_THEMES[prefs.theme === 'app' && dark ? 'night' : prefs.theme];
  const scale = prefs.size;
  const textStyle: CSSProperties = {
    fontFamily: TEXT_FONTS[prefs.font].family, fontSize: 18 * scale, lineHeight: prefs.lineHeight, color: theme.ink,
    textAlign: prefs.justify ? 'justify' : 'left',
  };
  const para: CSSProperties = prefs.paragraphs === 'indented' ? { margin: 0, textIndent: '1.5em', hyphens: 'auto' } : { margin: '0 0 1em', hyphens: 'auto' };
  return (
    <div ref={root} className="paper-textview" style={{ maxWidth: TEXT_WIDTHS[prefs.width], margin: '0 auto', padding: '20px 18px 120px', overflowWrap: 'anywhere', ...textStyle }}>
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
            {state?.kind === 'scan' && <img src={state.src} alt={`Page ${n} (scanned)`} style={{ width: '100%', borderRadius: 4, filter: dark ? 'invert(0.9) hue-rotate(180deg)' : undefined }} />}
            {state?.kind === 'text' && state.blocks.map((b, bi) => {
              if (b.type === 'figure') {
                return b.region ? <div key={bi} style={{ margin: '1em 0' }}><FigureCrop doc={doc} page={n} region={b.region} dark={dark} label={`Figure on page ${n}`} onOpen={() => onViewPage(n)} /></div> : null;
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
                    {b.region && <FigureCrop doc={doc} page={n} region={b.region} dark={dark} label={b.text.slice(0, 60)} onOpen={() => onViewPage(n)} />}
                    <figcaption>{content}</figcaption>
                    <button data-popover onClick={() => onViewPage(n)} style={{ marginTop: 6, border: 'none', background: 'none', padding: 0, color: 'var(--accent)', fontSize: 13, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <I.doc size={13} />{b.region ? `Full page ${n}` : `See it on page ${n}`}
                    </button>
                  </figure>
                );
              }
              const afterBreak = bi === 0 || state.blocks[bi - 1].type !== 'p';
              if (b.type === 'byline') return <p key={bi} style={{ margin: '0 0 0.6em', fontSize: 14.5 * scale, lineHeight: 1.45, color: theme.ink2, textAlign: 'center' }}>{content}</p>;
              if (b.type === 'note') return <p key={bi} style={{ margin: '1em 0', paddingTop: 8, borderTop: `1px solid ${theme.line}`, fontSize: 13 * scale, lineHeight: 1.5, color: theme.ink2, textAlign: 'left' }}>{content}</p>;
              return <p key={bi} style={{ ...para, ...(afterBreak && prefs.paragraphs === 'indented' ? { textIndent: 0 } : {}) }}>{content}</p>;
            })}
          </section>
        );
      })}
    </div>
  );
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
    <button data-popover onClick={onOpen} aria-label={`${label} (tap for the full page)`} title="Tap for the full page"
      style={{ display: 'block', width: '100%', padding: 0, border: 'none', background: '#fff', borderRadius: 6, overflow: 'hidden', marginBottom: 8, cursor: 'zoom-in' }}>
      <canvas ref={canvas} style={{ display: 'block', width: '100%', aspectRatio: `${w} / ${h}`, filter: dark ? 'invert(0.9) hue-rotate(180deg)' : undefined }} />
    </button>
  );
}

/**
 * Renders a block's text with its bold and italic ranges, and with guide notes and highlights (found by their
 * quotes) as clickable marks. The text is cut at every style and mark boundary; each piece gets its style and, when
 * inside a mark, the mark's colour (a mark may span several pieces).
 */
function highlight(text: string, styles: Style[] | undefined, marks: GuideMark[], anns: Annotation[], flash: string | null,
  onGuide: (m: GuideMark, x: number, y: number) => void, onAnn: (a: Annotation, x: number, y: number) => void): ReactNode {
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
    let node: ReactNode = flag === 'b' ? <strong key={`s${a}`}>{piece}</strong> : flag === 'i' ? <em key={`s${a}`}>{piece}</em> : flag === 'bi' ? <strong key={`s${a}`}><em>{piece}</em></strong> : piece;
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
