import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { I } from '../components/icons';
import { AddToList, useLists } from '../components/AddToList';
import {
  DownloadGlyph, ErrorMessage, ListCount, ListHeader, ListMessage, ListPage, LoadMore, ResultList,
  Row, SearchBar, SelectField, SkeletonRows, Toolbar, detailLink, rowPrimary, rowSecondary, useSearchParam,
} from '../components/CollectionKit';
import { EditionCover } from '../components/curated/CollectionArt';
import { UploadModal } from '../components/UploadModal';
import { useCollectionReader } from '../hooks/useCollectionReader';
import {
  archiveAction, archiveAuthor, archiveLinks, archives, formats, loadArchive, searchArchive,
  type Archive, type ArchiveBook, type ArchiveIndex,
} from '../lib/books/archives';
import { api } from '../lib/data';
import { useStore } from '../lib/store';

const pageSize = 30;
const number = (n: number) => n.toLocaleString('en-US');

export default function ArchiveLibrary({ source }: { source: Archive }) {
  const meta = archives[source];
  const canadian = source === 'faded-page';
  const other = canadian ? 'gutenberg-australia' : 'faded-page';
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const requested = params.get('format') ?? '';
  const format = !canadian && Object.hasOwn(formats, requested) ? requested : '';
  const sort = params.get('sort') ?? '';
  const [index, setIndex] = useState<ArchiveIndex | null>(null);
  const [failure, setFailure] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [limit, setLimit] = useState(pageSize);
  const [upload, setUpload] = useState<ArchiveBook | null>(null);
  const lists = useLists();
  const reader = useCollectionReader();
  const navigate = useNavigate();
  const { refreshLibrary } = useStore();

  useEffect(() => {
    let cancelled = false;
    loadArchive(source).then((books) => {
      if (!cancelled) setIndex(books);
    }).catch((e) => {
      if (!cancelled) setFailure(e.message || 'Could not load the catalog.');
    });
    return () => { cancelled = true; };
  }, [source, attempt]);

  const change = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
    setLimit(pageSize);
  };
  const search = useSearchParam(q, (v) => change('q', v), 150);
  const books = useMemo(() => index ? searchArchive(index, q, format, sort) : [], [index, q, format, sort]);

  return (
    <ListPage>
      <ListHeader back={{ label: 'Libraries', to: '/discover?tab=libraries' }}
        eyebrow={meta.country + ' · ' + number(meta.count) + ' books'} title={meta.title} source={meta.source}
        sub={canadian
          ? 'Choose a format on Faded Page. Import your download to read in Grove.'
          : 'Read online or import a downloaded file into Grove.'} />
      <p style={{ margin: '-4px 0 16px', fontSize: 13, lineHeight: 1.5, color: 'var(--ink-2)' }}>
        <a href={meta.rights} target="_blank" rel="noreferrer" style={detailLink}>
          {canadian ? 'Canadian' : 'Australian'} copyright terms&nbsp;↗
        </a>{' '}· Check local rules before downloading.
      </p>
      <div className="archive-tools">
        <Toolbar>
          <SearchBar label={'Search ' + meta.title} placeholder="Search title, author or book ID…" value={search.text}
            onChange={search.onChange} onSubmit={search.onSubmit} />
          {!canadian && <SelectField label="Format" value={format} onChange={(v) => change('format', v)}>
            <option value="">All formats</option>
            {Object.entries(formats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </SelectField>}
          <SelectField label="Sort books" value={sort} onChange={(v) => change('sort', v)}>
            <option value="">Featured first</option>
            <option value="title">Title A–Z</option>
            <option value="author">Author A–Z</option>
            <option value="year">Newest first</option>
          </SelectField>
        </Toolbar>
      </div>
      {reader.error && <p role="alert">{reader.error}</p>}
      {index && <ListCount right={q && (
        <Link className="archive-crosslink" to={'/c/' + other + '?q=' + encodeURIComponent(q)}
          aria-label={'Search ' + archives[other].title + ' for ' + q}>
          Search {canadian ? 'Australia' : 'Faded Page'} →
        </Link>
      )}>
        {books.length > limit && 'Showing ' + number(limit) + ' of '}{number(books.length)} {books.length === 1 ? 'book' : 'books'}
      </ListCount>}
      <ResultList label={meta.title} collapseActions>
        {failure ? <ErrorMessage message={failure} onRetry={() => { setFailure(''); setAttempt((v) => v + 1); }} />
          : !index ? <SkeletonRows /> : !books.length ? (
            <ListMessage title="No matching books" sub="Try a shorter title or an author’s surname."
              action={<button type="button" className="press" style={rowSecondary} onClick={() => {
                search.onSubmit(''); search.setText(''); setParams({}, { replace: true });
              }}>Show all books</button>} />
          ) : books.slice(0, limit).map((book) =>
            <ArchiveResult key={book.ref} book={book} query={q} format={format} reader={reader} lists={lists} onImport={setUpload} />
          )}
      </ResultList>
      <LoadMore more={books.length > limit} loading={false} onMore={() => setLimit((n) => n + pageSize)} />
      {upload && <UploadModal edition={upload} onClose={() => setUpload(null)}
        onDone={async (id) => { await api.addToLibrary(id); await refreshLibrary(); navigate('/read/' + id + '/1'); }}
        onPaper={(id) => navigate('/paper/' + id)} />}
    </ListPage>
  );
}

function ArchiveResult({ book, query, format, reader, lists, onImport }: {
  book: ArchiveBook; query: string; format: string; reader: ReturnType<typeof useCollectionReader>;
  lists: ReturnType<typeof useLists>; onImport: (book: ArchiveBook) => void;
}) {
  const canadian = book.source === 'faded-page';
  const { ref, title, author, year, aliases } = book;
  const item = { ref, title, by: author };
  const own = reader.owned(ref, book);
  const links = archiveLinks(book);
  const main = links.find((link) => link.format === format) ?? links[0];
  const extra = links.find((link) => link.format === 'epub' || link.format === 'pdf');
  const open = () => {
    if (own) reader.open(item, book);
    else window.open(main.url, '_blank', 'noopener,noreferrer');
  };
  const label = reader.busy === ref ? 'Opening…' : own?.label ?? archiveAction(main);
  const byline = <>
    {archiveAuthor(book, query)}{year && <span title="Year in the archive catalog"> · {year}</span>}
    {!canadian && <span className="archive-formats"> · {links.map((l) => l.label).join(' / ')}</span>}
  </>;
  const importFile = () => onImport(book);
  const secondary = own ? main : [links[0], extra].find((link) => link && link !== main);
  return (
    <Row title={title} meta={byline} onOpen={open} collect={item}
      thumb={<span className="archive-cover"><EditionCover item={item} /></span>}
      details={<>
        <p style={{ margin: '0 0 10px' }}>
          {archives[book.source].title} #{book.id}
          {aliases.length > 0 && ' · ' + author + ' also wrote as ' + aliases.join(', ')}
        </p>
        <div className="archive-options">
          {links.map((link) => <a key={link.label} href={link.url} target="_blank" rel="noreferrer" style={detailLink}>
            {canadian ? 'Choose a format on Faded Page' : link.label} ↗
          </a>)}
        </div>
      </>}
      sheet={[
        { actions: [{ label, icon: <I.book size={18} />, onSelect: open, href: own ? undefined : main.url, external: !own }] },
        { actions: [
          ...links.filter((l) => own || l !== main).map((link) => ({
            label: link.label, icon: <DownloadGlyph />, href: link.url, external: true,
          })),
          { label: 'Import file into Grove', icon: <I.upload size={18} />, onSelect: importFile },
        ] },
      ]}
      actions={<>
        {secondary && <a href={secondary.url} target="_blank" rel="noreferrer" className="press" style={rowSecondary}>{secondary.label} ↗</a>}
        <button type="button" className="press" style={rowSecondary} onClick={importFile} aria-label={'Import a file for ' + title}>
          <I.upload size={14} /> Import
        </button>
        <AddToList item={item} compact lists={lists} />
      </>}
      primary={own
        ? <button type="button" disabled={!!reader.busy} onClick={open} className="press gk-keep gk-primary" style={rowPrimary}>{label}</button>
        : <a className="press gk-keep gk-primary" style={rowPrimary} href={main.url} target="_blank" rel="noreferrer">
          {label === 'Read online' ? <>Read<span className="gk-desk"> online</span></> : label} ↗
        </a>}
    />
  );
}
