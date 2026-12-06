/**
 * Standard Ebooks: carefully edited public-domain editions. Search Grove's index of their catalogue, read any book in
 * Grove's reader (from the book's CC0 source on GitHub), or download it from standardebooks.org.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BookThumb, I } from '../components/icons';
import { seCover } from '../lib/books/covers';
import { AddToList } from '../components/AddToList';
import { ScreenHead, card, chip, fieldStyle, wrap } from '../components/ui';
import { SE_SUBJECTS, openSeInGrove, readingTime, searchSe, seByline, seGroveId, sePage, seSubjectLabel, type SeBook } from '../lib/books/standard';
import { useStore } from '../lib/store';

export default function StandardEbooks() {
  const navigate = useNavigate();
  const { library, refreshLibrary } = useStore();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const subject = params.get('subject') ?? '';
  const [query, setQuery] = useState(q);
  const [books, setBooks] = useState<SeBook[]>([]);
  const [more, setMore] = useState(false);
  const [page, setPage] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [opening, setOpening] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const owned = new Set(library.books.map((b) => b.id));

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };
  useEffect(() => {
    let live = true;
    searchSe({ q, subject, page })
      .then((r) => { if (!live) return; setBooks((prev) => (page ? [...prev, ...r.books] : r.books)); setMore(r.more); setState('ready'); })
      .catch((e: Error) => { if (live) { setError(e.message); setState('error'); } });
    return () => { live = false; };
  }, [q, subject, page]);

  const onType = (v: string) => {
    setQuery(v);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { setPage(0); setState('loading'); set('q', v.trim()); }, 300);
  };
  const read = async (b: SeBook) => {
    setOpening(b.slug);
    setError('');
    try {
      const id = await openSeInGrove(b);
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
      <ScreenHead eyebrow="Collection · Standard Ebooks" title="Classics, beautifully edited"
        sub="Standard Ebooks proofreads public-domain books, modernises their typography and dedicates the result to the public domain. Read any of them here with highlights and study cards, or download the EPUB from their site."
        right={<a href="https://standardebooks.org/donate" target="_blank" rel="noreferrer" style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>Support Standard Ebooks ↗</a>} />

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ position: 'relative', flex: '1 1 300px', maxWidth: 480 }}>
          <I.search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-3)' }} />
          <input aria-label="Search Standard Ebooks" placeholder="Search title, author or subject…" value={query} onChange={(e) => onType(e.target.value)}
            style={{ ...fieldStyle, padding: '9px 12px 9px 36px', fontSize: 14 }} />
        </div>
      </div>
      {!q && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
          {SE_SUBJECTS.map((s) => <button key={s} style={{ ...chip(subject === s), padding: '6px 13px', fontSize: 12.5 }} onClick={() => { setPage(0); setState('loading'); set('subject', s); }}>{seSubjectLabel(s)}</button>)}
        </div>
      )}
      {error && <div role="alert" style={{ fontSize: 13.5, color: 'var(--tag-beautiful)', margin: '0 0 12px' }}>{error}</div>}

      <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
        {state === 'loading' && page === 0 && <div style={{ padding: 30, textAlign: 'center', color: 'var(--ink-3)', fontSize: 14 }}>Searching…</div>}
        {state === 'ready' && books.length === 0 && <div style={{ padding: 30, textAlign: 'center', color: 'var(--ink-2)', fontSize: 14 }}>No book matches that search.</div>}
        {books.map((b, i) => (
          <div key={b.slug} className="row-hover paper-row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px', borderTop: i ? '1px solid var(--line)' : 'none' }}>
            <BookThumb src={seCover(b.slug)} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontFamily: 'var(--read)', fontSize: 16, lineHeight: 1.3 }}>{b.title}</div>
              <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {seByline(b)}{b.subjects ? ` · ${b.subjects.split('; ').join(', ')}` : ''}{b.words ? ` · ${b.words.toLocaleString()} words (${readingTime(b.words)})` : ''}
              </div>
            </div>
            <div className="grove-browse-meta" style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 'none' }}>
              <a href={sePage(b.slug)} target="_blank" rel="noreferrer" title="Download EPUB, Kindle or Kobo editions from standardebooks.org" style={dl}>Download ↗</a>
              <AddToList compact item={{ ref: `se:${b.slug}`, title: b.title, by: seByline(b) }} />
              <button onClick={() => read(b)} disabled={opening !== null}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 9, border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 13, fontWeight: 600, opacity: opening !== null && opening !== b.slug ? 0.5 : 1 }}>
                <I.book size={14} /> {opening === b.slug ? 'Opening…' : owned.has(seGroveId(b.slug)) ? 'Continue' : 'Read'}
              </button>
            </div>
          </div>
        ))}
      </div>
      {more && (
        <div style={{ textAlign: 'center', marginTop: 14 }}>
          <button style={{ ...chip(false), padding: '8px 16px' }} onClick={() => setPage((p) => p + 1)}>{state === 'loading' ? 'Loading…' : 'More books'}</button>
        </div>
      )}
    </div>
  );
}

const dl = { fontSize: 11.5, fontWeight: 600, color: 'var(--ink-2)', textDecoration: 'none', padding: '4px 7px', borderRadius: 7, border: '1px solid var(--line-2)' } as const;
const backLink = { display: 'inline-flex', alignItems: 'center', gap: 4, border: 'none', background: 'none', color: 'var(--ink-3)', fontSize: 13, padding: 0, marginBottom: 10, cursor: 'pointer' } as const;
