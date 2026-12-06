/**
 * Standard Ebooks: carefully edited public-domain editions. Search Grove's index of their catalogue, read any book in
 * Grove's reader (from the book's CC0 source on GitHub), or download it from standardebooks.org.
 */
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BookThumb, I } from '../components/icons';
import { seCover } from '../lib/books/covers';
import { AddToList } from '../components/AddToList';
import {
  Chip, ChipRail, DownloadGlyph, ListHeader, ListMessage, ListPage, Row, SearchBar, SearchResults, Toolbar,
  detailLink, rowPrimary, rowSecondary, usePagedSearch, useSearchParam,
} from '../components/CollectionKit';
import { builtInById } from '../lib/collections';
import { SE_SUBJECTS, openSeInGrove, readingTime, searchSe, seByline, seGroveId, sePage, seSubjectLabel, type SeBook } from '../lib/books/standard';
import { useStore } from '../lib/store';

const meta = builtInById('standard-ebooks')!;

export default function StandardEbooks() {
  const navigate = useNavigate();
  const { library, refreshLibrary } = useStore();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const subject = params.get('subject') ?? '';
  const [error, setError] = useState('');
  const [opening, setOpening] = useState<string | null>(null);
  const owned = new Set(library.books.map((b) => b.id));

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };
  const search = useSearchParam(q, (v) => set('q', v));
  const results = usePagedSearch<SeBook>(`${q}|${subject}`, (page) => searchSe({ q, subject, page }));

  const read = async (b: SeBook) => {
    if (opening !== null) return;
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
    <ListPage>
      <ListHeader back={{ label: 'Discover', to: '/discover' }} eyebrow={`Collection · ${meta.count}`} title={meta.title}
        sub="Standard Ebooks proofreads public-domain books, modernises their typography and gives the result to the public domain. Read any of them here with highlights and study cards, or download the EPUB from their site."
        source={{ label: 'Support Standard Ebooks', url: 'https://standardebooks.org/donate' }} />

      <Toolbar>
        <SearchBar label="Search Standard Ebooks" placeholder="Search title, author or subject…" value={search.text} onChange={search.onChange} onSubmit={search.onSubmit} />
      </Toolbar>
      {!q && (
        <ChipRail label="Subjects">
          {SE_SUBJECTS.map((s) => <Chip key={s} on={subject === s} onClick={() => set('subject', s)}>{seSubjectLabel(s)}</Chip>)}
        </ChipRail>
      )}
      {error && <div role="alert" style={alertStyle}>{error}</div>}

      <SearchResults search={results} label={meta.title} noun="books"
        empty={<ListMessage title="No book matches that search" sub="Try an author’s surname or fewer words." />}>
        {(b) => {
          const isOpening = opening === b.slug;
          const label = isOpening ? 'Opening…' : owned.has(seGroveId(b.slug)) ? 'Continue' : 'Read';
          const subjects = b.subjects ? b.subjects.split('; ') : [];
          return (
            <Row key={b.slug}
              title={b.title}
              thumb={<BookThumb src={seCover(b.slug)} />}
              meta={isOpening ? 'Opening…' : [seByline(b), subjects.slice(0, 2).join(', '), b.words ? readingTime(b.words) : ''].filter(Boolean).join(' · ')}
              onOpen={() => read(b)}
              details={
                <>
                  <p style={{ margin: '0 0 8px', userSelect: 'text' }}>
                    {[subjects.join(', '), b.words ? `${b.words.toLocaleString('en-GB')} words, about ${readingTime(b.words)} of reading` : ''].filter(Boolean).join(' · ')}
                  </p>
                  <div className="gk-desk" style={{ fontSize: 13 }}>
                    <a href={sePage(b.slug)} target="_blank" rel="noreferrer" style={detailLink}>EPUB, Kindle and Kobo editions on standardebooks.org ↗</a>
                  </div>
                </>
              }
              collect={{ ref: `se:${b.slug}`, title: b.title, by: seByline(b) }}
              sheet={[
                { actions: [{ label, icon: <I.book size={18} />, onSelect: () => read(b) }] },
                { actions: [{ label: 'Download from standardebooks.org', icon: <DownloadGlyph />, href: sePage(b.slug), external: true }] },
              ]}
              actions={<>
                <a href={sePage(b.slug)} target="_blank" rel="noreferrer" title="Download EPUB, Kindle or Kobo editions from standardebooks.org" className="press" style={rowSecondary}>Download ↗</a>
                <AddToList compact item={{ ref: `se:${b.slug}`, title: b.title, by: seByline(b) }} />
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
    </ListPage>
  );
}

const alertStyle = { fontSize: 13.5, color: 'var(--tag-beautiful)', margin: '0 0 12px', padding: '10px 14px', borderRadius: 12, background: 'color-mix(in srgb, var(--tag-beautiful) 10%, transparent)' } as const;
