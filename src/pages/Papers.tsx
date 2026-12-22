/**
 * The papers library, by subject and topic: search it, keep a reading list, pick up where you left off, and jump to
 * the graph of how papers connect. The free and open books use the same page without subjects.
 */
import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BookThumb, I } from '../components/icons';
import { docCover } from '../lib/books/covers';
import { card } from '../components/ui';
import { citedByOf, citeLine, downloadAddress, isBook, papers, searchText, subjectById, subjectOf, subjects, topicLabel, topics, type Paper } from '../lib/papers/catalog';
import { loadGuide, type Guide } from '../lib/papers/guide';
import { builtInById } from '../lib/collections';
import { AddToList } from '../components/AddToList';
import {
  Badge, Chip, ChipRail, DownloadGlyph, FilterIcon, GroupHeader, IconButton, ListCount, ListHeader, ListMessage, ListPage, LoadMore, OptionGroup,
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
const halves = { papers: papers.filter((p) => !isBook(p)), books: papers.filter(isBook) };
/** The papers of one subject, or all the papers, or the books. */
const scopes = new Map<string, Paper[]>([...Object.entries(halves), ...subjects.map((s) => [s.id, halves.papers.filter((p) => subjectOf(p.topicId) === s)] as const)]);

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

export default function Papers({ holds }: { holds: 'papers' | 'books' }) {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const meta = builtInById(holds === 'books' ? 'open-books' : 'papers')!;
  const { states, counts } = usePaperShelves();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [filters, setFilters] = useState(false);
  // Long lists render in steps of 60 rows as you scroll, so a phone does not lay out 400 rows at once.
  const [limit, setLimit] = useState(STEP);
  const inHolds = topics.filter((t) => !t.subject === (holds === 'books'));
  // A topic brings its subject along. Topics from before the subjects existed are ignored.
  const chosen = inHolds.find((t) => t.id === params.get('topic'));
  const topic = chosen?.id ?? '';
  const subject = holds === 'papers' ? subjectById(chosen?.subject ?? params.get('subject') ?? undefined) : undefined;
  const shelf = (params.get('shelf') ?? 'all') as Shelf;
  const sort = (params.get('sort') ?? 'topic') as Sort;
  const noun = holds === 'books' ? 'book' : 'paper';

  const set = (key: string, value: string, fallback = '') => {
    const next = new URLSearchParams(params);
    if (value && value !== fallback) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };

  const viewKey = `${query}|${topic}|${subject?.id}|${shelf}|${sort}`;
  const [lastView, setLastView] = useState(viewKey);
  if (viewKey !== lastView) { setLastView(viewKey); setLimit(STEP); }

  const scope = scopes.get(subject?.id ?? holds)!;
  // Not memoised by hand: a pass over 700 rows is quick.
  const list = (() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const rows = scope.filter((p) => {
      if (topic && p.topicId !== topic) return false;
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
    else rows.sort((a, b) => topicOrder.get(a.topicId)! - topicOrder.get(b.topicId)! || year(a) - year(b));
    return rows;
  })();

  const reading = [...states.values()].filter((s) => s.status === 'reading' && scope.some((p) => p.id === s.paperId)).sort((a, b) => (b.lastReadAt ?? '').localeCompare(a.lastReadAt ?? '')).slice(0, 3);
  const shelfCount = (s: Shelf) => s === 'all' ? scope.length : s === 'annotated' ? scope.filter((p) => counts.get(p.id)).length : scope.filter((p) => states.get(p.id)?.status === s).length;
  const topicChoices = subject ? inHolds.filter((t) => t.subject === subject.id) : inHolds;
  const setSubject = (id: string) => {
    const next = new URLSearchParams(params);
    next.delete('topic');
    if (id) next.set('subject', id); else next.delete('subject');
    setParams(next, { replace: true });
  };
  const graph = holds === 'papers' ? () => navigate(`/papers/graph${subject ? `?subject=${subject.id}` : ''}`) : undefined;
  const filtered = (topic ? 1 : 0) + (sort !== 'topic' ? 1 : 0);
  const onSearch = (v: string) => { setQuery(v); set('q', v); };

  return (
    <ListPage>
      <ListHeader
        back={{ label: 'Libraries', to: '/libraries' }}
        eyebrow={subject ? `Papers · ${scope.length}` : `Library · ${meta.count}`}
        title={subject?.label ?? meta.title}
        sub={subject?.blurb ?? meta.blurb}
        source={meta.source}
        phoneAction={graph && <IconButton label="Graph of how they connect" onClick={graph} style={{ color: 'var(--accent)' }}><I.layers size={20} /></IconButton>}
      />

      {reading.length > 0 && shelf === 'all' && !query && !topic && (
        <div className="grove-chiprow" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 18 }} aria-label="Continue reading">
          {reading.map((s) => {
            const p = papers.find((x) => x.id === s.paperId);
            if (!p) return null;
            const pct = s.pages ? Math.round((s.page / s.pages) * 100) : 0;
            return (
              <button key={p.id} type="button" className="press" onClick={() => navigate(`/paper/${p.id}`)}
                style={{ ...card, width: 280, padding: '12px 14px', textAlign: 'left', color: 'var(--ink)', display: 'flex', flexDirection: 'column', gap: 5 }}>
                <span className="eyebrow" style={{ fontSize: 10 }}>Continue reading</span>
                <span style={{ fontFamily: 'var(--read)', fontSize: 16.5, lineHeight: 1.25, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>{p.short}</span>
                <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>Page {s.page}{s.pages ? ` of ${s.pages}` : ''}{counts.get(p.id) ? ` · ${counts.get(p.id)} highlights` : ''}</span>
                <span style={{ height: 3, borderRadius: 3, background: 'var(--line)', overflow: 'hidden', width: '100%' }}>
                  <span style={{ display: 'block', height: '100%', width: `${pct}%`, background: 'var(--accent)' }} />
                </span>
              </button>
            );
          })}
        </div>
      )}

      <Toolbar>
        <SearchBar label={`Search ${noun}s`} placeholder="Search title, author, year…" value={query} onChange={onSearch} />
        <span className="gk-desk" style={{ display: 'contents' }}>
          <SelectField label="Topic" value={topic} onChange={(v) => set('topic', v)} style={{ maxWidth: 280 }}>
            <option value="">All topics ({scope.length})</option>
            {holds === 'papers' && !subject
              ? subjects.map((s) => (
                <optgroup key={s.id} label={s.label}>
                  {inHolds.filter((t) => t.subject === s.id).map((t) => <option key={t.id} value={t.id}>{t.label} ({t.count})</option>)}
                </optgroup>
              ))
              : topicChoices.map((t) => <option key={t.id} value={t.id}>{t.label} ({t.count})</option>)}
          </SelectField>
          <SelectField label="Sort" value={sort} onChange={(v) => set('sort', v, 'topic')}>
            {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </SelectField>
          {graph && <button type="button" className="press" onClick={graph} style={{ ...rowSecondary, height: 40, color: 'var(--ink)', fontSize: 13.5 }}><I.layers size={16} /> Graph</button>}
        </span>
        <button type="button" className="gk-phone press" onClick={() => setFilters(true)} aria-label={`Sort and topic${filtered ? `, ${filtered} set` : ''}`}
          style={{ ...rowSecondary, height: 44, width: 44, padding: 0, position: 'relative', color: filtered ? 'var(--accent)' : 'var(--ink)', borderColor: filtered ? 'var(--accent)' : 'var(--line-2)' }}>
          <FilterIcon size={19} />
          {filtered > 0 && <span style={{ position: 'absolute', top: -5, right: -5, minWidth: 18, height: 18, borderRadius: 9, background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 11, display: 'grid', placeItems: 'center' }}>{filtered}</span>}
        </button>
      </Toolbar>
      {holds === 'papers' && (
        <ChipRail label="Subject">
          <Chip on={!subject} onClick={() => setSubject('')}>All subjects</Chip>
          {subjects.map((s) => <Chip key={s.id} on={subject === s} title={s.blurb} onClick={() => setSubject(s.id)}>{s.label}</Chip>)}
        </ChipRail>
      )}
      <ChipRail label="Your shelves">
        {SHELVES.map(([s, l]) => <Chip key={s} on={shelf === s} count={shelfCount(s)} onClick={() => set('shelf', s, 'all')}>{l}</Chip>)}
      </ChipRail>

      <ListCount right={topic ? <button type="button" className="press" onClick={() => set('topic', '')} aria-label={`Clear topic ${topicLabel(topic)}`} style={{ ...rowSecondary, height: 28, fontSize: 12 }}>{topicLabel(topic)} <I.close size={12} /></button> : undefined}>
        {list.length} {list.length === 1 ? noun : `${noun}s`}
      </ListCount>
      <ResultList label={subject?.label ?? meta.title}>
        {list.length === 0 && (
          shelf === 'all'
            ? <ListMessage title={`No ${noun} matches that search`} sub="Try fewer words, or search by author, venue or year." action={query ? <button type="button" className="press" style={rowSecondary} onClick={() => onSearch('')}>Clear the search</button> : undefined} />
            : <ListMessage title={`Nothing on “${SHELVES.find(([s]) => s === shelf)?.[1]}” yet`} sub={shelf === 'annotated' ? 'Highlights you make while reading show up here.' : 'Set a status on any paper with its shelf menu.'} />
        )}
        {list.slice(0, limit).map((p, i) => {
          const showTopic = sort === 'topic' && !topic && (i === 0 || list[i - 1].topicId !== p.topicId);
          return (
            <div key={p.id} style={{ display: 'contents' }}>
              {showTopic && <GroupHeader first={i === 0}>{holds === 'papers' && !subject ? `${subjectOf(p.topicId)?.label}: ` : ''}{topicLabel(p.topicId)}</GroupHeader>}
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
  const graphLink = p.cites?.length || cited || p.related?.length;

  const sheet: SheetGroup[] = [
    { actions: [{ label: readLabel, icon: <I.book size={18} />, onSelect: read, external: !!external }] },
    {
      title: 'Shelf',
      actions: [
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
      badges={<>
        {p.guide && <Badge tone="accent" title="Has a reading guide pinned to the text">GUIDE</Badge>}
        {cited > 0 && <Badge title={`Cited by ${cited} ${cited === 1 ? 'paper' : 'papers'} in Grove`}><I.link size={12} />cited by {cited}</Badge>}
        {notes > 0 && <Badge title={`${notes} highlights`}><I.highlight size={13} />{notes}</Badge>}
        {!p.pdfSource && <Badge title="No open PDF found; you can open your own copy">{p.readUrl ? 'WEB' : 'NO PDF'}</Badge>}
      </>}
      meta={`${citeLine(p)}${showTopic ? ` · ${topicLabel(p.topicId)}` : ''}${!p.guide && p.kind !== 'book' ? ' · No reading guide' : ''}`}
      onOpen={read}
      details={<PaperDetails p={p} state={state} graphLink={!!graphLink} />}
      collect={{ ref: `paper:${p.id}`, title: p.title, by: p.authors }}
      sheet={sheet}
      actions={<>
        <select aria-label={`Shelf for ${p.short}`} className="gk-select" value={status ?? ''}
          onChange={(e) => setStatus(p.id, (e.target.value || null) as PaperStatus | null)}
          style={{ height: 34, fontSize: 12.5, backgroundPosition: 'calc(100% - 15px) 15px, calc(100% - 10px) 15px', paddingRight: 26, backgroundColor: status ? 'var(--surface-2)' : 'transparent', color: status ? 'var(--ink)' : 'var(--ink-2)' }}>
          <option value="">No shelf</option>
          {(Object.keys(STATUS_LABEL) as PaperStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        <AddToList compact item={{ ref: `paper:${p.id}`, title: p.title, by: p.authors }} />
      </>}
      primary={external ? (
        <a href={external} target="_blank" rel="noreferrer" className="press gk-keep gk-primary" style={rowPrimary}><I.book size={14} /> Read online ↗</a>
      ) : (
        <button type="button" onClick={onRead} className="press gk-keep gk-primary" style={rowPrimary}><I.book size={14} /> {readLabel}</button>
      )}
    />
  );
}

function PaperDetails({ p, state, graphLink }: { p: Paper; state?: PaperState; graphLink: boolean }) {
  return (
    <>
      <Summary paper={p} />
      <div className="gk-desk" style={{ display: 'flex', gap: '6px 16px', flexWrap: 'wrap', fontSize: 13 }}>
        {p.critique && <a href={p.critique} target="_blank" rel="noreferrer" style={{ ...detailLink, color: 'var(--accent)' }}>Critique in the interview library ↗</a>}
        {p.landing && <a href={p.landing} target="_blank" rel="noreferrer" style={detailLink}>Paper page ↗</a>}
        {p.pdfSource && <a href={downloadAddress(p)} download style={detailLink}>Download PDF</a>}
        {p.pdfSource && <a href={p.pdfSource} target="_blank" rel="noreferrer" style={detailLink}>Original PDF ↗</a>}
        {!p.pdfSource && p.listLink && <a href={p.listLink} target="_blank" rel="noreferrer" style={detailLink}>Where the list points ↗</a>}
        {graphLink && <a href={`/papers/graph?focus=${p.id}`} style={detailLink}>Its connections in the graph</a>}
        {p.licence && <span style={{ color: 'var(--ink-3)' }}>{p.licence}</span>}
        {p.citations != null && <span style={{ color: 'var(--ink-3)' }}>{p.citations.toLocaleString('en-GB')} citations</span>}
        {state?.minutes ? <span style={{ color: 'var(--ink-3)' }}>{Math.round(state.minutes)} min read so far</span> : null}
      </div>
    </>
  );
}

/** The guide's summary when there is one, else the abstract, else our one sentence on it. */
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
  if (p.note) return <p style={{ margin: '0 0 10px', maxWidth: 820, userSelect: 'text' }}>{p.note}</p>;
  if (p.guide) {
    return (
      <div aria-busy="true" style={{ display: 'grid', gap: 7, margin: '2px 0 12px', maxWidth: 620 }}>
        <span className="grove-skel" style={{ height: 11, width: '92%' }} /><span className="grove-skel" style={{ height: 11, width: '78%' }} /><span className="grove-skel" style={{ height: 11, width: '60%' }} />
      </div>
    );
  }
  return <p style={{ margin: '0 0 10px', color: 'var(--ink-3)' }}>No abstract on file.</p>;
}
