/**
 * Papers: discover the systems papers the interview library critiques and the classic "papers every developer should
 * read", keep a reading list, pick up where you left off, and jump to the graph of how they connect.
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BookThumb, ExternalMark, I } from '../components/icons';
import { docCover } from '../lib/books/covers';
import { card } from '../components/ui';
import { COLLECTIONS, citedByOf, citeLine, downloadAddress, papers, searchText, topicLabel, topics, type Collection, type Paper } from '../lib/papers/catalog';
import { loadGuide, type Guide } from '../lib/papers/guide';
import { builtInFor } from '../lib/collections';
import { AddToList } from '../components/AddToList';
import {
  Chip, ChipRail, DownloadGlyph, FilterIcon, GroupHeader, IconButton, ListCount, ListHeader, ListMessage, ListPage, LoadMore, OptionGroup,
  ResultList, Row, SearchBar, SelectField, Sheet, Toolbar, detailLink, rowPrimary, rowSecondary, type SheetGroup,
} from '../components/CollectionKit';
import {
  STATUS_LABEL, allAnnotations, allStates, onPapersChange, setStatus,
  type PaperState, type PaperStatus,
} from '../lib/papers/store';

type Shelf = 'all' | PaperStatus | 'annotated';
type Sort = 'topic' | 'new' | 'old' | 'title' | 'recent' | 'cited';
const SHELVES: [Shelf, string][] = [['all', 'All'], ['want', 'Reading list'], ['reading', 'Reading'], ['read', 'Read'], ['annotated', 'Annotated']];
const SORTS: [Sort, string][] = [['topic', 'By topic'], ['cited', 'Most cited here'], ['new', 'Newest'], ['old', 'Oldest'], ['title', 'Title'], ['recent', 'Recently read']];
const STEP = 60;
const haystack = new Map(papers.map((p) => [p.id, searchText(p)]));
const topicOrder = new Map(topics.map((t, i) => [t.id, i]));

function usePaperShelves() {
  const [states, setStates] = useState<Map<string, PaperState>>(new Map());
  const [counts, setCounts] = useState<Map<string, number>>(new Map());
  useEffect(() => {
    const load = async () => {
      const [s, a] = await Promise.all([allStates(), allAnnotations()]);
      setStates(new Map(s.map((x) => [x.paperId, x])));
      const c = new Map<string, number>();
      for (const x of a) c.set(x.paperId, (c.get(x.paperId) ?? 0) + 1);
      setCounts(c);
    };
    load();
    return onPapersChange(load);
  }, []);
  return { states, counts };
}

/** One catalog collection (`fixed`), or every catalog document when no collection is given. */
export default function Papers({ fixed }: { fixed?: Collection }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const meta = fixed ? builtInFor(fixed) : undefined;
  const { states, counts } = usePaperShelves();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [filters, setFilters] = useState(false);
  // Long lists render in steps of 60 rows as you scroll, so a phone does not lay out 400 rows at once.
  const [limit, setLimit] = useState(STEP);
  const topic = params.get('topic') ?? '';
  const collection = fixed ?? ((params.get('list') ?? '') as Collection | '');
  const shelf = (params.get('shelf') ?? 'all') as Shelf;
  const sort = (params.get('sort') ?? 'topic') as Sort;
  const noun = collection === 'open' ? 'book' : 'paper';

  const set = (key: string, value: string, fallback = '') => {
    const next = new URLSearchParams(params);
    if (value && value !== fallback) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };

  const viewKey = `${query}|${topic}|${collection}|${shelf}|${sort}`;
  const [lastView, setLastView] = useState(viewKey);
  if (viewKey !== lastView) { setLastView(viewKey); setLimit(STEP); }

  const list = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const rows = papers.filter((p) => {
      if (topic && p.topicId !== topic) return false;
      if (collection && !p.collections.includes(collection)) return false;
      const st = states.get(p.id);
      if (shelf === 'annotated' ? !counts.get(p.id) : shelf !== 'all' && st?.status !== shelf) return false;
      const hay = haystack.get(p.id)!;
      return words.every((w) => hay.includes(w));
    });
    const year = (p: Paper) => p.year ?? 0;
    const last = (p: Paper) => states.get(p.id)?.lastReadAt ?? '';
    if (sort === 'new') rows.sort((a, b) => year(b) - year(a));
    else if (sort === 'old') rows.sort((a, b) => year(a) - year(b));
    else if (sort === 'title') rows.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === 'recent') rows.sort((a, b) => last(b).localeCompare(last(a)));
    else if (sort === 'cited') rows.sort((a, b) => citedByOf(b.id).length - citedByOf(a.id).length);
    else rows.sort((a, b) => topicOrder.get(a.topicId)! - topicOrder.get(b.topicId)!);
    return rows;
  }, [query, topic, collection, shelf, sort, states, counts]);

  const reading = useMemo(
    () => [...states.values()].filter((s) => s.status === 'reading').sort((a, b) => (b.lastReadAt ?? '').localeCompare(a.lastReadAt ?? '')).slice(0, 3),
    [states],
  );
  const scope = collection ? papers.filter((p) => p.collections.includes(collection)) : papers;
  const shelfCount = (s: Shelf) => s === 'all' ? scope.length : s === 'annotated' ? scope.filter((p) => counts.get(p.id)).length : scope.filter((p) => states.get(p.id)?.status === s).length;
  const topicChoices = (Object.keys(COLLECTIONS) as Collection[]).filter((c) => !collection || c === collection)
    .flatMap((c) => topics.filter((t) => t.collection === c));
  const graph = collection !== 'open' ? () => navigate(`/papers/graph${collection ? `?list=${collection}` : ''}`) : undefined;
  const filtered = (topic ? 1 : 0) + (sort !== 'topic' ? 1 : 0);
  const onSearch = (v: string) => { setQuery(v); set('q', v); };

  return (
    <ListPage>
      <ListHeader
        back={{ label: 'Discover', to: '/discover' }}
        title={meta?.title ?? 'Everything in the catalog'}
        sub={meta ? meta.blurb : `${papers.length} documents across every collection.`}
        source={meta?.source}
        phoneAction={graph && <IconButton label="Graph of how they connect" onClick={graph}><I.layers size={20} /></IconButton>}
      />

      {reading.length > 0 && shelf === 'all' && !query && !topic && (
        <section aria-label="Continue reading" style={{ marginBottom: 18 }}>
        <div className="eyebrow" style={{ marginBottom: 8 }}>Continue reading</div>
        <div className="grove-chiprow" style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          {reading.map((s) => {
            const p = papers.find((x) => x.id === s.paperId);
            if (!p) return null;
            const pct = s.pages ? Math.round((s.page / s.pages) * 100) : 0;
            return (
              <button key={p.id} type="button" className="press" onClick={() => navigate(`/paper/${p.id}`)}
                style={{ ...card, width: 280, padding: '12px 14px', textAlign: 'left', color: 'var(--ink)', display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span style={{ fontFamily: 'var(--read)', fontSize: 16.5, lineHeight: 1.25, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>{p.short}</span>
                <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>Page {s.page}{s.pages ? ` of ${s.pages}` : ''}{counts.get(p.id) ? ` · ${counts.get(p.id)} highlights` : ''}</span>
                <span style={{ height: 3, borderRadius: 3, background: 'var(--line)', overflow: 'hidden', width: '100%' }}>
                  <span style={{ display: 'block', height: '100%', width: `${pct}%`, background: 'var(--accent)' }} />
                </span>
              </button>
            );
          })}
        </div>
        </section>
      )}

      <Toolbar>
        <SearchBar label={`Search ${noun}s`} placeholder="Search title, author, year…" value={query} onChange={onSearch} />
        <span className="gk-desk" style={{ display: 'contents' }}>
          <SelectField label="Topic" value={topic} onChange={(v) => set('topic', v)} style={{ maxWidth: 280 }}>
            <option value="">All topics ({scope.length})</option>
            {(Object.keys(COLLECTIONS) as Collection[]).filter((c) => !collection || c === collection).map((c) => (
              <optgroup key={c} label={COLLECTIONS[c].label}>
                {topics.filter((t) => t.collection === c).map((t) => <option key={t.id} value={t.id}>{t.label} ({t.count})</option>)}
              </optgroup>
            ))}
          </SelectField>
          <SelectField label="Sort" value={sort} onChange={(v) => set('sort', v, 'topic')}>
            {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </SelectField>
          {graph && <button type="button" className="press" onClick={graph} style={{ ...rowSecondary, height: 40, color: 'var(--ink)', fontSize: 13.5 }}><I.layers size={16} /> Graph</button>}
        </span>
        <button type="button" className="gk-phone press" onClick={() => setFilters(true)} aria-label={`Sort and topic${filtered ? `, ${filtered} set` : ''}`}
          style={{ ...rowSecondary, height: 44, width: 44, padding: 0, position: 'relative', color: 'var(--ink)', borderColor: filtered ? 'var(--ink)' : 'var(--line-2)' }}>
          <FilterIcon size={19} />
          {filtered > 0 && <span style={{ position: 'absolute', top: -5, right: -5, minWidth: 18, height: 18, borderRadius: 9, background: 'var(--ink)', color: 'var(--page)', fontSize: 11, display: 'grid', placeItems: 'center' }}>{filtered}</span>}
        </button>
      </Toolbar>
      {!fixed && (
        <ChipRail label="Collection">
          <Chip on={!collection} onClick={() => set('list', '')}>Every collection</Chip>
          {(Object.keys(COLLECTIONS) as Collection[]).map((c) => (
            <Chip key={c} on={collection === c} title={COLLECTIONS[c].long} count={papers.filter((p) => p.collections.includes(c)).length}
              onClick={() => { const next = new URLSearchParams(params); next.set('list', c); next.delete('topic'); setParams(next, { replace: true }); }}>
              {COLLECTIONS[c].label}
            </Chip>
          ))}
        </ChipRail>
      )}
      <ChipRail label="Your shelves">
        {SHELVES.map(([s, l]) => <Chip key={s} on={shelf === s} count={shelfCount(s)} onClick={() => set('shelf', s, 'all')}>{l}</Chip>)}
      </ChipRail>

      <ListCount right={topic ? <button type="button" className="press" onClick={() => set('topic', '')} aria-label={`Clear topic ${topicLabel(topic)}`} style={{ ...rowSecondary, height: 28, fontSize: 12 }}>{topicLabel(topic)} <I.close size={12} /></button> : undefined}>
        {list.length ? `${list.length} ${list.length === 1 ? noun : `${noun}s`}` : ''}
      </ListCount>
      <ResultList label={meta?.title ?? 'Catalog'}>
        {list.length === 0 && (
          shelf === 'all'
            ? <ListMessage title={`No ${noun} matches that search`} sub="Try fewer words, or search by author, venue or year." action={query ? <button type="button" className="press" style={rowSecondary} onClick={() => onSearch('')}>Clear the search</button> : undefined} />
            : <ListMessage title={`Nothing on “${SHELVES.find(([s]) => s === shelf)?.[1]}” yet`} sub={shelf === 'annotated' ? 'Highlights you make while reading show up here.' : 'Set a status on any paper with its shelf menu.'} />
        )}
        {list.slice(0, limit).map((p, i) => {
          const showTopic = sort === 'topic' && !topic && (i === 0 || list[i - 1].topicId !== p.topicId);
          return (
            <div key={p.id} style={{ display: 'contents' }}>
              {showTopic && <GroupHeader first={i === 0}>{topicLabel(p.topicId)}</GroupHeader>}
              <PaperRow paper={p} state={states.get(p.id)} notes={counts.get(p.id) ?? 0} showTopic={sort !== 'topic' && !topic}
                onRead={() => navigate(`/paper/${p.id}`)} />
            </div>
          );
        })}
      </ResultList>
      <LoadMore more={list.length > limit} loading={false} onMore={() => setLimit((n) => n + STEP)} label={`Show more (${list.length - limit} left)`} />

      <Sheet open={filters} onClose={() => setFilters(false)} title="Sort and topic">
        <OptionGroup title="Sort" value={sort} options={SORTS} onChange={(v) => set('sort', v, 'topic')} />
        <div style={{ borderTop: '1px solid var(--line)', marginTop: 6, paddingTop: 6 }}>
          <OptionGroup title="Topic" value={topic} onChange={(v) => { set('topic', v); setFilters(false); }}
            options={[['', `All topics (${scope.length})`], ...topicChoices.map((t) => [t.id, `${t.label} (${t.count})`] as [string, string])]} />
        </div>
      </Sheet>
    </ListPage>
  );
}

function PaperRow({ paper: p, state, notes, showTopic, onRead }: {
  paper: Paper; state?: PaperState; notes: number; showTopic: boolean; onRead: () => void;
}) {
  const status = state?.status;
  const cited = citedByOf(p.id).length;
  const external = !p.pdfSource && p.readUrl ? p.readUrl : undefined;
  const read = () => (external ? window.open(external, '_blank', 'noopener') : onRead());
  const readLabel = external ? 'Read online' : status === 'reading' ? 'Continue' : 'Read';
  // Exceptions only: the shelf when one is set, highlights you made, and papers that do not open here.
  const metaBits = [
    citeLine(p),
    showTopic ? topicLabel(p.topicId) : '',
    cited ? `cited by ${cited}` : '',
    status ? STATUS_LABEL[status] : '',
    notes ? `${notes} ${notes === 1 ? 'highlight' : 'highlights'}` : '',
    !p.pdfSource ? (p.readUrl ? 'Reads on the web' : 'No PDF') : '',
    !p.guide && p.kind !== 'book' ? 'No reading guide' : '',
  ].filter(Boolean);
  const graphLink = p.cites?.length || cited || p.related?.length;

  const sheet: SheetGroup[] = [
    { actions: [{ label: readLabel, icon: <I.book size={18} />, onSelect: read, external: !!external }] },
    {
      title: 'Shelf',
      actions: [
        { label: 'No shelf', checked: !status, onSelect: () => setStatus(p.id, null) },
        ...(Object.keys(STATUS_LABEL) as PaperStatus[]).map((s) => ({ label: STATUS_LABEL[s], checked: status === s, onSelect: () => setStatus(p.id, status === s ? null : s) })),
      ],
    },
    {
      actions: [
        ...(p.pdfSource ? [{ label: 'Download PDF', icon: <DownloadGlyph />, href: downloadAddress(p), download: true }] : []),
        ...(graphLink ? [{ label: 'Its connections in the graph', icon: <I.layers size={18} />, href: `/papers/graph?focus=${p.id}` }] : []),
        ...(p.critique ? [{ label: 'Critique in the interview library', icon: <I.doc size={18} />, href: p.critique, external: true }] : []),
        ...(p.landing ? [{ label: 'Paper page', icon: <I.link size={18} />, href: p.landing, external: true }] : []),
        ...(p.pdfSource ? [{ label: 'Original PDF', icon: <I.doc size={18} />, href: p.pdfSource, external: true }] : []),
        ...(!p.pdfSource && p.listLink ? [{ label: 'Where the list points', icon: <I.link size={18} />, href: p.listLink, external: true }] : []),
      ],
    },
  ];

  return (
    <Row
      title={p.title}
      thumb={p.kind === 'book' ? <BookThumb src={docCover(p)} /> : undefined}
      meta={metaBits.join(' · ')}
      onOpen={read}
      details={<PaperDetails p={p} state={state} graphLink={!!graphLink} cited={cited} />}
      collect={{ ref: `paper:${p.id}`, title: p.title, by: p.authors }}
      sheet={sheet}
      moreOnDesktop
      actions={<AddToList compact item={{ ref: `paper:${p.id}`, title: p.title, by: p.authors }} />}
      primary={external ? (
        <a href={external} target="_blank" rel="noreferrer" className="press gk-keep gk-primary" style={rowPrimary}>Read online<ExternalMark /></a>
      ) : (
        <button type="button" onClick={onRead} className="press gk-keep gk-primary" style={rowPrimary}>{readLabel}</button>
      )}
    />
  );
}

function PaperDetails({ p, state, graphLink, cited }: { p: Paper; state?: PaperState; graphLink: boolean; cited: number }) {
  return (
    <>
      <Summary paper={p} />
      <div className="gk-desk" style={{ display: 'flex', gap: '6px 16px', flexWrap: 'wrap', fontSize: 13 }}>
        {p.critique && <a href={p.critique} target="_blank" rel="noreferrer" style={detailLink}>Critique in the interview library<ExternalMark /></a>}
        {p.landing && <a href={p.landing} target="_blank" rel="noreferrer" style={detailLink}>Paper page<ExternalMark /></a>}
        {p.pdfSource && <a href={downloadAddress(p)} download style={detailLink}>Download PDF</a>}
        {p.pdfSource && <a href={p.pdfSource} target="_blank" rel="noreferrer" style={detailLink}>Original PDF<ExternalMark /></a>}
        {!p.pdfSource && p.listLink && <a href={p.listLink} target="_blank" rel="noreferrer" style={detailLink}>Where the list points<ExternalMark /></a>}
        {graphLink && <a href={`/papers/graph?focus=${p.id}`} style={detailLink}>Its connections in the graph</a>}
        {p.licence && <span style={{ color: 'var(--ink-3)' }}>{p.licence}</span>}
        {cited > 0 && <span style={{ color: 'var(--ink-3)' }}>Cited by {cited} {cited === 1 ? 'paper' : 'papers'} in Grove</span>}
        {p.citations != null && <span style={{ color: 'var(--ink-3)' }}>{p.citations.toLocaleString('en-GB')} citations</span>}
        {state?.minutes ? <span style={{ color: 'var(--ink-3)' }}>{Math.round(state.minutes)} min read so far</span> : null}
      </div>
    </>
  );
}

/** The guide's summary when there is one, else the abstract. */
function Summary({ paper: p }: { paper: Paper }) {
  const [guide, setGuide] = useState<Guide | null>(null);
  useEffect(() => {
    let live = true;
    if (p.guide) loadGuide(p.id).then((g) => { if (live) setGuide(g); });
    return () => { live = false; };
  }, [p]);
  if (guide) {
    return (
      <div style={{ margin: '0 0 10px', maxWidth: 820 }}>
        <p style={{ margin: '0 0 6px', color: 'var(--ink)', userSelect: 'text' }}>{guide.tldr}</p>
        <p style={{ margin: 0, userSelect: 'text' }}>{guide.why}</p>
      </div>
    );
  }
  if (p.abstract) return <p style={{ margin: '0 0 10px', maxWidth: 820, userSelect: 'text', display: '-webkit-box', WebkitLineClamp: 8, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{p.abstract}</p>;
  if (p.guide) {
    return (
      <div aria-busy="true" style={{ display: 'grid', gap: 7, margin: '2px 0 12px', maxWidth: 620 }}>
        <span className="grove-skel" style={{ height: 11, width: '92%' }} /><span className="grove-skel" style={{ height: 11, width: '78%' }} /><span className="grove-skel" style={{ height: 11, width: '60%' }} />
      </div>
    );
  }
  return <p style={{ margin: '0 0 10px', color: 'var(--ink-3)' }}>No abstract on file.</p>;
}
