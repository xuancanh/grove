/**
 * Look up a word or term: what this paper's guide says, how other papers' guides define it, the dictionary and
 * Wikipedia. A popover on wide screens, a bottom sheet on phones.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { I } from './icons';
import { paperById } from '../lib/papers/catalog';
import { loadGuide } from '../lib/papers/guide';
import { define, findInGlossary, termKey, wikipedia, type DictEntry, type GlossaryTerm, type WikiSummary } from '../lib/lookup';

export interface LookupRequest { term: string; x: number; y: number; paperId?: string; hint?: string }

export function LookupCard({ req, onClose, onAskAI }: { req: LookupRequest; onClose: () => void; onAskAI?: (question: string) => void }) {
  const term = req.term.replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').slice(0, 80);
  const [own, setOwn] = useState<string | null | undefined>(req.paperId ? undefined : null);
  const [others, setOthers] = useState<GlossaryTerm[] | undefined>(undefined);
  const [dict, setDict] = useState<DictEntry | undefined>(undefined);
  const [wiki, setWiki] = useState<WikiSummary | null | undefined>(undefined);
  const phone = typeof window !== 'undefined' && window.innerWidth < 640;

  useEffect(() => {
    let live = true;
    const key = termKey(term);
    if (req.paperId) {
      loadGuide(req.paperId).then((g) => {
        if (!live) return;
        const hit = g?.terms.find((t) => termKey(t.term) === key || termKey(t.term).replace(/s$/, '') === key.replace(/s$/, ''));
        setOwn(hit?.meaning ?? null);
      });
    }
    findInGlossary(term).then((r) => live && setOthers(r));
    define(term).then((r) => live && setDict(r));
    wikipedia(term, req.hint).then((r) => live && setWiki(r));
    return () => { live = false; };
  }, [term, req.paperId, req.hint]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  const uses = (others ?? []).flatMap((t) => t.uses.map((u) => ({ ...u, term: t.term }))).filter((u) => u.id !== req.paperId).slice(0, 4);
  const box: CSSProperties = phone
    ? { position: 'fixed', left: 0, right: 0, bottom: 0, maxHeight: '72vh', borderRadius: '16px 16px 0 0' }
    : { position: 'fixed', left: Math.max(8, Math.min(req.x - 200, window.innerWidth - 418)), top: Math.max(8, Math.min(req.y + 8, window.innerHeight - 480)), width: 410, maxHeight: 470, borderRadius: 14 };

  return (
    <>
      {phone && <div onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.25)', zIndex: 79 }} />}
      <div data-popover role="dialog" aria-label={`Look up ${term}`} className="grove-scroll"
        style={{ ...box, zIndex: 80, overflowY: 'auto', background: 'var(--surface)', border: '1px solid var(--line-2)', boxShadow: '0 18px 44px -16px rgba(0,0,0,0.45)', padding: '12px 16px 16px', animation: 'groveScaleIn .15s both' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, position: 'sticky', top: -12, background: 'var(--surface)', padding: '4px 0 8px', zIndex: 1 }}>
          <I.search size={15} style={{ color: 'var(--ink-3)' }} />
          <div style={{ fontFamily: 'var(--read)', fontSize: 20, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{term}</div>
          <button aria-label="Close" onClick={onClose} style={{ width: 30, height: 30, border: 'none', background: 'transparent', color: 'var(--ink-2)', display: 'grid', placeItems: 'center' }}><I.close size={15} /></button>
        </div>

        {own && <Section title="In this paper"><p style={body}>{own}</p></Section>}

        {uses.length > 0 && (
          <Section title={req.paperId ? 'In other papers' : 'In the papers'}>
            {uses.map((u, i) => {
              const p = paperById(u.id);
              return (
                <div key={i} style={{ marginBottom: 8 }}>
                  <p style={body}>{u.meaning}</p>
                  {p && <Link to={`/paper/${u.id}`} onClick={onClose} style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>{p.short} ({u.term}) ↗</Link>}
                </div>
              );
            })}
            <Link to={`/glossary?q=${encodeURIComponent(term)}`} onClick={onClose} style={{ fontSize: 12, color: 'var(--ink-3)' }}>All terms in the glossary</Link>
          </Section>
        )}

        <Section title="Dictionary">
          {dict === undefined && <p style={muted}>Looking it up…</p>}
          {dict && !dict.found && <p style={muted}>Not in the dictionary{term.includes(' ') ? ' as a phrase' : ''}.</p>}
          {dict?.found && dict.groups!.slice(0, 3).map((g, gi) => (
            <div key={gi} style={{ marginBottom: 8 }}>
              <div style={{ fontSize: 12, color: 'var(--ink-3)', fontStyle: 'italic', marginBottom: 2 }}>{g.pos}{g.ipa ? ` · /${g.ipa}/` : ''}</div>
              <ol style={{ margin: 0, paddingLeft: 18 }}>
                {g.senses.slice(0, 3).map((s, si) => (
                  <li key={si} style={{ ...body, marginBottom: 4 }}>
                    {s.def}{s.ex[0] && <span style={{ color: 'var(--ink-3)' }}>: “{s.ex[0]}”</span>}
                    {s.syn.length > 0 && <div style={{ fontSize: 12, color: 'var(--ink-3)' }}>Also: {s.syn.slice(0, 4).join(', ')}</div>}
                  </li>
                ))}
              </ol>
            </div>
          ))}
          {dict?.found && <div style={credit}>Open English WordNet (CC BY 4.0)</div>}
        </Section>

        <Section title="Wikipedia">
          {wiki === undefined && <p style={muted}>Searching…</p>}
          {wiki === null && <p style={muted}>No article found.</p>}
          {wiki && (
            <div style={{ display: 'flex', gap: 10 }}>
              {wiki.thumb && <img src={wiki.thumb} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, flex: 'none' }} />}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 2 }}>{wiki.title}</div>
                <p style={{ ...body, display: '-webkit-box', WebkitLineClamp: 5, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{wiki.extract}</p>
                <a href={wiki.url} target="_blank" rel="noreferrer" style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 600 }}>Read on Wikipedia ↗</a>
              </div>
            </div>
          )}
        </Section>

        {onAskAI && (
          <button onClick={() => { onAskAI(`What does "${term}" mean in this paper? Explain it in plain words, how the paper uses it, and cite the pages where it matters.`); onClose(); }}
            style={{ marginTop: 6, display: 'inline-flex', alignItems: 'center', gap: 6, padding: '8px 12px', borderRadius: 9, border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 13, fontWeight: 600 }}>
            <I.ask size={14} /> Explain it in this paper with AI
          </button>
        )}
      </div>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={{ borderTop: '1px solid var(--line)', padding: '10px 0 4px' }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)', marginBottom: 6 }}>{title}</div>
      {children}
    </section>
  );
}

const body: CSSProperties = { fontSize: 13.5, lineHeight: 1.5, color: 'var(--ink)', margin: 0 };
const muted: CSSProperties = { fontSize: 13, color: 'var(--ink-3)', margin: 0 };
const credit: CSSProperties = { fontSize: 11, color: 'var(--ink-3)', marginTop: 2 };
