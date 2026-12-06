/**
 * Open textbooks and open-access academic books: search Grove's index of the Open Textbook Library and the Directory
 * of Open Access Books, read PDFs in the PDF reader (notes, highlights, Ask AI), download them, or collect them.
 */
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BookThumb, I } from '../components/icons';
import { openCover } from '../lib/books/covers';
import { AddToList } from '../components/AddToList';
import {
  Chip, ChipRail, DownloadGlyph, ListHeader, ListMessage, ListPage, Row, SearchBar, SearchResults, Toolbar,
  detailLink, rowPrimary, rowSecondary, usePagedSearch, useSearchParam, type SheetAction,
} from '../components/CollectionKit';
import { builtInById } from '../lib/collections';
import { OPEN_KINDS, OPEN_TOPICS, openPdfUrl, searchOpen, type OpenHit } from '../lib/books/open';

const meta = builtInById('open-library')!;

export default function OpenLibrary() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const kind = params.get('kind') ?? '';

  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };
  const search = useSearchParam(q, (v) => set('q', v));
  const results = usePagedSearch<OpenHit>(`${q}|${kind}`, (page) => searchOpen({ q, kind, page }));
  const suggest = (t: string) => { search.setText(t); set('q', t); };

  return (
    <ListPage>
      <ListHeader back={{ label: 'Discover', to: '/discover' }} eyebrow={`Collection · ${meta.count}`} title={meta.title}
        sub="University textbooks from the Open Textbook Library and peer-reviewed books from the Directory of Open Access Books. Read them here with highlights, notes and Ask AI, or download the PDF."
        source={meta.source} />

      <Toolbar>
        <SearchBar label="Search open books" placeholder="Search title, author, subject…" value={search.text} onChange={search.onChange} onSubmit={search.onSubmit} />
      </Toolbar>
      <ChipRail label="Kind of book">
        {OPEN_KINDS.map(([v, l]) => <Chip key={v} on={kind === v} onClick={() => set('kind', v)}>{l}</Chip>)}
        {!q && <span aria-hidden style={{ width: 1, alignSelf: 'stretch', background: 'var(--line-2)', margin: '4px 6px' }} />}
        {!q && OPEN_TOPICS.map((t) => (
          <button key={t} type="button" className="gk-chip" onClick={() => suggest(t)} title={`Search for ${t}`}
            style={{ padding: '6px 12px', borderRadius: 30, fontSize: 12.5, border: '1px dashed var(--line-2)', background: 'transparent', color: 'var(--ink-2)', display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}>
            <I.search size={12} />{t}
          </button>
        ))}
      </ChipRail>

      <SearchResults search={results} label={meta.title} noun="books"
        empty={<ListMessage title="No book matches that search" sub="Try a broader subject, or switch between textbooks and academic books." />}>
        {(b) => {
          const outside = !b.pdf ? (b.pdf_url ?? b.read_url) : null;
          const read = () => (b.pdf ? navigate(`/paper/${b.id}`) : outside ? window.open(outside, '_blank', 'noopener') : undefined);
          const readLabel = b.pdf ? 'Read' : b.pdf_url ? 'Open PDF' : 'Read online';
          const subjects = b.subjects ? b.subjects.split('; ').slice(0, 5).join(', ') : '';
          const links: SheetAction[] = [
            ...(b.pdf ? [{ label: 'Download PDF', icon: <DownloadGlyph />, href: openPdfUrl(b.id, true), download: true }] : []),
            ...(b.read_url ? [{ label: 'Book page', icon: <I.link size={18} />, href: b.read_url, external: true }] : []),
          ];
          return (
            <Row key={b.id}
              title={b.title}
              thumb={<BookThumb src={openCover(b.id)} />}
              meta={`${b.kind === 'textbook' ? 'Textbook' : 'Academic book'} · ${[b.authors, b.publisher, b.year].filter(Boolean).join(' · ')}`}
              onOpen={read}
              details={
                <>
                  {b.abstract && <p style={{ margin: '0 0 8px', maxWidth: 820, userSelect: 'text' }}>{b.abstract}{b.abstract.length >= 318 ? '…' : ''}</p>}
                  <div style={{ display: 'flex', gap: '6px 14px', flexWrap: 'wrap', fontSize: 12.5, color: 'var(--ink-3)' }}>
                    {b.licence && <span>{b.licence}</span>}
                    {subjects && <span>{subjects}</span>}
                    {b.read_url && <a className="gk-desk" href={b.read_url} target="_blank" rel="noreferrer" style={detailLink}>Book page ↗</a>}
                    {!b.pdf && b.pdf_url && <span>The publisher serves this book only on its own site. Download it there and open the file in Grove to annotate it.</span>}
                  </div>
                </>
              }
              collect={{ ref: `paper:${b.id}`, title: b.title, by: b.authors ?? undefined }}
              sheet={[
                ...(b.pdf || outside ? [{ actions: [{ label: readLabel, icon: <I.book size={18} />, onSelect: read, external: !b.pdf }] }] : []),
                { actions: links },
              ]}
              actions={<>
                {b.pdf ? <a href={openPdfUrl(b.id, true)} download title="Download the PDF" className="press" style={rowSecondary}>PDF</a> : null}
                <AddToList compact item={{ ref: `paper:${b.id}`, title: b.title, by: b.authors ?? undefined }} />
              </>}
              primary={b.pdf ? (
                <button type="button" onClick={read} className="press gk-keep gk-primary" style={{ ...rowPrimary, minWidth: 84 }}><I.book size={14} /> Read</button>
              ) : outside ? (
                <a href={outside} target="_blank" rel="noreferrer" title="This publisher only serves the book on its own site" className="press gk-keep gk-primary" style={{ ...rowPrimary, minWidth: 84 }}>
                  <I.book size={14} /> {readLabel} ↗
                </a>
              ) : undefined}
            />
          );
        }}
      </SearchResults>
    </ListPage>
  );
}
