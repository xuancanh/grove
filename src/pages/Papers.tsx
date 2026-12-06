/** Papers: discover the systems papers the interview library critiques, keep a reading list, pick up where you left off. */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { I } from '../components/icons';
import { ScreenHead, card, chip, fieldStyle, wrap } from '../components/ui';
import { citeLine, papers, searchText, topicLabel, topics, type Paper } from '../lib/papers/catalog';
import {
  STATUS_LABEL, allAnnotations, allStates, onPapersChange, setStatus,
  type PaperState, type PaperStatus,
} from '../lib/papers/store';

type Shelf = 'all' | PaperStatus | 'annotated';
type Sort = 'topic' | 'new' | 'old' | 'title' | 'recent';
const SHELVES: [Shelf, string][] = [['all', 'All papers'], ['want', 'Reading list'], ['reading', 'Reading'], ['read', 'Read'], ['annotated', 'Annotated']];
const SORTS: [Sort, string][] = [['topic', 'By topic'], ['new', 'Newest'], ['old', 'Oldest'], ['title', 'Title'], ['recent', 'Recently read']];
const haystack = new Map(papers.map((p) => [p.id, searchText(p)]));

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

export default function Papers() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { states, counts } = usePaperShelves();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const topic = params.get('topic') ?? '';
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
    return rows;
  }, [query, topic, shelf, sort, states, counts]);

  const reading = useMemo(
    () => [...states.values()].filter((s) => s.status === 'reading').sort((a, b) => (b.lastReadAt ?? '').localeCompare(a.lastReadAt ?? '')).slice(0, 3),
    [states],
  );
  const shelfCount = (s: Shelf) => s === 'all' ? papers.length : s === 'annotated' ? counts.size : [...states.values()].filter((x) => x.status === s).length;

  return (
    <div className="grove-enter" style={{ ...wrap, maxWidth: 1240, paddingTop: 'clamp(22px, 4vw, 40px)' }}>
      <ScreenHead
        eyebrow="Papers"
        title="Systems papers"
        sub={`${papers.length} papers from the interview library's paper critiques, from GFS and Dynamo to vLLM and Mooncake. Read them here with your highlights and notes beside the text.`}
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
          <option value="">All topics ({papers.length})</option>
          {topics.map((t) => <option key={t.id} value={t.id}>{t.label} ({t.count})</option>)}
        </select>
        <select aria-label="Sort" value={sort} onChange={(e) => set('sort', e.target.value, 'topic')} style={{ ...fieldStyle, width: 'auto', maxWidth: '100%', minWidth: 0, padding: '9px 12px', fontSize: 14 }}>
          {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
      </div>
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
        <div style={{ flex: 1, minWidth: 0, cursor: 'pointer' }} onClick={onToggle}>
          <div style={{ fontFamily: 'var(--read)', fontSize: 16, lineHeight: 1.3, color: 'var(--ink)' }}>{p.title}</div>
          <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {citeLine(p)}{showTopic ? ` · ${topicLabel(p.topicId)}` : ''}
          </div>
        </div>
        <div className="grove-browse-meta" style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 'none' }}>
          {notes > 0 && <span title={`${notes} highlights`} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: 'var(--ink-3)' }}><I.highlight size={14} />{notes}</span>}
          {!p.pdfSource && <span title="No open PDF found; you can open your own copy" style={{ fontSize: 11, color: 'var(--ink-3)', fontFamily: 'var(--mono)' }}>NO PDF</span>}
          <select
            aria-label={`Status of ${p.short}`} value={status ?? ''}
            onChange={(e) => setStatus(p.id, (e.target.value || null) as PaperStatus | null)}
            style={{ ...fieldStyle, width: 'auto', padding: '5px 8px', fontSize: 12.5, background: status ? 'var(--surface-2)' : 'transparent' }}
          >
            <option value="">Not saved</option>
            {(Object.keys(STATUS_LABEL) as PaperStatus[]).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
          <button onClick={onRead} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 9, border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 13, fontWeight: 600 }}>
            <I.book size={14} /> {status === 'reading' ? 'Continue' : 'Read'}
          </button>
        </div>
      </div>
      {open && (
        <div style={{ padding: '2px 16px 14px 47px', fontSize: 13.5, lineHeight: 1.55, color: 'var(--ink-2)' }}>
          {p.abstract ? <p style={{ margin: '0 0 10px', maxWidth: 820 }}>{p.abstract}</p> : <p style={{ margin: '0 0 10px', color: 'var(--ink-3)' }}>No abstract on file.</p>}
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
            {p.critique && <a href={p.critique} target="_blank" rel="noreferrer" style={{ color: 'var(--accent)', fontWeight: 600 }}>Critique in the interview library ↗</a>}
            {p.landing && <a href={p.landing} target="_blank" rel="noreferrer" style={{ color: 'var(--ink-2)' }}>Paper page ↗</a>}
            {p.pdfSource && <a href={p.pdfSource} target="_blank" rel="noreferrer" style={{ color: 'var(--ink-2)' }}>Original PDF ↗</a>}
            {p.citations != null && <span style={{ color: 'var(--ink-3)' }}>{p.citations.toLocaleString()} citations</span>}
            {state?.minutes ? <span style={{ color: 'var(--ink-3)' }}>{Math.round(state.minutes)} min read so far</span> : null}
          </div>
        </div>
      )}
    </div>
  );
}
