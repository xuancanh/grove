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
      {guide === undefined && <p style={muted}>Loading the reading guide…</p>}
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
            <div style={{ ...label, display: 'flex', alignItems: 'center', gap: 8 }}>
              Section by section
              <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap', textTransform: 'none', letterSpacing: 0, fontWeight: 500 }}>
                {Object.entries(GUIDE_KINDS).map(([k, v]) => (
                  <span key={k} title={v.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}><Dot color={v.color} />{v.label.split(' ')[0]}</span>
                ))}
              </span>
            </div>
            {guide.sections.map((s, si) => {
              const notes = marks.filter((m) => m.key.startsWith(`${si}.`));
              const isOpen = open === si;
              return (
                <div key={si} style={{ borderTop: '1px solid var(--line)' }}>
                  <button onClick={() => setOpen(isOpen ? null : si)} aria-expanded={isOpen}
                    style={{ ...rowBtn, padding: '9px 2px', fontWeight: 600, fontSize: 13.5 }}>
                    <span style={{ transform: isOpen ? 'rotate(90deg)' : 'none', transition: 'transform .15s', display: 'inline-flex', color: 'var(--ink-3)' }}><I.chevron size={13} /></span>
                    <span style={{ flex: 1, textAlign: 'left' }}>{s.title}</span>
                    <span style={{ fontSize: 11.5, color: 'var(--ink-3)', fontWeight: 500 }}>p. {s.page} · {notes.length}</span>
                  </button>
                  {isOpen && (
                    <div style={{ padding: '0 2px 10px' }}>
                      <p style={{ ...body, marginTop: 0 }}>{s.summary}</p>
                      {notes.map((m) => (
                        <div key={m.key} className="row-hover" onClick={() => onJump(m)}
                          style={{ padding: '8px 9px', borderRadius: 9, cursor: 'pointer', marginBottom: 2 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: 'var(--ink-3)', marginBottom: 3 }}>
                            <Dot color={GUIDE_KINDS[m.kind].color} />{GUIDE_KINDS[m.kind].label} · p. {m.page}
                            {!anchored.has(m.key) && <span title="The passage is found when its page has been shown">·</span>}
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
                        <button onClick={(e) => onLookup(t.term, e.clientX, e.clientY)} title="Look it up: other papers, dictionary, Wikipedia"
                          style={{ border: 'none', background: 'none', padding: 0, font: 'inherit', color: 'inherit', cursor: 'pointer', textDecoration: 'underline dotted', textUnderlineOffset: 3 }}>{t.term}</button>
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
                  <button style={{ ...linkBtn, fontSize: 12, marginTop: 2 }}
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
        <Link to={`/papers/graph?focus=${paper.id}`} style={{ marginLeft: 'auto', textTransform: 'none', letterSpacing: 0, fontWeight: 600, color: 'var(--accent)', fontSize: 12 }}>Open in graph</Link>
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
    <Link to={`/paper/${id}`} className="row-hover" style={{ display: 'block', padding: '6px 8px', borderRadius: 8, textDecoration: 'none', color: 'var(--ink)' }}>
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
          <Link key={id} to={`/paper/${id}`} onClick={(e) => e.stopPropagation()}
            style={{ fontSize: 11.5, padding: '2px 7px', borderRadius: 6, background: 'var(--surface-2)', color: 'var(--ink-2)', textDecoration: 'none' }}>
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
