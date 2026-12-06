/**
 * Public-domain classics: search all of Project Gutenberg through Grove's own index, read any book in Grove's reader
 * (with highlights and study cards), download the EPUB or text, or add it to a collection.
 */
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BookThumb, I } from '../components/icons';
import { pgCover } from '../lib/books/covers';
import { AddToList } from '../components/AddToList';
import {
  Chip, ChipRail, DownloadGlyph, FilterIcon, ListHeader, ListMessage, ListPage, OptionGroup, Row, SearchBar, SearchResults, SelectField,
  Sheet, Toolbar, detailLink, rowPrimary, rowSecondary, usePagedSearch, useSearchParam,
} from '../components/CollectionKit';
import { builtInById } from '../lib/collections';
import { LANGUAGES, SHELVES, byline, epubUrl, gutenbergPage, groveId, openInGrove, searchBooks, textUrl, type PgBook } from '../lib/books/gutenberg';
import { useStore } from '../lib/store';

const meta = builtInById('classics')!;

export default function Classics() {
  const navigate = useNavigate();
  const { library, refreshLibrary } = useStore();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const lang = params.get('lang') ?? 'en';
  const shelf = params.get('shelf') ?? '';
  const [error, setError] = useState('');
  const [opening, setOpening] = useState<number | null>(null);
  const [langSheet, setLangSheet] = useState(false);
  const owned = new Set(library.books.map((b) => b.id));

  const set = (key: string, value: string, fallback = '') => {
    const next = new URLSearchParams(params);
    if (value && value !== fallback) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };
  const search = useSearchParam(q, (v) => set('q', v));
  const results = usePagedSearch<PgBook>(`${q}|${lang}|${shelf}`, (page) => searchBooks({ q, lang, shelf, page }));
  const langLabel = LANGUAGES.find(([v]) => v === lang)?.[1] ?? 'English';

  const read = async (b: PgBook) => {
    if (opening !== null) return;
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
    <ListPage>
      <ListHeader back={{ label: 'Discover', to: '/discover' }} eyebrow={`Collection · ${meta.count}`} title={meta.title}
        sub="Every book in Project Gutenberg. Read any of them here with highlights and study cards, or download the EPUB for any e-reader. They are public domain in the USA; check your country's rules before downloading."
        source={{ label: 'Support Project Gutenberg', url: 'https://www.gutenberg.org/donate/' }} />

      <Toolbar>
        <SearchBar label="Search classics" placeholder="Search title, author or subject…" value={search.text} onChange={search.onChange} onSubmit={search.onSubmit} />
        <SelectField label="Language" className="gk-desk" value={lang} onChange={(v) => set('lang', v, 'en')}>
          {LANGUAGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </SelectField>
        <button type="button" className="gk-phone press" onClick={() => setLangSheet(true)} aria-label={`Language: ${langLabel}`}
          style={{ ...rowSecondary, height: 44, color: lang !== 'en' ? 'var(--accent)' : 'var(--ink)', borderColor: lang !== 'en' ? 'var(--accent)' : 'var(--line-2)' }}>
          <FilterIcon size={17} />{lang !== 'en' ? langLabel : null}
        </button>
      </Toolbar>
      {!q && (
        <ChipRail label="Shelves">
          {SHELVES.map(([v, l]) => <Chip key={v} on={shelf === v} onClick={() => set('shelf', v)}>{l}</Chip>)}
        </ChipRail>
      )}
      {error && <div role="alert" style={alertStyle}>{error}</div>}

      <SearchResults search={results} label={meta.title} noun="books"
        empty={<ListMessage title="No book matches that search" sub={lang !== 'en' ? `Only ${langLabel} books are searched; try Any language.` : 'Try an author’s surname or fewer words.'}
          action={lang !== 'en' ? <button type="button" className="press" style={rowSecondary} onClick={() => set('lang', 'any')}>Search every language</button> : undefined} />}>
        {(b) => {
          const isOpening = opening === b.id;
          const label = isOpening ? 'Opening…' : owned.has(groveId(b.id)) ? 'Continue' : 'Read';
          const subjects = b.subjects ? b.subjects.split('; ').map((s) => s.split(' -- ')[0]) : [];
          return (
            <Row key={b.id}
              title={b.title}
              thumb={<BookThumb src={pgCover(b.id)} />}
              meta={isOpening ? 'Opening…' : `${byline(b)}${subjects.length ? ` · ${subjects.slice(0, 2).join(', ')}` : ''}`}
              onOpen={() => read(b)}
              details={
                <>
                  {subjects.length > 0 && <p style={{ margin: '0 0 8px', userSelect: 'text' }}>{[...new Set(subjects)].slice(0, 8).join(' · ')}</p>}
                  <div style={{ display: 'flex', gap: '6px 16px', flexWrap: 'wrap', fontSize: 13 }} className="gk-desk">
                    <a href={gutenbergPage(b.id)} target="_blank" rel="noreferrer" style={detailLink}>On gutenberg.org ↗</a>
                    {b.issued && <span style={{ color: 'var(--ink-3)' }}>Released on Gutenberg {String(b.issued).slice(0, 4)}</span>}
                  </div>
                </>
              }
              collect={{ ref: `pg:${b.id}`, title: b.title, by: byline(b) }}
              sheet={[
                { actions: [{ label, icon: <I.book size={18} />, onSelect: () => read(b) }] },
                { actions: [
                  { label: 'Download EPUB', icon: <DownloadGlyph />, href: epubUrl(b.id), download: true },
                  { label: 'Plain text', icon: <I.doc size={18} />, href: textUrl(b.id), external: true },
                  { label: 'On gutenberg.org', icon: <I.link size={18} />, href: gutenbergPage(b.id), external: true },
                ] },
              ]}
              actions={<>
                <a href={epubUrl(b.id)} download title="Download the EPUB" className="press" style={rowSecondary}>EPUB</a>
                <a href={textUrl(b.id)} target="_blank" rel="noreferrer" title="Plain text" className="press" style={rowSecondary}>TXT</a>
                <AddToList compact item={{ ref: `pg:${b.id}`, title: b.title, by: byline(b) }} />
              </>}
              primary={
                <button type="button" onClick={() => read(b)} disabled={opening !== null} className="press gk-keep gk-primary"
                  style={{ ...rowPrimary, minWidth: 84, opacity: opening !== null && !isOpening ? 0.5 : 1 }}>
                  <I.book size={14} /> {label}
                </button>
              }
            />
          );
        }}
      </SearchResults>
      <p style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 18, lineHeight: 1.5 }}>
        Grove keeps a copy of each book the first time someone opens it, so Project Gutenberg serves each file once.
      </p>

      <Sheet open={langSheet} onClose={() => setLangSheet(false)} title="Language">
        <OptionGroup title="Show books in" value={lang} options={LANGUAGES} onChange={(v) => { set('lang', v, 'en'); setLangSheet(false); }} />
      </Sheet>
    </ListPage>
  );
}

const alertStyle = { fontSize: 13.5, color: 'var(--tag-beautiful)', margin: '0 0 12px', padding: '10px 14px', borderRadius: 12, background: 'color-mix(in srgb, var(--tag-beautiful) 10%, transparent)' } as const;
