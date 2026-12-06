/**
 * Open textbooks and open-access academic books: search Grove's index of the Open Textbook Library and the Directory
 * of Open Access Books, read PDFs in the PDF reader (notes, highlights, Ask AI), download them, or collect them.
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BookThumb, I } from '../components/icons';
import { openCover } from '../lib/books/covers';
import { AddToList } from '../components/AddToList';
import { ScreenHead, card, chip, fieldStyle, wrap } from '../components/ui';
import { OPEN_KINDS, OPEN_TOPICS, openPdfUrl, searchOpen, type OpenHit } from '../lib/books/open';

export default function OpenLibrary() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const kind = params.get('kind') ?? '';
  const [query, setQuery] = useState(q);
  const [books, setBooks] = useState<OpenHit[]>([]);
  const [more, setMore] = useState(false);
  const [page, setPage] = useState(0);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };
  useEffect(() => {
    let live = true;
    searchOpen({ q, kind, page })
      .then((r) => { if (!live) return; setBooks((prev) => (page ? [...prev, ...r.books] : r.books)); setMore(r.more); setState('ready'); })
      .catch((e: Error) => { if (live) { setError(e.message); setState('error'); } });
    return () => { live = false; };
  }, [q, kind, page]);

  const search = (v: string) => { setQuery(v); setPage(0); setState('loading'); set('q', v.trim()); };
  const onType = (v: string) => {
    setQuery(v);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => search(v), 300);
  };

  return (
    <div className="grove-enter" style={{ ...wrap, maxWidth: 1240, paddingTop: 'clamp(22px, 4vw, 40px)' }}>
      <button onClick={() => navigate('/discover')} style={backLink}><I.back size={15} />Discover</button>
      <ScreenHead eyebrow="Collection · open licences" title="Open textbooks and academic books"
        sub="Over 75,000 openly licensed books: university textbooks from the Open Textbook Library and peer-reviewed books from the Directory of Open Access Books. Read them here with highlights, notes and Ask AI, or download the PDF. Grove keeps a copy of each file the first time someone opens it." />

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
        <div style={{ position: 'relative', flex: '1 1 300px', maxWidth: 480 }}>
          <I.search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-3)' }} />
          <input aria-label="Search open books" placeholder="Search title, author, subject or abstract…" value={query} onChange={(e) => onType(e.target.value)}
            style={{ ...fieldStyle, padding: '9px 12px 9px 36px', fontSize: 14 }} />
        </div>
        <div style={{ display: 'flex', gap: 6 }}>
          {OPEN_KINDS.map(([v, l]) => <button key={v} style={{ ...chip(kind === v), padding: '7px 13px', fontSize: 12.5 }} onClick={() => { setPage(0); setState('loading'); set('kind', v); }}>{l}</button>)}
        </div>
      </div>
      {!q && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
          {OPEN_TOPICS.map((t) => <button key={t} style={{ ...chip(false), padding: '6px 13px', fontSize: 12.5 }} onClick={() => search(t)}>{t}</button>)}
        </div>
      )}
      {error && <div role="alert" style={{ fontSize: 13.5, color: 'var(--tag-beautiful)', margin: '0 0 12px' }}>{error}</div>}

      <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
        {state === 'loading' && page === 0 && <div style={{ padding: 30, textAlign: 'center', color: 'var(--ink-3)', fontSize: 14 }}>Searching…</div>}
        {state === 'ready' && books.length === 0 && <div style={{ padding: 30, textAlign: 'center', color: 'var(--ink-2)', fontSize: 14 }}>No book matches that search.</div>}
        {books.map((b, i) => (
          <div key={b.id} style={{ borderTop: i ? '1px solid var(--line)' : 'none' }}>
            <div className="row-hover paper-row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px' }}>
              <button onClick={() => setOpen(open === b.id ? null : b.id)} aria-expanded={open === b.id} aria-label={open === b.id ? 'Hide details' : 'Show details'}
                style={{ border: 'none', background: 'none', padding: 2, color: 'var(--ink-3)', transform: open === b.id ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>
                <I.chevron size={15} />
              </button>
              <BookThumb src={openCover(b.id)} />
              <div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={() => setOpen(open === b.id ? null : b.id)}>
                <div style={{ fontFamily: 'var(--read)', fontSize: 16, lineHeight: 1.3 }}>{b.title}</div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {b.kind === 'textbook' ? 'Textbook' : 'Academic book'} · {[b.authors, b.publisher, b.year].filter(Boolean).join(' · ')}
                </div>
              </div>
              <div className="grove-browse-meta" style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 'none' }}>
                {b.pdf ? <a href={openPdfUrl(b.id, true)} download style={dl}>PDF</a> : null}
                <AddToList compact item={{ ref: `paper:${b.id}`, title: b.title, by: b.authors ?? undefined }} />
                {b.pdf ? (
                  <button onClick={() => navigate(`/paper/${b.id}`)} style={readBtn}><I.book size={14} /> Read</button>
                ) : b.pdf_url || b.read_url ? (
                  <a href={(b.pdf_url ?? b.read_url)!} target="_blank" rel="noreferrer" title="This publisher only serves the book on its own site"
                    style={{ ...readBtn, textDecoration: 'none' }}><I.book size={14} /> {b.pdf_url ? 'Open PDF ↗' : 'Read online ↗'}</a>
                ) : null}
              </div>
            </div>
            {open === b.id && (
              <div style={{ padding: '0 16px 14px 99px', fontSize: 13.5, lineHeight: 1.55, color: 'var(--ink-2)' }}>
                {b.abstract && <p style={{ margin: '0 0 8px', maxWidth: 820 }}>{b.abstract}{b.abstract.length >= 318 ? '…' : ''}</p>}
                <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12.5, color: 'var(--ink-3)' }}>
                  {b.licence && <span>{b.licence}</span>}
                  {b.subjects && <span>{b.subjects.split('; ').slice(0, 5).join(', ')}</span>}
                  {b.read_url && <a href={b.read_url} target="_blank" rel="noreferrer" style={{ color: 'var(--ink-2)' }}>Book page ↗</a>}
                  {!b.pdf && b.pdf_url && <span>Read it on the publisher's site, or download it and open the file in Grove to annotate it.</span>}
                </div>
              </div>
            )}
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
const readBtn = { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 9, border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 13, fontWeight: 600 } as const;
const backLink = { display: 'inline-flex', alignItems: 'center', gap: 4, border: 'none', background: 'none', color: 'var(--ink-3)', fontSize: 13, padding: 0, marginBottom: 10, cursor: 'pointer' } as const;
