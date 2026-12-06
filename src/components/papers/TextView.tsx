/**
 * Text view: the PDF reflowed into readable text that fits any screen. Pages are reflowed lazily as they come near
 * the viewport (see src/lib/papers/reflow.ts). Guide notes and your highlights are found by their quotes, so they
 * show here as well as on the page view; a scanned page (no text layer) is shown as an image instead.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { reflowPage, hasText, type Block, type Region } from '../../lib/papers/reflow';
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
          const blocks = await reflowPage(page);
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
            <div aria-hidden style={{ display: 'flex', alignItems: 'center', gap: 8, margin: '18px 0 10px', fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-3)' }}>
              <span style={{ flex: 1, height: 1, background: theme.line }} />
              <button data-popover onClick={() => onViewPage(n)} title="Show this page as printed" style={{ border: 'none', background: 'none', color: theme.ink2, fontFamily: 'var(--mono)', fontSize: 11, cursor: 'pointer' }}>page {n}</button>
              <span style={{ flex: 1, height: 1, background: theme.line }} />
            </div>
            {!state && <div style={{ color: 'var(--ink-3)', fontSize: 14 }}>…</div>}
            {state?.kind === 'scan' && <img src={state.src} alt={`Page ${n} (scanned)`} style={{ width: '100%', borderRadius: 4, filter: dark ? 'invert(0.9) hue-rotate(180deg)' : undefined }} />}
            {state?.kind === 'text' && state.blocks.map((b, bi) => {
              const content = highlight(b.text, pageMarks, pageAnns, flash, onGuide, onAnn);
              if (b.type === 'h') return <h3 key={bi} style={{ fontFamily: TEXT_FONTS[prefs.font].family, fontSize: 21 * scale, lineHeight: 1.3, fontWeight: 600, margin: '1.3em 0 0.5em', textAlign: 'left' }}>{content}</h3>;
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

/** Splits a block's text around guide notes and highlights found in it (by quote), as clickable marks. */
function highlight(text: string, marks: GuideMark[], anns: Annotation[], flash: string | null,
  onGuide: (m: GuideMark, x: number, y: number) => void, onAnn: (a: Annotation, x: number, y: number) => void): ReactNode {
  type Span = { from: number; to: number; key: string; render: (s: string) => ReactNode };
  const spans: Span[] = [];
  for (const a of anns) {
    const at = locateQuote(text, a.text.slice(0, 400));
    if (!at) continue;
    const key = `a:${a.id}`;
    spans.push({ from: at[0], to: at[1], key, render: (s) => (
      <mark key={key} data-hl={key} data-popover onClick={(e) => onAnn(a, e.clientX, e.clientY + 10)}
        style={{ background: TAG_WASH[a.tag], color: 'inherit', borderRadius: 3, cursor: 'pointer', outline: flash === a.id ? '2px solid rgba(0,0,0,0.35)' : 'none' }}>
        {s}{a.note.trim() && <sup style={{ color: PAPER_TAGS[a.tag].color, marginLeft: 2 }}><I.note size={11} /></sup>}
      </mark>
    ) });
  }
  for (const m of marks) {
    const at = locateQuote(text, m.quote);
    if (!at) continue;
    const key = `g:${m.key}`;
    spans.push({ from: at[0], to: at[1], key, render: (s) => (
      <mark key={key} data-hl={key} data-popover onClick={(e) => onGuide(m, e.clientX, e.clientY + 10)}
        style={{ background: GUIDE_KINDS[m.kind].wash, color: 'inherit', borderBottom: `2px solid ${GUIDE_KINDS[m.kind].color}`, cursor: 'pointer', outline: flash === key ? '2px solid rgba(0,0,0,0.35)' : 'none' }}>
        {s}
      </mark>
    ) });
  }
  if (!spans.length) return text;
  spans.sort((p, q) => p.from - q.from);
  const out: ReactNode[] = [];
  let at = 0;
  for (const s of spans) {
    if (s.from < at) continue; // overlapping marks: keep the first
    if (s.from > at) out.push(text.slice(at, s.from));
    out.push(s.render(text.slice(s.from, s.to)));
    at = s.to;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
