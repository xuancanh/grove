/**
 * The reading guide in the side panel: what the paper is about, a section-by-section walk with notes pinned to
 * passages (click one to jump to it), key terms, questions to check yourself, and the paper's links to the rest
 * of the catalog.
 */
import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { I } from '../icons';
import { linkBtn } from '../ui';
import { citedByOf, paperById, type Paper } from '../../lib/papers/catalog';
import { GUIDE_KINDS, type Guide, type GuideMark } from '../../lib/papers/guide';

export function GuidePanel({ paper, guide, marks, anchored, onJump, onAsk, onLookup }: {
  paper: Paper;
  guide: Guide | null | undefined;
  marks: GuideMark[];
  anchored: Set<string>;
  onJump: (m: GuideMark) => void;
  onAsk: (question: string) => void;
  onLookup?: (term: string, x: number, y: number) => void;
}) {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <div style={{ padding: '12px 14px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {guide === undefined && (
        <div aria-busy="true" aria-label="Loading the reading guide" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div className="grove-skel" style={{ height: 9, width: 70 }} />
          {[100, 100, 92, 60].map((w, i) => <div key={i} className="grove-skel" style={{ height: 13, width: `${w}%` }} />)}
          <div className="grove-skel" style={{ height: 9, width: 90, marginTop: 10 }} />
          {[100, 96, 100, 74].map((w, i) => <div key={i} className="grove-skel" style={{ height: 11, width: `${w}%` }} />)}
        </div>
      )}
      {guide === null && <p style={muted}>There is no reading guide for this paper yet. Its links to other papers are below.</p>}
      {guide && (
        <>
          <section>
            <div style={label}>In short</div>
            <p style={{ ...body, fontFamily: 'var(--read)', fontSize: 15.5, color: 'var(--ink)' }}>{guide.tldr}</p>
            <div style={{ ...label, marginTop: 12 }}>Why it matters</div>
            <p style={body}>{guide.why}</p>
            <div style={{ ...label, marginTop: 12 }}>Contributions</div>
            <ul style={{ ...body, paddingLeft: 18, margin: 0 }}>{guide.contributions.map((c, i) => <li key={i} style={{ marginBottom: 4 }}>{c}</li>)}</ul>
          </section>

          <section>
            <div style={label}>Section by section</div>
            <div className="grove-chrome" style={{ display: 'flex', gap: '4px 12px', flexWrap: 'wrap', fontSize: 11.5, color: 'var(--ink-3)', margin: '0 0 8px' }}>
              {Object.entries(GUIDE_KINDS).map(([k, v]) => (
                <span key={k} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Dot color={v.color} />{v.label}</span>
              ))}
            </div>
            {guide.sections.map((s, si) => {
              const notes = marks.filter((m) => m.key.startsWith(`${si}.`));
              const isOpen = open === si;
              return (
                <div key={si} style={{ borderTop: '1px solid var(--line)' }}>
                  <button onClick={() => setOpen(isOpen ? null : si)} aria-expanded={isOpen} className="pr-row"
                    style={{ ...rowBtn, padding: '10px 4px', minHeight: 42, borderRadius: 6, fontWeight: 600, fontSize: 13.5 }}>
                    <span style={{ transform: isOpen ? 'rotate(90deg)' : 'none', transition: 'transform .15s', display: 'inline-flex', color: 'var(--ink-3)' }}><I.chevron size={13} /></span>
                    <span style={{ flex: 1, textAlign: 'left' }}>{s.title}</span>
                    <span style={{ fontSize: 11.5, color: 'var(--ink-3)', fontWeight: 500, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>p. {s.page}{notes.length ? ` · ${notes.length} ${notes.length === 1 ? 'note' : 'notes'}` : ''}</span>
                  </button>
                  {isOpen && (
                    <div style={{ padding: '0 2px 10px' }}>
                      <p style={{ ...body, marginTop: 0 }}>{s.summary}</p>
                      {notes.map((m) => (
                        <div key={m.key} className="pr-row" role="button" tabIndex={0} onClick={() => onJump(m)} onKeyDown={(e) => { if (e.key === 'Enter') onJump(m); }}
                          title="Show this passage" style={{ padding: '9px 10px', borderRadius: 9, cursor: 'pointer', marginBottom: 2 }}>
                          <div className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--ink-3)', marginBottom: 3 }}>
                            <Dot color={GUIDE_KINDS[m.kind].color} />{GUIDE_KINDS[m.kind].label} · p. {m.page}
                            <span aria-hidden title={anchored.has(m.key) ? undefined : 'The passage is found when its page has been shown'} style={{ marginLeft: 'auto', display: 'inline-flex', color: 'var(--ink-3)' }}><I.arrowRight size={13} /></span>
                          </div>
                          <div style={{ fontFamily: 'var(--read)', fontSize: 13.5, fontStyle: 'italic', color: 'var(--ink-2)', marginBottom: 3 }}>“{m.quote}”</div>
                          <div style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--ink)' }}>{m.note}</div>
                          {m.refs?.length ? <Refs ids={m.refs} /> : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </section>

          {guide.terms.length > 0 && (
            <section>
              <div style={label}>Key terms</div>
              <dl style={{ margin: 0 }}>
                {guide.terms.map((t, i) => (
                  <div key={i} style={{ marginBottom: 8 }}>
                    <dt style={{ fontSize: 13, fontWeight: 600 }}>
                      {onLookup ? (
                        <button onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onLookup(t.term, r.left + r.width / 2, r.bottom); }} title="Look it up: other papers, dictionary, Wikipedia"
                          style={{ border: 'none', background: 'none', padding: '2px 0', font: 'inherit', color: 'inherit', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          {t.term}<I.search size={12} style={{ color: 'var(--ink-3)' }} />
                        </button>
                      ) : t.term}
                    </dt>
                    <dd style={{ ...body, margin: '2px 0 0' }}>{t.meaning}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          <section>
            <div style={label}>Check yourself</div>
            {guide.questions.map((q, i) => (
              <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 8 }}>
                <span style={{ fontSize: 12, color: 'var(--ink-3)', fontFamily: 'var(--mono)', paddingTop: 2 }}>{i + 1}</span>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13.5, lineHeight: 1.45 }}>{q}</div>
                  <button style={{ ...linkBtn, fontSize: 12, padding: '4px 0', marginTop: 0 }}
                    onClick={() => onAsk(`Quiz me on this question from the reading guide. Ask for my answer first, then tell me what I got right and what I missed, citing pages.\n\nQuestion: ${q}`)}>
                    <I.ask size={13} />Practise with AI
                  </button>
                </div>
              </div>
            ))}
          </section>
        </>
      )}

      <Connections paper={paper} guide={guide ?? null} />
    </div>
  );
}

function Connections({ paper, guide }: { paper: Paper; guide: Guide | null }) {
  const related = guide?.related.filter((r) => paperById(r.id)) ?? (paper.related ?? []).map((id) => ({ id, why: '' }));
  const cites = (paper.cites ?? []).filter((id) => paperById(id));
  const citedBy = citedByOf(paper.id);
  if (!related.length && !cites.length && !citedBy.length) return null;
  return (
    <section>
      <div style={{ ...label, display: 'flex', alignItems: 'center' }}>
        Connected papers
        <Link to={`/papers/graph?focus=${paper.id}`} className="pr-btn" style={{ marginLeft: 'auto', textTransform: 'none', letterSpacing: 0, fontWeight: 600, color: 'var(--accent)', fontSize: 12, textDecoration: 'none' }}>Open in graph</Link>
      </div>
      {related.length > 0 && <Group title="Related">{related.map((r) => <PaperLink key={r.id} id={r.id} why={r.why} />)}</Group>}
      {cites.length > 0 && <Group title={`Cites ${cites.length} in the catalog`}>{cites.map((id) => <PaperLink key={id} id={id} />)}</Group>}
      {citedBy.length > 0 && <Group title={`Cited by ${citedBy.length} in the catalog`}>{citedBy.map((id) => <PaperLink key={id} id={id} />)}</Group>}
    </section>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: 12, color: 'var(--ink-3)', margin: '4px 0' }}>{title}</div>
      {children}
    </div>
  );
}

function PaperLink({ id, why }: { id: string; why?: string }) {
  const p = paperById(id);
  if (!p) return null;
  return (
    <Link to={`/paper/${id}`} className="pr-row pr-btn" style={{ display: 'block', padding: '8px 8px', borderRadius: 8, textDecoration: 'none', color: 'var(--ink)' }}>
      <div style={{ fontSize: 13, fontWeight: 600 }}>{p.short} <span style={{ fontWeight: 400, color: 'var(--ink-3)', fontSize: 12 }}>{p.year}</span></div>
      {why && <div style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.45, marginTop: 1 }}>{why}</div>}
    </Link>
  );
}

export function Refs({ ids }: { ids: string[] }) {
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 5 }}>
      {ids.map((id) => {
        const p = paperById(id);
        return p ? (
          <Link key={id} to={`/paper/${id}`} onClick={(e) => e.stopPropagation()} className="pr-btn"
            style={{ fontSize: 11.5, padding: '3px 8px', borderRadius: 6, background: 'var(--surface-2)', color: 'var(--ink-2)', textDecoration: 'none' }}>
            {p.short} ↗
          </Link>
        ) : null;
      })}
    </div>
  );
}

export const Dot = ({ color }: { color: string }) => <span style={{ width: 8, height: 8, borderRadius: 4, background: color, flex: 'none', display: 'inline-block' }} />;

const label: CSSProperties = { fontSize: 10.5, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)', marginBottom: 6 };
const body: CSSProperties = { fontSize: 13.5, lineHeight: 1.55, color: 'var(--ink-2)', margin: '0 0 4px' };
const muted: CSSProperties = { fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.55, margin: 0 };
const rowBtn: CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, width: '100%', border: 'none', background: 'transparent', color: 'var(--ink)', cursor: 'pointer' };
