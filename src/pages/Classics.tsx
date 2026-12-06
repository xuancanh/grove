/**
 * Public-domain classics: search all of Project Gutenberg through Grove's own index, read any book in Grove's reader
 * (with highlights and study cards), download the EPUB or text, or add it to a collection.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BookThumb, I } from '../components/icons';
import { pgCover } from '../lib/books/covers';
import { AddToList } from '../components/AddToList';
import { ScreenHead, card, chip, fieldStyle, wrap } from '../components/ui';
import { LANGUAGES, SHELVES, byline, epubUrl, gutenbergPage, groveId, openInGrove, searchBooks, textUrl, type PgBook } from '../lib/books/gutenberg';
import { useStore } from '../lib/store';

export default function Classics() {
  const navigate = useNavigate();
  const { library, refreshLibrary } = useStore();
  const [params, setParams] = useSearchParams();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const q = params.get('q') ?? '';
  const lang = params.get('lang') ?? 'en';
  const shelf = params.get('shelf') ?? '';
  const [books, setBooks] = useState<PgBook[]>([]);
  const [more, setMore] = useState(false);
  const [page, setPage] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [opening, setOpening] = useState<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const owned = new Set(library.books.map((b) => b.id));

  const set = (key: string, value: string, fallback = '') => {
    const next = new URLSearchParams(params);
    if (value && value !== fallback) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };

  useEffect(() => {
    let live = true;
    searchBooks({ q, lang, shelf, page })
      .then((r) => { if (!live) return; setBooks((prev) => (page ? [...prev, ...r.books] : r.books)); setMore(r.more); setState('ready'); })
      .catch((e: Error) => { if (live) { setError(e.message); setState('error'); } });
    return () => { live = false; };
  }, [q, lang, shelf, page]);

  const onType = (v: string) => {
    setQuery(v);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { setPage(0); setState('loading'); set('q', v.trim()); }, 300);
  };
  const choose = (key: string, value: string, fallback = '') => { setPage(0); setState('loading'); set(key, value, fallback); };

  const read = async (b: PgBook) => {
    setOpening(b.id);
    setError('');
    try {
      const id = await openInGrove(b);
      await refreshLibrary();
      navigate(`/read/${id}/1`);
    } catch (e) {
      setError((e as Error).message);
      setOpening(null);
    }
  };

  return (
    <div className="grove-enter" style={{ ...wrap, maxWidth: 1240, paddingTop: 'clamp(22px, 4vw, 40px)' }}>
      <button onClick={() => navigate('/discover')} style={backLink}><I.back size={15} />Discover</button>
      <ScreenHead eyebrow="Collection" title="Public-domain classics"
        sub="Every book in Project Gutenberg, searched on Grove's own index. Read any of them here with highlights and study cards, or download the EPUB for any e-reader. Books are public domain in the USA; check your country's rules before downloading." />

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ position: 'relative', flex: '1 1 300px', maxWidth: 480 }}>
          <I.search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-3)' }} />
          <input aria-label="Search books" placeholder="Search title, author or subject…" value={query} onChange={(e) => onType(e.target.value)}
            style={{ ...fieldStyle, padding: '9px 12px 9px 36px', fontSize: 14 }} />
        </div>
        <select aria-label="Language" value={lang} onChange={(e) => choose('lang', e.target.value, 'en')} style={{ ...fieldStyle, width: 'auto', maxWidth: '100%', minWidth: 0, padding: '9px 12px', fontSize: 14 }}>
          {LANGUAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
      {!q && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
          {SHELVES.map(([v, l]) => <button key={v} style={{ ...chip(shelf === v), padding: '6px 13px', fontSize: 12.5 }} onClick={() => choose('shelf', v)}>{l}</button>)}
        </div>
      )}
      {error && <div role="alert" style={{ fontSize: 13.5, color: 'var(--tag-beautiful)', margin: '0 0 12px' }}>{error}</div>}

      <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
        {state === 'loading' && page === 0 && <div style={{ padding: 30, textAlign: 'center', color: 'var(--ink-3)', fontSize: 14 }}>Searching…</div>}
        {state === 'ready' && books.length === 0 && <div style={{ padding: 30, textAlign: 'center', color: 'var(--ink-2)', fontSize: 14 }}>No book matches that search.</div>}
        {books.map((b, i) => {
          const inLibrary = owned.has(groveId(b.id));
          return (
            <div key={b.id} className="row-hover paper-row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderTop: i ? '1px solid var(--line)' : 'none' }}>
              <BookThumb src={pgCover(b.id)} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--read)', fontSize: 16, lineHeight: 1.3 }}>{b.title}</div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {byline(b)}{b.subjects ? ` · ${b.subjects.split('; ').slice(0, 2).map((s) => s.split(' -- ')[0]).join(', ')}` : ''}
                </div>
              </div>
              <div className="grove-browse-meta" style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 'none' }}>
                <a href={epubUrl(b.id)} download title="Download the EPUB" style={dl}>EPUB</a>
                <a href={textUrl(b.id)} target="_blank" rel="noreferrer" title="Plain text" style={dl}>TXT</a>
                <a href={gutenbergPage(b.id)} target="_blank" rel="noreferrer" title="On gutenberg.org" style={{ ...dl, border: 'none' }}>↗</a>
                <AddToList compact item={{ ref: `pg:${b.id}`, title: b.title, by: byline(b) }} />
                <button onClick={() => read(b)} disabled={opening !== null}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 9, border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 13, fontWeight: 600, opacity: opening !== null && opening !== b.id ? 0.5 : 1 }}>
                  <I.book size={14} /> {opening === b.id ? 'Opening…' : inLibrary ? 'Continue' : 'Read'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {more && (
        <div style={{ textAlign: 'center', marginTop: 14 }}>
          <button style={{ ...chip(false), padding: '8px 16px' }} onClick={() => setPage((p) => p + 1)}>{state === 'loading' ? 'Loading…' : 'More books'}</button>
        </div>
      )}
      <p style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 16, lineHeight: 1.5 }}>
        Grove keeps a copy of each book on its own server the first time someone opens it, so Project Gutenberg serves each file once.
        Please support them at <a href="https://www.gutenberg.org/donate/" target="_blank" rel="noreferrer" style={{ color: 'var(--ink-2)' }}>gutenberg.org/donate</a>.
      </p>
    </div>
  );
}

const dl = { fontSize: 11.5, fontWeight: 600, color: 'var(--ink-2)', textDecoration: 'none', padding: '4px 7px', borderRadius: 7, border: '1px solid var(--line-2)' } as const;
const backLink = { display: 'inline-flex', alignItems: 'center', gap: 4, border: 'none', background: 'none', color: 'var(--ink-3)', fontSize: 13, padding: 0, marginBottom: 10, cursor: 'pointer' } as const;
