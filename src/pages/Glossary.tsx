/**
 * Glossary: every key term the reading guides define, with each paper's meaning side by side, plus a dictionary
 * lookup for any word (Open English WordNet on Grove's server) and Wikipedia.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { I } from '../components/icons';
import { ScreenHead, card, chip, fieldStyle, wrap } from '../components/ui';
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
  useEffect(() => { loadGlossary().then(setAll); }, []);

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

  return (
    <div className="grove-enter" style={{ ...wrap, maxWidth: 1000, paddingTop: 'clamp(22px, 4vw, 40px)' }}>
      <ScreenHead eyebrow="Glossary" title="Terms, explained"
        sub={`${all ? all.length.toLocaleString() : '…'} terms defined by the reading guides, each with what it means in the papers that use it. Look up any other word in the dictionary.`} />

      <form onSubmit={(e) => { e.preventDefault(); if (query.trim()) setLookup({ term: query, x: window.innerWidth / 2, y: 160, hint: 'computing' }); }}
        style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        <div style={{ position: 'relative', flex: '1 1 300px', maxWidth: 520 }}>
          <I.search size={16} style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)', color: 'var(--ink-3)' }} />
          <input aria-label="Search terms" value={query} placeholder="Search a term, e.g. linearizability, epoch, quorum…"
            onChange={(e) => { setQuery(e.target.value); setLetter(''); const next = new URLSearchParams(params); if (e.target.value) next.set('q', e.target.value); else next.delete('q'); setParams(next, { replace: true }); }}
            style={{ ...fieldStyle, padding: '9px 12px 9px 36px', fontSize: 14 }} />
        </div>
        <button type="submit" disabled={!query.trim()} style={{ ...chip(false), padding: '8px 14px', opacity: query.trim() ? 1 : 0.5 }}>Dictionary and Wikipedia</button>
      </form>
      {!query && (
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginBottom: 16 }}>
          <button style={{ ...chip(!letter), padding: '5px 10px', fontSize: 12.5 }} onClick={() => setLetter('')}>Most used</button>
          {LETTERS.map((l) => <button key={l} style={{ ...chip(letter === l), padding: '5px 9px', fontSize: 12.5, minWidth: 30 }} onClick={() => setLetter(l)}>{l}</button>)}
        </div>
      )}

      <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
        {!all && <div style={{ padding: 30, textAlign: 'center', color: 'var(--ink-3)' }}>Loading…</div>}
        {all && shown.length === 0 && (
          <div style={{ padding: 30, textAlign: 'center', color: 'var(--ink-2)', fontSize: 14 }}>
            No guide defines that. <button style={{ border: 'none', background: 'none', color: 'var(--accent)', fontWeight: 600, cursor: 'pointer', fontSize: 14 }}
              onClick={() => setLookup({ term: query, x: window.innerWidth / 2, y: 160, hint: 'computing' })}>Look it up in the dictionary</button>
          </div>
        )}
        {shown.map((t, i) => (
          <div key={t.key} style={{ padding: '12px 16px', borderTop: i ? '1px solid var(--line)' : 'none' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 6 }}>
              <span style={{ fontFamily: 'var(--read)', fontSize: 18 }}>{t.term}</span>
              <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>{t.uses.length} {t.uses.length === 1 ? 'paper' : 'papers'}</span>
              <button onClick={(e) => setLookup({ term: t.term, x: e.clientX, y: e.clientY, hint: 'computing' })}
                style={{ marginLeft: 'auto', border: 'none', background: 'none', color: 'var(--accent)', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <I.search size={13} />Dictionary
              </button>
            </div>
            {t.uses.slice(0, 4).map((u, j) => {
              const p = paperById(u.id);
              return (
                <div key={j} style={{ fontSize: 13.5, lineHeight: 1.5, color: 'var(--ink-2)', marginBottom: 4 }}>
                  {p && <Link to={`/paper/${u.id}`} style={{ color: 'var(--ink)', fontWeight: 600 }}>{p.short}</Link>}{p ? ': ' : ''}{u.meaning}
                </div>
              );
            })}
            {t.uses.length > 4 && <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>and {t.uses.length - 4} more</div>}
          </div>
        ))}
      </div>
      {lookup && <LookupCard req={lookup} onClose={() => setLookup(null)} />}
    </div>
  );
}
