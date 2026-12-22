/**
 * Look up a word or term: what this paper's guide says, how other papers' guides define it, then each dictionary
 * the reader has turned on (WordNet, Wiktionary editions, Wikipedias) in their order, each loading on its own.
 * A popover on wide screens, a bottom sheet on phones.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { I } from './icons';
import { Skeleton } from './ui';
import { DictionaryPicker } from './DictionaryPicker';
import { WordTranslation } from './Translate';
import { paperById } from '../lib/papers/catalog';
import { loadReaderGuide } from '../lib/papers/guide';
import { dictSource, useDicts, type DictSource } from '../lib/dictionaries';
import { loadMyGlossary } from '../lib/my-glossary';
import { findInGlossary, lookupIn, termKey, type GlossaryTerm, type SourceResult } from '../lib/lookup';

/** `lang`: the reading language (an ISO code such as "fr") when the book or paper says; its entries come first. */
export interface LookupRequest { term: string; x: number; y: number; paperId?: string; hint?: string; lang?: string }

export function LookupCard({ req, onClose, onAskAI, subject = 'paper' }: { req: LookupRequest; onClose: () => void; onAskAI?: (question: string) => void; subject?: 'paper' | 'article' }) {
  const term = req.term.replace(/\s+/g, ' ').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '').slice(0, 80);
  const [own, setOwn] = useState<string | null | undefined>(req.paperId ? undefined : null);
  const [others, setOthers] = useState<GlossaryTerm[] | undefined>(undefined);
  // The Glossary page holds only terms of papers the reader added: link to it when this one is there.
  const [inMine, setInMine] = useState(false);
  const dicts = useDicts();
  // Each source's answer for this term: a result, or 'error' when the source could not be reached.
  const [found, setFound] = useState<{ term: string; by: Record<string, SourceResult | 'error'> }>({ term, by: {} });
  const results = found.term === term ? found.by : {};
  const [picking, setPicking] = useState(false);
  const sections = useRef(new Map<string, HTMLElement>());
  // The jump row scrolls sideways when the names do not fit; its end then fades so the cut reads as more to see.
  const rowRef = useRef<HTMLElement>(null);
  const [rowOverflows, setRowOverflows] = useState(false);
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
    findInGlossary(term).then((r) => {
      if (!live) return;
      setOthers(r);
      const keys = new Set(r.map((t) => t.key));
      loadMyGlossary().then((g) => { if (live) setInMine(g.terms.some((t) => keys.has(t.key))); }).catch(() => undefined);
    });
    return () => { live = false; };
  }, [term, req.paperId]);

  // Every turned-on source at once, each filling its own section; sources already answered (kept in memory by
  // lib/lookup) come straight back, so turning one on only fetches that one.
  const dictKey = dicts.join(',');
  useEffect(() => {
    let live = true;
    const put = (id: string, r: SourceResult | 'error') => {
      if (live) setFound((f) => ({ term, by: { ...(f.term === term ? f.by : {}), [id]: r } }));
    };
    for (const id of dictKey.split(',').filter(Boolean)) {
      const src = dictSource(id);
      if (src) lookupIn(src, term, { hint: req.hint, lang: req.lang }).then((r) => put(id, r), () => put(id, 'error'));
    }
    return () => { live = false; };
  }, [term, req.hint, req.lang, dictKey]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  useLayoutEffect(() => {
    const el = rowRef.current;
    if (!el) return;
    const check = () => setRowOverflows(el.scrollWidth > el.clientWidth + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [dictKey]);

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
        <div style={{ position: 'sticky', top: phone ? -6 : -12, background: 'var(--surface)', padding: '4px 0 6px', zIndex: 1, userSelect: 'none', WebkitUserSelect: 'none' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <I.search size={15} style={{ color: 'var(--ink-3)', flex: 'none' }} />
            <div style={{ fontFamily: 'var(--read)', fontSize: 20, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{term}</div>
            <button aria-label="Close" onClick={onClose} style={{ width: 40, height: 40, borderRadius: 9, border: 'none', background: 'transparent', color: 'var(--ink-2)', display: 'grid', placeItems: 'center', flex: 'none', marginRight: -8 }}><I.close size={16} /></button>
          </div>
          {/* The sources in use: jump to one, or open the list to turn sources on and off. */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <nav ref={rowRef} aria-label="Dictionaries" style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 0, overflowX: 'auto', whiteSpace: 'nowrap', scrollbarWidth: 'none', ...(rowOverflows ? { maskImage: 'linear-gradient(to right, #000 calc(100% - 28px), transparent)', WebkitMaskImage: 'linear-gradient(to right, #000 calc(100% - 28px), transparent)' } : {}) }}>
              {dicts.map((id) => (
                <button key={id} onClick={() => sections.current.get(id)?.scrollIntoView({ block: 'start', behavior: 'smooth' })} style={jump}>{shortLabel(id)}</button>
              ))}
            </nav>
            <button aria-expanded={picking} onClick={() => setPicking((v) => !v)} style={{ ...jump, color: 'var(--accent)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              Sources <I.chevronDown size={12} style={{ transform: picking ? 'rotate(180deg)' : 'none' }} />
            </button>
          </div>
        </div>

        {picking && (
          <Section title="Dictionaries">
            <DictionaryPicker variant="card" />
            <Link to="/settings" onClick={onClose} style={{ ...link, color: 'var(--ink-2)', fontWeight: 500 }}>Change the order in Settings ›</Link>
          </Section>
        )}

        <WordTranslation term={term} lang={req.lang} />

        {own && <Section title="In this paper"><p style={body}>{own}</p></Section>}

        {uses.length > 0 && (
          <Section title={req.paperId ? 'In other papers' : 'In the papers'}>
            {uses.map((u, i) => {
              const p = paperById(u.id);
              return (
                <div key={i} style={{ marginBottom: 8 }}>
                  <p style={body}>{u.meaning}</p>
                  {p && <Link to={`/paper/${u.id}`} onClick={onClose} style={link}>{p.short} ({u.term}) ↗</Link>}
                </div>
              );
            })}
            {inMine && <Link to={`/glossary?q=${encodeURIComponent(term)}`} onClick={onClose} style={{ ...link, color: 'var(--ink-2)', fontWeight: 500 }}>See it in your glossary ›</Link>}
          </Section>
        )}

        {dicts.map((id) => {
          const src = dictSource(id);
          if (!src) return null;
          return <SourceSection key={id} src={src} result={results[id]} term={term} sectionRef={(el) => { if (el) sections.current.set(id, el); else sections.current.delete(id); }} />;
        })}
        {dicts.length === 0 && !picking && <p style={{ ...muted, padding: '10px 0 4px', borderTop: '1px solid var(--line)' }}>No dictionaries are turned on. Choose some under Sources.</p>}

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

function Section({ title, children, aside, sectionRef }: { title: string; children?: ReactNode; aside?: string; sectionRef?: (el: HTMLElement | null) => void }) {
  return (
    <section ref={sectionRef} style={{ borderTop: '1px solid var(--line)', padding: aside ? '8px 0' : '10px 0 4px', scrollMarginTop: 70 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: aside ? 0 : 6 }}>
        <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)', flex: 1, minWidth: 0 }}>{title}</div>
        {aside && <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>{aside}</span>}
      </div>
      {children}
    </section>
  );
}

/** The jump row's name for a source: "WordNet", "Wiktionary", "French Wikipedia". */
function shortLabel(id: string) {
  const s = dictSource(id);
  if (!s) return id;
  if (s.kind === 'wordnet') return 'WordNet';
  return s.lang === 'en' ? (s.kind === 'wiktionary' ? 'Wiktionary' : 'Wikipedia') : s.label;
}

/** One dictionary's answer: placeholder lines while it loads, a single quiet line when it has nothing. */
function SourceSection({ src, result, term, sectionRef }: { src: DictSource; result: SourceResult | 'error' | undefined; term: string; sectionRef: (el: HTMLElement | null) => void }) {
  if (result === undefined) return <Section title={src.label} sectionRef={sectionRef}><Lines /></Section>;
  if (result === 'error') return <Section title={src.label} aside="Could not load" sectionRef={sectionRef} />;

  if (result.kind === 'wordnet') {
    const dict = result.data;
    if (!dict.found) return <Section title={src.label} aside={`Not found${term.includes(' ') ? ' as a phrase' : ''}`} sectionRef={sectionRef} />;
    return (
      <Section title={src.label} sectionRef={sectionRef}>
        {dict.groups!.slice(0, 3).map((g, gi) => (
          <div key={gi} style={{ marginBottom: 8 }}>
            <div style={posLine}>{g.pos}{g.ipa ? ` · /${g.ipa}/` : ''}</div>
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
        <div style={credit}>Open English WordNet (CC BY 4.0)</div>
      </Section>
    );
  }

  if (result.kind === 'wiktionary') {
    const e = result.data;
    if (!e.found) return <Section title={src.label} aside="Not found" sectionRef={sectionRef} />;
    return (
      <Section title={src.label} sectionRef={sectionRef}>
        {e.blocks.slice(0, 4).map((b, bi) => (
          <div key={bi} style={{ marginBottom: 8 }}>
            <div style={posLine}>{[b.lang, src.lang === 'en' ? b.pos.toLowerCase() : b.pos, b.word].filter(Boolean).join(' · ')}</div>
            <ol style={{ margin: 0, paddingLeft: 18 }}>
              {b.senses.slice(0, 3).map((s, si) => (
                <li key={si} style={{ ...body, marginBottom: 4 }}>
                  {s.def}{s.ex && <span style={{ color: 'var(--ink-3)' }}>: “{s.ex}”</span>}
                </li>
              ))}
            </ol>
          </div>
        ))}
        <a href={e.url} target="_blank" rel="noreferrer" style={link}>Read on Wiktionary ↗</a>
      </Section>
    );
  }

  const wiki = result.data;
  if (!wiki) return <Section title={src.label} aside="No article found" sectionRef={sectionRef} />;
  return (
    <Section title={src.label} sectionRef={sectionRef}>
      <div style={{ display: 'flex', gap: 10 }}>
        {wiki.thumb && <img src={wiki.thumb} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, flex: 'none' }} />}
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 2 }}>{wiki.title}</div>
          <p style={{ ...body, display: '-webkit-box', WebkitLineClamp: 5, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{wiki.extract}</p>
          <a href={wiki.url} target="_blank" rel="noreferrer" style={link}>Read on Wikipedia ↗</a>
        </div>
      </div>
    </Section>
  );
}

const body: CSSProperties = { fontSize: 13.5, lineHeight: 1.5, color: 'var(--ink)', margin: 0 };
const muted: CSSProperties = { fontSize: 13, color: 'var(--ink-3)', margin: 0 };
const credit: CSSProperties = { fontSize: 11, color: 'var(--ink-3)', marginTop: 2 };
const posLine: CSSProperties = { fontSize: 12, color: 'var(--ink-3)', fontStyle: 'italic', marginBottom: 2 };
const jump: CSSProperties = { border: 'none', background: 'transparent', padding: '4px 0', fontSize: 12, color: 'var(--ink-2)', fontWeight: 500, flex: 'none', touchAction: 'manipulation' };
const link: CSSProperties = { display: 'inline-block', padding: '4px 0', fontSize: 12.5, color: 'var(--accent)', fontWeight: 600, textDecoration: 'none' };
/** Placeholder lines while a source answers. */
const Lines = () => (
  <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 7, padding: '2px 0 6px' }}>
    {[100, 86, 58].map((w, i) => <Skeleton key={i} h={10} w={`${w}%`} r={5} />)}
  </div>
);
