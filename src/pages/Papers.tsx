/**
 * Papers: discover the systems papers the interview library critiques and the classic "papers every developer should
 * read", keep a reading list, pick up where you left off, and jump to the graph of how they connect.
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { BookThumb, I } from '../components/icons';
import { docCover } from '../lib/books/covers';
import { ScreenHead, card, chip, fieldStyle, wrap } from '../components/ui';
import { COLLECTIONS, citedByOf, citeLine, papers, searchText, topicLabel, topics, type Collection, type Paper } from '../lib/papers/catalog';
import { loadGuide, type Guide } from '../lib/papers/guide';
import { builtInFor } from '../lib/collections';
import { AddToList } from '../components/AddToList';
import {
  STATUS_LABEL, allAnnotations, allStates, onPapersChange, setStatus,
  type PaperState, type PaperStatus,
} from '../lib/papers/store';

type Shelf = 'all' | PaperStatus | 'annotated';
type Sort = 'topic' | 'new' | 'old' | 'title' | 'recent' | 'cited';
const SHELVES: [Shelf, string][] = [['all', 'All papers'], ['want', 'Reading list'], ['reading', 'Reading'], ['read', 'Read'], ['annotated', 'Annotated']];
const SORTS: [Sort, string][] = [['topic', 'By topic'], ['cited', 'Most cited here'], ['new', 'Newest'], ['old', 'Oldest'], ['title', 'Title'], ['recent', 'Recently read']];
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
  const topic = params.get('topic') ?? '';
  const collection = fixed ?? ((params.get('list') ?? '') as Collection | '');
  const shelf = (params.get('shelf') ?? 'all') as Shelf;
  const sort = (params.get('sort') ?? 'topic') as Sort;
  const [open, setOpen] = useState<string | null>(null);

  const set = (key: string, value: string, fallback = '') => {
    const next = new URLSearchParams(params);
    if (value && value !== fallback) next.set(key, value); else next.delete(key);
    setParams(next, { replace: true });
  };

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

  return (
    <div className="grove-enter" style={{ ...wrap, maxWidth: 1240, paddingTop: 'clamp(22px, 4vw, 40px)' }}>
      <button onClick={() => navigate('/discover')} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, border: 'none', background: 'none', color: 'var(--ink-3)', fontSize: 13, padding: 0, marginBottom: 10, cursor: 'pointer' }}>
        <I.back size={15} />Discover
      </button>
      <ScreenHead
        eyebrow={meta ? `Collection · ${meta.count}` : 'All papers and books'}
        title={meta?.title ?? 'Everything in the catalog'}
        sub={meta
          ? `${meta.blurb} Most come with a reading guide pinned to the text, and you can ask Claude about any of them.`
          : `${papers.length} documents across every collection.`}
        right={meta?.source ? <a href={meta.source.url} target="_blank" rel="noreferrer" style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{meta.source.label} ↗</a> : undefined}
      />

      {reading.length > 0 && shelf === 'all' && !query && !topic && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12, marginBottom: 22 }}>
          {reading.map((s) => {
            const p = papers.find((x) => x.id === s.paperId);
            if (!p) return null;
            const pct = s.pages ? Math.round((s.page / s.pages) * 100) : 0;
            return (
              <button key={p.id} className="row-hover" onClick={() => navigate(`/paper/${p.id}`)}
                style={{ ...card, padding: '14px 16px', textAlign: 'left', color: 'var(--ink)', display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span className="eyebrow" style={{ fontSize: 10 }}>Continue reading</span>
                <span style={{ fontFamily: 'var(--read)', fontSize: 16.5, lineHeight: 1.25 }}>{p.short}</span>
                <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>Page {s.page}{s.pages ? ` of ${s.pages}` : ''}{counts.get(p.id) ? ` · ${counts.get(p.id)} highlights` : ''}</span>
                <span style={{ height: 3, borderRadius: 3, background: 'var(--line)', overflow: 'hidden' }}>
                  <span style={{ display: 'block', height: '100%', width: `${pct}%`, background: 'var(--accent)' }} />
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginBottom: 14 }}>
        <div style={{ position: 'relative', flex: '1 1 280px', maxWidth: 440 }}>
          <I.search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-3)' }} />
          <input
            aria-label="Search papers" placeholder="Search title, author, venue, year…" value={query}
            onChange={(e) => { setQuery(e.target.value); set('q', e.target.value); }}
            style={{ ...fieldStyle, paddingLeft: 36, padding: '9px 12px 9px 36px', fontSize: 14 }}
          />
        </div>
        <select aria-label="Topic" value={topic} onChange={(e) => set('topic', e.target.value)} style={{ ...fieldStyle, width: 'auto', maxWidth: '100%', minWidth: 0, padding: '9px 12px', fontSize: 14 }}>
          <option value="">All topics ({scope.length})</option>
          {(Object.keys(COLLECTIONS) as Collection[]).filter((c) => !collection || c === collection).map((c) => (
            <optgroup key={c} label={COLLECTIONS[c].label}>
              {topics.filter((t) => t.collection === c).map((t) => <option key={t.id} value={t.id}>{t.label} ({t.count})</option>)}
            </optgroup>
          ))}
        </select>
        <select aria-label="Sort" value={sort} onChange={(e) => set('sort', e.target.value, 'topic')} style={{ ...fieldStyle, width: 'auto', maxWidth: '100%', minWidth: 0, padding: '9px 12px', fontSize: 14 }}>
          {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {collection !== 'open' && <button onClick={() => navigate(`/papers/graph${collection ? `?list=${collection}` : ''}`)}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '9px 14px', borderRadius: 10, border: '1px solid var(--line-2)', background: 'var(--surface)', color: 'var(--ink)', fontSize: 14, fontWeight: 600 }}>
          <I.layers size={16} /> Graph
        </button>}
      </div>
      {!fixed && (
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10, alignItems: 'center' }}>
          <button style={{ ...chip(!collection), padding: '6px 13px', fontSize: 12.5 }} onClick={() => { set('list', ''); }}>Every collection</button>
          {(Object.keys(COLLECTIONS) as Collection[]).map((c) => (
            <button key={c} title={COLLECTIONS[c].long} style={{ ...chip(collection === c), padding: '6px 13px', fontSize: 12.5 }}
              onClick={() => { const next = new URLSearchParams(params); next.set('list', c); next.delete('topic'); setParams(next, { replace: true }); }}>
              {COLLECTIONS[c].label} <span style={{ opacity: 0.7, marginLeft: 3 }}>{papers.filter((p) => p.collections.includes(c)).length}</span>
            </button>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 16 }}>
        {SHELVES.map(([s, l]) => (
          <button key={s} style={{ ...chip(shelf === s), padding: '6px 13px', fontSize: 12.5 }} onClick={() => set('shelf', s, 'all')}>
            {l} <span style={{ opacity: 0.7, marginLeft: 3 }}>{shelfCount(s)}</span>
          </button>
        ))}
      </div>

      <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginBottom: 8 }}>{list.length} {list.length === 1 ? 'paper' : 'papers'}</div>
      <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
        {list.length === 0 && (
          <div style={{ padding: '36px 20px', textAlign: 'center', color: 'var(--ink-2)', fontSize: 14 }}>
            {shelf === 'all' ? 'No paper matches that search.' : `Nothing on "${SHELVES.find(([s]) => s === shelf)?.[1]}" yet.`}
          </div>
        )}
        {list.map((p, i) => {
          const showTopic = sort !== 'topic' || topic || i === 0 || list[i - 1].topicId !== p.topicId;
          return (
            <div key={p.id}>
              {sort === 'topic' && !topic && showTopic && (
                <div className="eyebrow" style={{ padding: '12px 16px 6px', fontSize: 10, background: 'var(--surface-2)', borderTop: i ? '1px solid var(--line)' : 'none' }}>
                  {topicLabel(p.topicId)}
                </div>
              )}
              <PaperRow
                paper={p} state={states.get(p.id)} notes={counts.get(p.id) ?? 0}
                showTopic={sort !== 'topic' && !topic} open={open === p.id}
                onToggle={() => setOpen(open === p.id ? null : p.id)}
                onRead={() => navigate(`/paper/${p.id}`)}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}

function PaperRow({ paper: p, state, notes, showTopic, open, onToggle, onRead }: {
  paper: Paper; state?: PaperState; notes: number; showTopic: boolean; open: boolean; onToggle: () => void; onRead: () => void;
}) {
  const status = state?.status;
  return (
    <div style={{ borderTop: '1px solid var(--line)' }}>
      <div className="row-hover paper-row" style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px' }}>
        <button onClick={onToggle} aria-expanded={open} aria-label={open ? 'Hide details' : 'Show details'}
          style={{ border: 'none', background: 'none', padding: 2, color: 'var(--ink-3)', transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>
          <I.chevron size={15} />
        </button>
        {p.kind === 'book' && <BookThumb src={docCover(p)} />}
        <div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={onToggle}>
          <div style={{ fontFamily: 'var(--read)', fontSize: 16, lineHeight: 1.3, color: 'var(--ink)' }}>{p.title}</div>
          <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {citeLine(p)}{showTopic ? ` · ${topicLabel(p.topicId)}` : ''}
          </div>
        </div>
        <div className="grove-browse-meta" style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 'none' }}>
          {p.guide && <span title="Has a reading guide pinned to the text" style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.06em', color: 'var(--accent)', border: '1px solid var(--accent)', borderRadius: 5, padding: '1px 5px' }}>GUIDE</span>}
          {citedByOf(p.id).length > 0 && <span title={`Cited by ${citedByOf(p.id).length} papers in this catalog`} style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 12, color: 'var(--ink-3)' }}><I.link size={13} />{citedByOf(p.id).length}</span>}
          {notes > 0 && <span title={`${notes} highlights`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--ink-3)' }}><I.highlight size={14} />{notes}</span>}
          {!p.pdfSource && <span title="No open PDF found; you can open your own copy" style={{ fontSize: 11, color: 'var(--ink-3)', fontFamily: 'var(--mono)' }}>NO PDF</span>}
          <AddToList compact item={{ ref: `paper:${p.id}`, title: p.title, by: p.authors }} />
          <select
            aria-label={`Status of ${p.short}`} value={status ?? ''}
            onChange={(e) => setStatus(p.id, (e.target.value || null) as PaperStatus | null)}
            style={{ ...fieldStyle, width: 'auto', padding: '5px 8px', fontSize: 12.5, background: status ? 'var(--surface-2)' : 'transparent' }}
          >
            <option value="">Not saved</option>
            {(Object.keys(STATUS_LABEL) as PaperStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
          {!p.pdfSource && p.readUrl ? (
            <a href={p.readUrl} target="_blank" rel="noreferrer" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 9, background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 13, fontWeight: 600, textDecoration: 'none' }}>
              <I.book size={14} /> Read online ↗
            </a>
          ) : (
            <button onClick={onRead} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 9, border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 13, fontWeight: 600 }}>
              <I.book size={14} /> {status === 'reading' ? 'Continue' : 'Read'}
            </button>
          )}
        </div>
      </div>
      {open && (
        <div style={{ padding: `2px 16px 14px ${p.kind === 'book' ? 99 : 47}px`, fontSize: 13.5, lineHeight: 1.55, color: 'var(--ink-2)' }}>
          <Summary paper={p} />
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
            {p.critique && <a href={p.critique} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)', fontWeight: 600 }}>Critique in the interview library ↗</a>}
            {p.landing && <a href={p.landing} target="_blank" rel="noreferrer" style={{ color: 'var(--ink-2)' }}>Paper page ↗</a>}
            {p.pdfSource && <a href={`/api/papers/${p.id}/pdf?download=1`} download style={{ color: 'var(--ink-2)' }}>Download PDF</a>}
            {p.pdfSource && <a href={p.pdfSource} target="_blank" rel="noreferrer" style={{ color: 'var(--ink-2)' }}>Original PDF ↗</a>}
            {p.licence && <span style={{ color: 'var(--ink-3)' }}>{p.licence}</span>}
            {!p.pdfSource && p.listLink && <a href={p.listLink} target="_blank" rel="noreferrer" style={{ color: 'var(--ink-2)' }}>Where the list points ↗</a>}
            {(p.cites?.length || citedByOf(p.id).length || p.related?.length) ? <a href={`/papers/graph?focus=${p.id}`} style={{ color: 'var(--ink-2)' }}>Its connections in the graph</a> : null}
            {p.citations != null && <span style={{ color: 'var(--ink-3)' }}>{p.citations.toLocaleString()} citations</span>}
            {state?.minutes ? <span style={{ color: 'var(--ink-3)' }}>{Math.round(state.minutes)} min read so far</span> : null}
          </div>
        </div>
      )}
    </div>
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
        <p style={{ margin: '0 0 6px', color: 'var(--ink)' }}>{guide.tldr}</p>
        <p style={{ margin: 0 }}>{guide.why}</p>
      </div>
    );
  }
  if (p.abstract) return <p style={{ margin: '0 0 10px', maxWidth: 820 }}>{p.abstract}</p>;
  return <p style={{ margin: '0 0 10px', color: 'var(--ink-3)' }}>{p.guide ? 'Loading the summary…' : 'No abstract on file.'}</p>;
}
