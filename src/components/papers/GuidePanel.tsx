/**
 * The reading guide in the side panel: what the paper is about, a section-by-section walk with notes pinned to
 * passages (click one to jump to it), key terms, questions to check yourself, and the paper's links to the rest
 * of the catalog. Version 2 guides add a critical review: the context the paper came from, its evaluation read
 * critically, strengths and weaknesses, hindsight, and what a redesign today would change. Those long parts fold
 * away so the panel stays quick to scan.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { I } from '../icons';
import { linkBtn } from '../ui';
import { citedByOf, paperById, type Paper } from '../../lib/papers/catalog';
import { GUIDE_KINDS, questionAnswer, questionText, type Guide, type GuideMark, type GuidePoint } from '../../lib/papers/guide';
import type { GuideMeta } from '../../lib/papers/store';
import { modelInfo, useGuideRun } from '../../lib/papers/guideGen';
import { Markdown } from './Markdown';

export function GuidePanel({ paper, guide, marks, anchored, onJump, onAsk, onLookup, focus, own, generator, onDeleteOwn }: {
  paper: Paper;
  guide: Guide | null | undefined;
  marks: GuideMark[];
  anchored: Set<string>;
  onJump: (m: GuideMark) => void;
  onAsk: (question: string) => void;
  onLookup?: (term: string, x: number, y: number) => void;
  /** Open this section and scroll to it (a new `at` asks again). */
  focus?: { section: number; at: number } | null;
  /** The guide shown was written for this reader by Claude: how and when. */
  own?: GuideMeta | null;
  /** "Generate a reading guide" (papers that can have one written); given a way to close and a hook for when it starts. */
  generator?: (o: { onClose?: () => void; onStarted: () => void; replacing?: 'own' | 'shipped' }) => ReactNode;
  onDeleteOwn?: () => void;
}) {
  const [open, setOpen] = useState<number | null>(focus?.section ?? 0);
  const run = useGuideRun(paper.id);
  const [rewrite, setRewrite] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // A new focus opens its section (set while rendering, so the section is open when the effect scrolls to it).
  const [seenFocus, setSeenFocus] = useState(focus);
  if (focus !== seenFocus) { setSeenFocus(focus); if (focus) setOpen(focus.section); }
  useEffect(() => {
    if (!focus || !guide) return;
    requestAnimationFrame(() => box.current?.querySelector(`[data-guide-section="${focus.section}"]`)?.scrollIntoView({ block: 'start' }));
  }, [focus, guide]);
  const [parts, setParts] = useState<Record<string, boolean>>({});
  const [answers, setAnswers] = useState<Set<number>>(() => new Set());
  const refs = useRef<Record<string, HTMLElement | null>>({});
  const deep = !!guide && guide.version === 2;
  const toggle = (k: string) => setParts((p) => ({ ...p, [k]: !p[k] }));
  // The parts of a version 2 guide, in reading order; the chips jump to them and open them.
  const nav = !guide || !deep ? [] : [
    { k: 'context', label: 'Context', on: !!guide.context },
    { k: 'sections', label: 'Sections', on: true },
    { k: 'evaluation', label: 'Evaluation', on: !!guide.evaluation },
    { k: 'verdict', label: 'Strengths and weaknesses', on: !!(guide.strengths?.length || guide.weaknesses?.length) },
    { k: 'hindsight', label: 'Hindsight', on: !!guide.hindsight },
    { k: 'future', label: 'Today', on: !!guide.future },
    { k: 'questions', label: 'Questions', on: guide.questions.length > 0 },
  ].filter((n) => n.on);
  const jump = (k: string) => {
    setParts((p) => ({ ...p, [k]: true }));
    requestAnimationFrame(() => refs.current[k]?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };
  const fold = (k: string, title: string, preview: string | undefined, body: ReactNode) => (
    <section ref={(el) => { refs.current[k] = el; }} style={{ scrollMarginTop: 8 }}>
      <button type="button" onClick={() => toggle(k)} aria-expanded={!!parts[k]} className="pr-row"
        style={{ ...rowBtn, alignItems: 'flex-start', padding: '8px 6px', borderRadius: 8, textAlign: 'left' }}>
        <span style={{ transform: parts[k] ? 'rotate(90deg)' : 'none', transition: 'transform .15s', display: 'inline-flex', color: 'var(--ink-3)', paddingTop: 1 }}><I.chevron size={13} /></span>
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ ...label, display: 'block', marginBottom: parts[k] || !preview ? 0 : 3 }}>{title}</span>
          {!parts[k] && preview && <span style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', fontSize: 13, lineHeight: 1.45, color: 'var(--ink-2)', fontWeight: 400 }}>{preview}</span>}
        </span>
      </button>
      {parts[k] && <div style={{ padding: '2px 6px 4px 25px' }}>{body}</div>}
    </section>
  );
  const prose = (text: string) => <div style={{ ...body, userSelect: 'text' }}><Markdown text={text} /></div>;
  const firstSentence = (text?: string) => text?.replace(/[*`_]/g, '').replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s/)[0];
  return (
    <div ref={box} style={{ padding: '12px 14px 24px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {guide === undefined && (
        <div aria-busy="true" aria-label="Loading the reading guide" style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
          <div className="grove-skel" style={{ height: 9, width: 70 }} />
          {[100, 100, 92, 60].map((w, i) => <div key={i} className="grove-skel" style={{ height: 13, width: `${w}%` }} />)}
          <div className="grove-skel" style={{ height: 9, width: 90, marginTop: 10 }} />
          {[100, 96, 100, 74].map((w, i) => <div key={i} className="grove-skel" style={{ height: 11, width: `${w}%` }} />)}
        </div>
      )}
      {generator && (guide === null || run || rewrite)
        ? generator({ onStarted: () => setRewrite(false), onClose: guide ? () => setRewrite(false) : undefined, replacing: guide ? (own ? 'own' : 'shipped') : undefined })
        : guide === null && <p style={muted}>There is no reading guide for this paper yet. Its links to other papers are below.</p>}
      {guide && own && (
        <div className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: '4px 10px', flexWrap: 'wrap', fontSize: 12, color: 'var(--ink-3)', padding: '7px 10px', borderRadius: 10, background: 'var(--surface-2)' }}>
          <I.sparkle size={13} style={{ color: 'var(--accent)' }} />
          <span style={{ flex: '1 1 160px', minWidth: 0 }} title={`${modelInfo(own.model).name}\n${ownSummary(own)}`}>
            Your guide · {modelInfo(own.model).name.replace('Claude ', '')} · {new Date(own.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · ${own.cost.toFixed(2)}
          </span>
          {confirmDelete ? (
            <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center' }}>
              <span style={{ color: 'var(--ink-2)' }}>Delete this guide?</span>
              <button style={{ ...linkBtn, fontSize: 12, color: 'var(--tag-beautiful)', padding: '4px 0' }} onClick={() => { setConfirmDelete(false); onDeleteOwn?.(); }}>Delete</button>
              <button style={{ ...linkBtn, fontSize: 12, color: 'var(--ink-2)', padding: '4px 0' }} onClick={() => setConfirmDelete(false)}>Keep</button>
            </span>
          ) : (
            <span style={{ display: 'inline-flex', gap: 12 }}>
              {generator && !run && <button style={{ ...linkBtn, fontSize: 12, padding: '4px 0' }} onClick={() => setRewrite(true)}><I.refresh size={12} />Regenerate</button>}
              {onDeleteOwn && <button style={{ ...linkBtn, fontSize: 12, padding: '4px 0', color: 'var(--ink-2)' }} onClick={() => setConfirmDelete(true)}><I.trash size={12} />Delete</button>}
            </span>
          )}
        </div>
      )}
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

          {nav.length > 0 && (
            <nav aria-label="Parts of the guide" className="grove-chrome" style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: -4 }}>
              {nav.map((n) => (
                <button key={n.k} type="button" className="press" onClick={() => jump(n.k)}
                  style={{ height: 30, padding: '0 11px', borderRadius: 15, border: '1px solid var(--line-2)', background: 'var(--surface)', color: 'var(--ink-2)', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>
                  {n.label}
                </button>
              ))}
            </nav>
          )}

          {deep && guide.context && fold('context', 'The context', firstSentence(guide.context), prose(guide.context))}

          <section ref={(el) => { refs.current.sections = el; }} style={{ scrollMarginTop: 8 }}>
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
                <div key={si} data-guide-section={si} style={{ borderTop: '1px solid var(--line)', scrollMarginTop: 56 }}>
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

          {deep && guide.evaluation && fold('evaluation', 'The evaluation, read critically', firstSentence(guide.evaluation), prose(guide.evaluation))}
          {deep && (guide.strengths?.length || guide.weaknesses?.length) ? fold('verdict', 'Strengths and weaknesses',
            `${guide.strengths?.length ?? 0} strengths, ${guide.weaknesses?.length ?? 0} weaknesses: ${[...(guide.strengths ?? []), ...(guide.weaknesses ?? [])].slice(0, 3).map((x) => x.point).join(', ')}…`,
            <>
              {guide.strengths?.length ? <Points title="Strengths" tone="var(--tag-idea)" items={guide.strengths} /> : null}
              {guide.weaknesses?.length ? <Points title="Weaknesses" tone="var(--tag-beautiful)" items={guide.weaknesses} /> : null}
            </>) : null}
          {deep && guide.hindsight && fold('hindsight', 'In hindsight', firstSentence(guide.hindsight), prose(guide.hindsight))}
          {deep && guide.future && fold('future', 'If it were designed today', firstSentence(guide.future), <>
            {prose(guide.future)}
            {guide.refs?.length ? <><div style={{ fontSize: 12, color: 'var(--ink-3)', margin: '6px 0 0' }}>Papers mentioned in this guide</div><Refs ids={guide.refs} /></> : null}
          </>)}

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

          <section ref={(el) => { refs.current.questions = el; }} style={{ scrollMarginTop: 8 }}>
            <div style={label}>{deep ? 'Questions an interviewer might ask' : 'Check yourself'}</div>
            {guide.questions.map((item, i) => {
              const q = questionText(item), a = questionAnswer(item), shown = answers.has(i);
              return (
                <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start', marginBottom: 10 }}>
                  <span style={{ fontSize: 12, color: 'var(--ink-3)', fontFamily: 'var(--mono)', paddingTop: 2 }}>{i + 1}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, lineHeight: 1.45, fontWeight: deep ? 600 : 400 }}>{q}</div>
                    {a && shown && <div style={{ ...body, marginTop: 5, padding: '8px 10px', borderRadius: 9, background: 'var(--surface-2)', userSelect: 'text' }}><Markdown text={a} /></div>}
                    <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap' }}>
                      {a && (
                        <button style={{ ...linkBtn, fontSize: 12, padding: '4px 0', marginTop: 0 }} aria-expanded={shown}
                          onClick={() => setAnswers((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })}>
                          <I.chevron size={12} style={{ transform: shown ? 'rotate(90deg)' : 'none' }} />{shown ? 'Hide the answer' : 'Show an answer'}
                        </button>
                      )}
                      <button style={{ ...linkBtn, fontSize: 12, padding: '4px 0', marginTop: 0 }}
                        onClick={() => onAsk(`Quiz me on this question from the reading guide. Ask for my answer first, then tell me what I got right and what I missed, citing pages.\n\nQuestion: ${q}`)}>
                        <I.ask size={13} />Practise with AI
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </section>
        </>
      )}

      <Connections paper={paper} guide={guide ?? null} />
      {guide && !own && generator && !run && !rewrite && (
        <button type="button" onClick={() => { setRewrite(true); box.current?.scrollIntoView({ block: 'start' }); }} style={{ ...linkBtn, fontSize: 12.5, alignSelf: 'flex-start' }}>
          <I.sparkle size={13} />Write your own guide with Claude
        </button>
      )}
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

function Points({ title, tone, items }: { title: string; tone: string; items: GuidePoint[] }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: tone, margin: '2px 0 6px' }}>{title}</div>
      {items.map((x, i) => (
        <div key={i} style={{ marginBottom: 8 }}>
          <div style={{ fontSize: 13.5, fontWeight: 600, color: 'var(--ink)', lineHeight: 1.4 }}>{x.point}</div>
          <div style={{ ...body, userSelect: 'text' }}>{x.detail}</div>
        </div>
      ))}
    </div>
  );
}

/** What a generated guide cost and what the checks did, for the line's tooltip. */
function ownSummary(own: GuideMeta) {
  const read = own.usage.input + own.usage.cacheWrite + own.usage.cacheRead;
  const lines = [`${read.toLocaleString('en-GB')} tokens read, ${own.usage.output.toLocaleString('en-GB')} written, about $${own.cost.toFixed(2)}.`];
  if (own.repaired) lines.push('A second pass fixed what the checks found.');
  if (own.dropped) lines.push(`${own.dropped} ${own.dropped === 1 ? 'note was' : 'notes were'} dropped: the passage could not be found on the page.`);
  return [...lines, ...own.warnings].join('\n');
}

export const Dot = ({ color }: { color: string }) => <span style={{ width: 8, height: 8, borderRadius: 4, background: color, flex: 'none', display: 'inline-block' }} />;

const label: CSSProperties = { fontSize: 10.5, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)', marginBottom: 6 };
const body: CSSProperties = { fontSize: 13.5, lineHeight: 1.55, color: 'var(--ink-2)', margin: '0 0 4px' };
const muted: CSSProperties = { fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.55, margin: 0 };
const rowBtn: CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, width: '100%', border: 'none', background: 'transparent', color: 'var(--ink)', cursor: 'pointer' };
