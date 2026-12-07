/**
 * Look up a word or term: what this paper's guide says, how other papers' guides define it, the dictionary and
 * Wikipedia. A popover on wide screens, a bottom sheet on phones.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { ExternalMark, I } from './icons';
import { Skeleton } from './ui';
import { paperById } from '../lib/papers/catalog';
import { loadReaderGuide } from '../lib/papers/guide';
import { define, findInGlossary, termKey, wikipedia, type DictEntry, type GlossaryTerm, type WikiSummary } from '../lib/lookup';

export interface LookupRequest { term: string; x: number; y: number; paperId?: string; hint?: string }

export function LookupCard({ req, onClose, onAskAI, subject = 'paper' }: { req: LookupRequest; onClose: () => void; onAskAI?: (question: string) => void; subject?: 'paper' | 'article' }) {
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
      loadReaderGuide(req.paperId).then((g) => {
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
  // Wide screens: a popover under the word, kept on screen (it moves above the word when there is no room below).
  const ref = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (phone || !el) return;
    const place = () => {
      const h = el.offsetHeight, vh = window.innerHeight;
      const below = req.y + 8;
      const t = below + h <= vh - 8 ? below : req.y - 30 - h >= 8 ? req.y - 30 - h : Math.max(8, vh - h - 8);
      setTop((p) => (p === t ? p : t));
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [phone, req.y]);
  const box: CSSProperties = phone
    ? { position: 'fixed', left: 0, right: 0, bottom: 0, maxHeight: '78dvh', borderRadius: '18px 18px 0 0', borderBottom: 'none', padding: '6px 16px calc(16px + env(safe-area-inset-bottom, 0px))', animation: 'groveSheetUp .26s cubic-bezier(.2,.8,.2,1) both' }
    : { position: 'fixed', left: Math.max(8, Math.min(req.x - 205, window.innerWidth - 418)), top: top ?? 0, visibility: top == null ? 'hidden' : 'visible', width: 410, maxHeight: 'min(470px, calc(100dvh - 16px))', borderRadius: 14, padding: '12px 16px 16px', animation: 'groveScaleIn .15s both' };

  return (
    <>
      {phone && <div aria-hidden onClick={onClose} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.28)', zIndex: 79, animation: 'groveFadeIn .2s both' }} />}
      <div ref={ref} data-popover role="dialog" aria-label={`Look up ${term}`} className="grove-scroll"
        style={{ ...box, zIndex: 80, overflowY: 'auto', overscrollBehavior: 'contain', background: 'var(--surface)', border: '1px solid var(--line-2)', boxShadow: '0 18px 44px -16px rgba(0,0,0,0.45)' }}>
        {phone && <div aria-hidden style={{ width: 36, height: 5, borderRadius: 3, background: 'var(--line-2)', margin: '2px auto 6px' }} />}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, position: 'sticky', top: phone ? -6 : -12, background: 'var(--surface)', padding: '4px 0 8px', zIndex: 1, userSelect: 'none', WebkitUserSelect: 'none' }}>
          <I.search size={15} style={{ color: 'var(--ink-3)', flex: 'none' }} />
          <div style={{ fontFamily: 'var(--read)', fontSize: 20, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{term}</div>
          <button aria-label="Close" onClick={onClose} style={{ width: 40, height: 40, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--ink-2)', display: 'grid', placeItems: 'center', flex: 'none', marginRight: -8 }}><I.close size={16} /></button>
        </div>

        {own && <Section title="In this paper"><p style={body}>{own}</p></Section>}

        {uses.length > 0 && (
          <Section title={req.paperId ? 'In other papers' : 'In the papers'}>
            {uses.map((u, i) => {
              const p = paperById(u.id);
              return (
                <div key={i} style={{ marginBottom: 8 }}>
                  <p style={body}>{u.meaning}</p>
                  {p && <Link to={`/paper/${u.id}`} onClick={onClose} style={link}>{p.short} ({u.term})</Link>}
                </div>
              );
            })}
            <Link to={`/glossary?q=${encodeURIComponent(term)}`} onClick={onClose} style={{ ...link, color: 'var(--ink-2)', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: 2 }}>All terms in the glossary<I.chevron size={13} /></Link>
          </Section>
        )}

        <Section title="Dictionary">
          {dict === undefined && <Lines />}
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
          {wiki === undefined && <Lines />}
          {wiki === null && <p style={muted}>No article found.</p>}
          {wiki && (
            <div style={{ display: 'flex', gap: 10 }}>
              {wiki.thumb && <img src={wiki.thumb} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, flex: 'none' }} />}
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 2 }}>{wiki.title}</div>
                <p style={{ ...body, display: '-webkit-box', WebkitLineClamp: 5, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{wiki.extract}</p>
                <a href={wiki.url} target="_blank" rel="noreferrer" style={link}>Read on Wikipedia<ExternalMark size={12} /></a>
              </div>
            </div>
          )}
        </Section>

        {onAskAI && (
          <button onClick={() => { onAskAI(subject === 'article'
            ? `What does "${term}" mean in this article? Explain it in plain words, how the article uses it, and name the sections where it matters.`
            : `What does "${term}" mean in this paper? Explain it in plain words, how the paper uses it, and cite the pages where it matters.`); onClose(); }}
            style={{ marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 6, minHeight: 40, padding: '0 14px', borderRadius: 10, border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 13, fontWeight: 600, touchAction: 'manipulation' }}>
            <I.ask size={14} /> Explain it in this {subject} with AI
          </button>
        )}
      </div>
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={{ borderTop: '1px solid var(--line)', padding: '10px 0 4px' }}>
      <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-2)', marginBottom: 6 }}>{title}</div>
      {children}
    </section>
  );
}

const body: CSSProperties = { fontSize: 13.5, lineHeight: 1.5, color: 'var(--ink)', margin: 0 };
const muted: CSSProperties = { fontSize: 13, color: 'var(--ink-3)', margin: 0 };
const credit: CSSProperties = { fontSize: 11, color: 'var(--ink-3)', marginTop: 2 };
const link: CSSProperties = { display: 'inline-block', padding: '4px 0', minHeight: 32, fontSize: 12.5, color: 'var(--ink)', fontWeight: 600, textDecoration: 'underline', textDecorationColor: 'var(--line-2)', textUnderlineOffset: 3 };
/** Placeholder lines while a source answers. */
const Lines = () => (
  <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 7, padding: '2px 0 6px' }}>
    {[100, 86, 58].map((w, i) => <Skeleton key={i} h={10} w={`${w}%`} r={5} />)}
  </div>
);
