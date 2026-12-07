/**
 * An interview library book's contents: its chapters in order, each walkthrough's deep dives folded under it as
 * sub-chapters, with what the reader has read. The book page and the article reader's contents panel both use it,
 * in the look of the book page's chapter map and the book reader's contents (src/pages/BookPage.tsx, Reader.tsx).
 */
import { useState, type ReactNode, type Ref } from 'react';
import { I } from './icons';
import { linkBtn } from './ui';
import { AccessBadge } from '../pages/LibraryCollection';
import { chapterState, type BookChapter, type LibBook } from '../lib/library/books';
import type { ArticleProgress } from '../lib/library/store';

// Long books: a window of chapters around the current one, the rest one tap away (as the book page does).
const CHAPTER_WINDOW = 12;

export function BookContents({ book, progress, current, hereLabel, locked, showFree, onOpen, below, windowed, activeRef }: {
  book: LibBook;
  progress: Map<string, ArticleProgress> | null;
  /** The chapter marked as the current one: where the reader carries on, or the one open in the reader. */
  current?: string;
  hereLabel: string;
  /** Not connected: chapters for subscribers are marked (and free ones too, with `showFree`). */
  locked: boolean;
  showFree?: boolean;
  onOpen: (c: BookChapter) => void;
  /** Shown under the current chapter (the reader puts the article's headings here). */
  below?: ReactNode;
  windowed?: boolean;
  activeRef?: Ref<HTMLButtonElement>;
}) {
  const at = book.parts.findIndex((p) => p.chapter.article.path === current || p.dives.some((d) => d.article.path === current));
  const [open, setOpen] = useState<Set<number>>(() => new Set(at >= 0 ? [at] : []));
  const [all, setAll] = useState(false);
  const from = Math.max(0, Math.min(Math.max(at, 0) - 2, book.parts.length - CHAPTER_WINDOW));
  const shown = !windowed || all || book.parts.length <= CHAPTER_WINDOW + 3 ? book.parts : book.parts.slice(from, from + CHAPTER_WINDOW);

  const row = (c: BookChapter) => {
    const active = c.article.path === current;
    const state = chapterState(progress?.get(c.article.path));
    const sub = c.sub !== undefined;
    return (
      <button key={c.article.path} type="button" className="row-hover" ref={active ? activeRef : undefined}
        onClick={() => onOpen(c)} aria-current={active ? 'true' : undefined}
        aria-label={`Chapter ${c.label}: ${c.article.title}${state === 'done' ? ', read' : state === 'started' ? ', started' : ''}${locked && c.article.access === 'paid' ? ', for subscribers' : ''}`}
        style={{
          display: 'flex', alignItems: 'center', gap: 14, padding: sub ? '8px 12px 8px 30px' : '10px 12px', minHeight: sub ? 46 : 52, borderRadius: 10,
          textAlign: 'left', width: '100%', border: 'none', color: 'inherit',
          background: active ? 'color-mix(in srgb, var(--accent) 10%, transparent)' : 'transparent',
        }}>
        <span className="grove-chrome" style={{ fontFamily: 'var(--mono)', fontSize: sub ? 11.5 : 12, width: sub ? 32 : 24, flex: 'none', color: active ? 'var(--accent)' : 'var(--ink-3)' }}>
          {sub ? c.label : String(c.no).padStart(2, '0')}
        </span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontFamily: 'var(--read)', fontSize: sub ? 14.5 : 15.5, lineHeight: 1.25, fontWeight: active ? 600 : 400, opacity: state === 'done' && !active ? 0.65 : 1 }}>
            {c.article.title}
          </span>
          <span className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 11.5, color: 'var(--ink-3)', marginTop: 2 }}>
            {[c.article.minutes ? `${c.article.minutes} min` : '', sub ? 'Deep dive' : ''].filter(Boolean).join(' · ')}
            {locked && (showFree || c.article.access === 'paid') && <AccessBadge access={c.article.access} />}
          </span>
        </span>
        {active ? (
          <span className="grove-chrome" style={{ fontSize: 11, fontWeight: 600, color: 'var(--accent)', flex: 'none' }}>{hereLabel}</span>
        ) : state === 'done' ? (
          <I.check size={15} style={{ color: 'var(--tag-idea)', flex: 'none' }} />
        ) : state === 'started' ? (
          <span className="grove-chrome" style={{ fontSize: 11, fontWeight: 600, color: 'var(--ink-3)', flex: 'none' }}>Started</span>
        ) : (
          <I.chevron size={15} style={{ color: 'var(--ink-3)', flex: 'none' }} />
        )}
      </button>
    );
  };

  return (
    <>
      <div style={{ display: 'grid', gap: 2 }}>
        {shown.map((part) => {
          const i = part.chapter.no - 1;
          const unfolded = open.has(i);
          const read = part.dives.filter((d) => chapterState(progress?.get(d.article.path)) === 'done').length;
          return (
            <div key={part.chapter.article.path} style={{ display: 'grid', gap: 2 }}>
              {row(part.chapter)}
              {part.chapter.article.path === current && below}
              {part.dives.length > 0 && (
                <button type="button" aria-expanded={unfolded} className="grove-chrome"
                  onClick={() => setOpen((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })}
                  style={{ ...linkBtn, minHeight: 36, padding: '0 12px 0 50px', fontSize: 12.5, justifyContent: 'flex-start' }}>
                  {unfolded ? <I.chevronDown size={13} /> : <I.chevron size={13} />}
                  {unfolded ? 'Hide' : 'Show'} {part.dives.length} {part.dives.length === 1 ? 'deep dive' : 'deep dives'}
                  {read > 0 && <span style={{ color: 'var(--ink-3)', fontWeight: 500 }}>· {read} read</span>}
                </button>
              )}
              {unfolded && part.dives.map((d) => (
                <div key={d.article.path} style={{ display: 'grid', gap: 2 }}>
                  {row(d)}
                  {d.article.path === current && below}
                </div>
              ))}
            </div>
          );
        })}
      </div>
      {shown.length < book.parts.length && (
        <button type="button" onClick={() => setAll(true)} style={{ ...linkBtn, width: '100%', justifyContent: 'center', minHeight: 44, marginTop: 4 }}>
          Show all {book.parts.length} chapters <I.chevronDown size={15} />
        </button>
      )}
    </>
  );
}
