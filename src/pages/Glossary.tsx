/**
 * Glossary: every key term the reading guides define, with each paper's meaning side by side, plus a dictionary
 * lookup for any word (Open English WordNet on Grove's server) and Wikipedia.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { I } from '../components/icons';
import { Chip, ChipRail, ErrorMessage, ListCount, ListHeader, ListMessage, ListPage, ResultList, SearchBar, SkeletonRows, Toolbar, rowPrimary, rowSecondary } from '../components/CollectionKit';
import { LookupCard, type LookupRequest } from '../components/LookupCard';
import { paperById } from '../lib/papers/catalog';
import { loadGlossary, termKey, type GlossaryTerm } from '../lib/lookup';

const LETTERS = '#ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');

export default function Glossary() {
  const [params, setParams] = useSearchParams();
  const [all, setAll] = useState<GlossaryTerm[] | null>(null);
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [letter, setLetter] = useState('');
  const [lookup, setLookup] = useState<LookupRequest | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    loadGlossary().then((g) => { if (live) setAll(g); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [attempt]);

  const shown = useMemo(() => {
    if (!all) return [];
    const k = termKey(query);
    if (k) {
      const hits = all.filter((t) => t.key.includes(k) || t.uses.some((u) => termKey(u.meaning).includes(k)));
      return hits.sort((a, b) => Number(!a.key.startsWith(k)) - Number(!b.key.startsWith(k)) || b.uses.length - a.uses.length).slice(0, 80);
    }
    const first = (t: GlossaryTerm) => (/^[a-z]/.test(t.key) ? t.key[0].toUpperCase() : '#');
    return letter ? all.filter((t) => first(t) === letter) : [...all].sort((a, b) => b.uses.length - a.uses.length).slice(0, 60);
  }, [all, query, letter]);

  const onSearch = (v: string) => {
    setQuery(v); setLetter('');
    const next = new URLSearchParams(params);
    if (v) next.set('q', v); else next.delete('q');
    setParams(next, { replace: true });
  };
  const lookUp = (term: string, x = window.innerWidth / 2, y = 160) => setLookup({ term, x, y, hint: 'computing' });
  const countLine = !all ? (failed ? '' : 'Loading terms…') : query ? `${shown.length}${shown.length === 80 ? '+' : ''} ${shown.length === 1 ? 'match' : 'matches'}`
    : letter ? `${shown.length} ${shown.length === 1 ? 'term' : 'terms'} under ${letter}` : `The ${shown.length} most used terms`;

  return (
    <ListPage>
      <ListHeader eyebrow="Glossary" title="Terms, explained"
        sub={`${all ? all.length.toLocaleString('en-GB') : 'Every'} terms defined by the reading guides, each with what it means in the papers that use it. Look up any other word in the dictionary.`} />

      <Toolbar>
        <SearchBar label="Search terms" value={query} placeholder="Search a term, e.g. quorum…"
          onChange={onSearch} onSubmit={(v) => { if (v.trim() && shown.length === 0) lookUp(v); }} />
        <button type="button" className="press gk-desk" disabled={!query.trim()} onClick={() => lookUp(query)}
          style={{ ...rowSecondary, height: 40, color: 'var(--ink)', opacity: query.trim() ? 1 : 0.5 }}>
          <I.book size={15} />Dictionary and Wikipedia
        </button>
        <button type="button" className="press gk-phone" disabled={!query.trim()} onClick={() => lookUp(query)} aria-label="Look it up in the dictionary and Wikipedia"
          style={{ ...rowSecondary, height: 44, width: 44, padding: 0, color: 'var(--ink)', opacity: query.trim() ? 1 : 0.5 }}>
          <I.book size={18} />
        </button>
      </Toolbar>
      {!query && (
        <ChipRail label="First letter">
          <Chip on={!letter} onClick={() => setLetter('')}>Most used</Chip>
          {LETTERS.map((l) => <Chip key={l} on={letter === l} onClick={() => setLetter(l)}>{l}</Chip>)}
        </ChipRail>
      )}

      <ListCount>{countLine}</ListCount>
      <ResultList label="Terms">
        {!all && (failed ? <ErrorMessage message="The glossary did not load." onRetry={() => { setFailed(false); setAttempt((a) => a + 1); }} /> : <SkeletonRows count={6} thumb={false} />)}
        {all && shown.length === 0 && (
          <ListMessage title="No reading guide defines that" sub="The dictionary and Wikipedia may still know it."
            action={query.trim() ? <button type="button" className="press" style={{ ...rowPrimary, height: 40, padding: '0 16px' }} onClick={() => lookUp(query)}><I.search size={15} />Look up “{query.trim()}”</button> : undefined} />
        )}
        {shown.map((t) => (
          <div key={t.key} role="listitem" className="gk-item" style={{ padding: '10px 8px 12px 16px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
              <span style={{ fontFamily: 'var(--read)', fontSize: 18, userSelect: 'text' }}>{t.term}</span>
              <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>{t.uses.length} {t.uses.length === 1 ? 'paper' : 'papers'}</span>
              <button type="button" className="press" aria-label={`Look up ${t.term} in the dictionary`}
                onClick={(e) => lookUp(t.term, e.clientX, e.clientY)}
                style={{ marginLeft: 'auto', height: 36, padding: '0 10px', borderRadius: 10, border: 'none', background: 'none', color: 'var(--accent)', fontSize: 12.5, fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <I.search size={13} />Dictionary
              </button>
            </div>
            {t.uses.slice(0, 4).map((u, j) => {
              const p = paperById(u.id);
              return (
                <div key={j} style={{ fontSize: 13.5, lineHeight: 1.5, color: 'var(--ink-2)', marginBottom: 4, maxWidth: 900, userSelect: 'text' }}>
                  {p && <Link to={`/paper/${u.id}`} style={{ color: 'var(--ink)', fontWeight: 600, textDecoration: 'none', borderBottom: '1px solid var(--line-2)' }}>{p.short}</Link>}{p ? ': ' : ''}{u.meaning}
                </div>
              );
            })}
            {t.uses.length > 4 && <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>and {t.uses.length - 4} more</div>}
          </div>
        ))}
      </ResultList>
      {lookup && <LookupCard req={lookup} onClose={() => setLookup(null)} />}
    </ListPage>
  );
}
