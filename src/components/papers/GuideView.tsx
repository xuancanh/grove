/**
 * The reading guide as a page of its own, next to the paper's text and printed pages: what the paper says and why it
 * matters, a walk through its chapters, then its evaluation, strengths, weaknesses, hindsight and what a redesign
 * today would change. It follows the reader's font, size and theme. Every chapter and note leads to its place in the
 * paper. `guideParts` sets the order; GuideContents lists the same parts in the side panel.
 */
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { I } from '../icons';
import { linkBtn } from '../ui';
import { citeLine, citedByOf, paperById, type Paper } from '../../lib/papers/catalog';
import { GUIDE_KINDS, guideMinutes, guideParts, questionAnswer, questionText, type Guide, type GuideMark, type GuidePartKey, type GuidePoint } from '../../lib/papers/guide';
import type { GuideMeta } from '../../lib/papers/store';
import { modelInfo, useGuideRun } from '../../lib/papers/guideGen';
import { FONTS, TEXT_BASE, textWidth, type ReadingPrefs } from '../../lib/reading-prefs';
import { Markdown } from './Markdown';

const NOTES_PREF = 'grove.papers.guideNotes';
const readNotesPref = () => { try { return localStorage.getItem(NOTES_PREF) === 'on'; } catch { return false; } };

/** "Generate a reading guide" (papers that can have one written); given a way to close and a hook for when it starts. */
export type Generator = (o: { onClose?: () => void; onStarted: () => void; replacing?: 'own' | 'shipped' }) => ReactNode;

export const hasConnections = (p: Paper) => !!(p.related?.length || p.cites?.length || citedByOf(p.id).length);

export function GuideView({ paper, guide, marks, prefs, margin, paged, onJump, onPage, onAsk, onLookup, focus, own, generator, onDeleteOwn }: {
  paper: Paper;
  guide: Guide | null | undefined;
  marks: GuideMark[];
  prefs: ReadingPrefs;
  /** Side margins in pixels. */
  margin: number;
  paged: boolean;
  /** Show a note's passage in the paper. */
  onJump: (m: GuideMark) => void;
  /** Open the paper at a page. */
  onPage: (page: number) => void;
  onAsk: (question: string) => void;
  onLookup: (term: string, x: number, y: number) => void;
  /** A chapter whose notes to open (a new `at` asks again). */
  focus: { section: number; at: number } | null;
  /** The guide shown was written for this reader by Claude: how and when. */
  own: GuideMeta | null;
  generator?: Generator;
  onDeleteOwn: () => void;
}) {
  const run = useGuideRun(paper.id);
  const [rewrite, setRewrite] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [allNotes, setAllNotes] = useState(readNotesPref);
  /** Chapters whose notes were opened or closed on their own. */
  const [flipped, setFlipped] = useState<Set<number>>(() => new Set());
  const [terms, setTerms] = useState(false);
  const [answers, setAnswers] = useState<Set<number>>(() => new Set());
  const box = useRef<HTMLDivElement>(null);
  const notesOn = (i: number) => allNotes !== flipped.has(i);
  const [seenFocus, setSeenFocus] = useState<typeof focus>(null);
  if (focus !== seenFocus) {
    setSeenFocus(focus);
    if (focus && !notesOn(focus.section)) setFlipped((s) => flip(s, focus.section));
  }
  const toggleAll = () => {
    setFlipped(new Set());
    setAllNotes((v) => { try { localStorage.setItem(NOTES_PREF, v ? 'off' : 'on'); } catch { /* storage blocked */ } return !v; });
  };
  const parts = useMemo(() => (guide ? guideParts(guide, hasConnections(paper)) : []), [guide, paper]);

  const text: CSSProperties = { margin: '0 0 0.9em' };
  const prose = (t: string) => <div className="guide-prose"><Markdown text={t} /></div>;
  const points = (items: GuidePoint[], tone: string) => items.map((x, i) => (
    <div key={i} style={{ margin: '0 0 1em', paddingLeft: '0.9em', borderLeft: `3px solid ${tone}` }}>
      <div style={{ fontWeight: 650, lineHeight: 1.4 }}>{x.point}</div>
      <div style={{ color: 'var(--ink-2)', marginTop: '0.15em' }}>{x.detail}</div>
    </div>
  ));

  const body: Record<GuidePartKey, () => ReactNode> = {
    short: () => <p style={{ ...text, fontSize: '1.13em' }}>{guide!.tldr}</p>,
    context: () => prose(guide!.context!),
    why: () => <p style={text}>{guide!.why}</p>,
    contributions: () => <ol style={{ margin: 0, paddingLeft: '1.4em' }}>{guide!.contributions.map((c, i) => <li key={i} style={{ marginBottom: '0.5em' }}>{c}</li>)}</ol>,
    terms: () => (
      <>
        {!terms && <p style={{ ...text, color: 'var(--ink-2)', marginBottom: '0.2em' }}>{guide!.terms.map((t) => t.term).join(' · ')}</p>}
        {terms && (
          <dl style={{ margin: 0 }}>
            {guide!.terms.map((t, i) => (
              <div key={i} style={{ marginBottom: '0.8em' }}>
                <dt style={{ fontWeight: 650 }}>
                  <button onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); onLookup(t.term, r.left + r.width / 2, r.bottom); }} title="Look it up: other papers, dictionary, Wikipedia"
                    style={{ border: 'none', background: 'none', padding: 0, font: 'inherit', color: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
                    {t.term} <I.search size={13} style={{ color: 'var(--ink-3)', verticalAlign: '-0.1em' }} />
                  </button>
                </dt>
                <dd style={{ margin: 0, color: 'var(--ink-2)' }}>{t.meaning}</dd>
              </div>
            ))}
          </dl>
        )}
        <More open={terms} onClick={() => setTerms((v) => !v)}>{terms ? 'Hide the meanings' : `Show what ${guide!.terms.length === 1 ? 'it means' : `these ${guide!.terms.length} mean`}`}</More>
      </>
    ),
    chapters: () => (
      <>
        {marks.length > 0 && <More open={allNotes} onClick={toggleAll}>{allNotes ? 'Hide all notes' : `Show all ${marks.length} notes`}</More>}
        {guide!.sections.map((s, si) => {
          const notes = marks.filter((m) => m.key.startsWith(`${si}.`));
          return (
            <section key={si} data-guide-at={`chapter-${si}`} style={{ marginTop: '1.5em' }}>
              <h3 style={{ fontFamily: 'inherit', fontSize: '1.1em', lineHeight: 1.3, fontWeight: 650, margin: '0 0 0.35em' }}>{s.title}</h3>
              <p style={{ ...text, marginBottom: '0.3em' }}>{s.summary}</p>
              <div className="grove-chrome" style={{ display: 'flex', flexWrap: 'wrap', gap: '0 18px' }}>
                {notes.length > 0 && <More open={notesOn(si)} onClick={() => setFlipped((f) => flip(f, si))}>{notesOn(si) ? 'Hide' : 'Show'} {notes.length} {notes.length === 1 ? 'note' : 'notes'}</More>}
                <button type="button" onClick={() => onPage(s.page)} style={action}>Read in the paper, p. {s.page}<I.arrowRight size={13} /></button>
              </div>
              {notesOn(si) && notes.map((m) => (
                <aside key={m.key} style={{ margin: '0.7em 0 1.1em', paddingLeft: '0.9em', borderLeft: `3px solid ${GUIDE_KINDS[m.kind].color}` }}>
                  <div className="grove-chrome" style={{ ...small, color: 'var(--ink-3)', fontWeight: 600 }}>{GUIDE_KINDS[m.kind].label}</div>
                  <button type="button" onClick={() => onJump(m)} title="Show this passage in the paper"
                    style={{ display: 'block', border: 'none', background: 'none', padding: '4px 0', font: 'inherit', fontStyle: 'italic', color: 'var(--ink-2)', textAlign: 'left', cursor: 'pointer' }}>
                    “{m.quote}” <span style={{ ...small, fontStyle: 'normal', color: 'var(--accent)', fontWeight: 600, whiteSpace: 'nowrap' }}>p. {m.page} →</span>
                  </button>
                  <div>{m.note}</div>
                  {m.refs?.length ? <Refs ids={m.refs} /> : null}
                </aside>
              ))}
            </section>
          );
        })}
      </>
    ),
    evaluation: () => prose(guide!.evaluation!),
    strengths: () => points(guide!.strengths!, 'var(--tag-idea)'),
    weaknesses: () => points(guide!.weaknesses!, 'var(--tag-beautiful)'),
    hindsight: () => prose(guide!.hindsight!),
    today: () => prose(guide!.future!),
    questions: () => guide!.questions.map((item, i) => {
      const q = questionText(item), a = questionAnswer(item), shown = answers.has(i);
      return (
        <div key={i} style={{ marginBottom: '1.1em' }}>
          <div style={{ fontWeight: 600, lineHeight: 1.45 }}>{i + 1}. {q}</div>
          {a && shown && <div className="guide-prose" style={{ marginTop: '0.4em', color: 'var(--ink-2)' }}><Markdown text={a} /></div>}
          <div className="grove-chrome" style={{ display: 'flex', gap: '0 18px', flexWrap: 'wrap' }}>
            {a && <More open={shown} onClick={() => setAnswers((s) => flip(s, i))}>{shown ? 'Hide the answer' : 'Show an answer'}</More>}
            <button type="button" style={action}
              onClick={() => onAsk(`Quiz me on this question from the reading guide. Ask for my answer first, then tell me what I got right and what I missed, citing pages.\n\nQuestion: ${q}`)}>
              <I.ask size={13} />Practise with AI
            </button>
          </div>
        </div>
      );
    }),
    next: () => {
      const listed = new Set([...guide!.related.map((r) => r.id), ...(paper.cites ?? []), ...citedByOf(paper.id)]);
      const also = (guide!.refs ?? []).filter((id) => paperById(id) && !listed.has(id));
      return (
        <>
          <Connections paper={paper} guide={guide!} heading={false} />
          {also.length > 0 && <><div className="grove-chrome" style={{ ...small, color: 'var(--ink-3)' }}>Also mentioned in this guide</div><Refs ids={also} /></>}
        </>
      );
    },
  };

  return (
    <div ref={box} className="paper-guide" style={{ maxWidth: textWidth(prefs) + 2 * margin, margin: '0 auto', padding: `28px ${margin}px ${paged ? '100dvh' : '120px'}`, overflowWrap: 'break-word',
      fontFamily: FONTS[prefs.font].family, fontSize: TEXT_BASE * prefs.size, lineHeight: prefs.lineHeight, color: 'var(--ink)', textAlign: prefs.justify ? 'justify' : 'left' }}>
      <style>{GUIDE_CSS}</style>
      <header style={{ textAlign: 'left', marginBottom: '1.6em' }}>
        <div className="grove-chrome eyebrow" style={{ fontSize: 11, marginBottom: 8 }}>Reading guide</div>
        <h1 style={{ fontFamily: 'inherit', fontSize: '1.6em', lineHeight: 1.2, fontWeight: 600, letterSpacing: '-0.01em', margin: 0 }}>{paper.title}</h1>
        <div style={{ ...small, color: 'var(--ink-2)', marginTop: 8 }}>{citeLine(paper)}</div>
        {guide && (
          <div style={{ ...small, color: 'var(--ink-3)', marginTop: 4 }}>
            {guide.sections.length} chapters · about {guideMinutes(guide, false)} min, or {guideMinutes(guide, true)} with every note
          </div>
        )}
      </header>
      {guide === undefined && (
        <div aria-busy="true" aria-label="Loading the reading guide" style={{ display: 'grid', gap: 12 }}>
          {[100, 100, 92, 60, 100, 96, 100, 74].map((w, i) => <div key={i} className="grove-skel" style={{ height: 14, width: `${w}%` }} />)}
        </div>
      )}
      <div style={{ fontFamily: 'var(--ui)', textAlign: 'left' }}>
        {generator && (guide === null || run || rewrite)
          ? <div style={{ marginBottom: 24 }}>{generator({ onStarted: () => setRewrite(false), onClose: guide ? () => setRewrite(false) : undefined, replacing: guide ? (own ? 'own' : 'shipped') : undefined })}</div>
          : guide === null && <p style={small}>There is no reading guide for this paper yet.</p>}
        {guide && own && (
        <div className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: '4px 10px', flexWrap: 'wrap', fontSize: 12, color: 'var(--ink-3)', padding: '7px 10px', borderRadius: 10, background: 'var(--surface-2)', marginBottom: 24 }}>
          <I.sparkle size={13} style={{ color: 'var(--accent)' }} />
          <span style={{ flex: '1 1 160px', minWidth: 0 }} title={`${modelInfo(own.model).name}\n${ownSummary(own)}`}>
            Your guide · {modelInfo(own.model).name.replace('Claude ', '')} · {new Date(own.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} · ${own.cost.toFixed(2)}
          </span>
          {confirmDelete ? (
            <span style={{ display: 'inline-flex', gap: 10, alignItems: 'center' }}>
              <span style={{ color: 'var(--ink-2)' }}>Delete this guide?</span>
              <button style={{ ...linkBtn, fontSize: 12, color: 'var(--tag-beautiful)', padding: '4px 0' }} onClick={() => { setConfirmDelete(false); onDeleteOwn(); }}>Delete</button>
              <button style={{ ...linkBtn, fontSize: 12, color: 'var(--ink-2)', padding: '4px 0' }} onClick={() => setConfirmDelete(false)}>Keep</button>
            </span>
          ) : (
            <span style={{ display: 'inline-flex', gap: 12 }}>
              {generator && !run && <button style={{ ...linkBtn, fontSize: 12, padding: '4px 0' }} onClick={() => setRewrite(true)}><I.refresh size={12} />Regenerate</button>}
              <button style={{ ...linkBtn, fontSize: 12, padding: '4px 0', color: 'var(--ink-2)' }} onClick={() => setConfirmDelete(true)}><I.trash size={12} />Delete</button>
            </span>
          )}
        </div>
      )}
      </div>
      {guide === null && <Connections paper={paper} guide={null} />}
      {parts.map((p) => (
        <section key={p.key} data-guide-at={p.key} style={{ marginBottom: '2.4em' }}>
          <h2 style={{ fontFamily: 'inherit', fontSize: '1.32em', lineHeight: 1.25, fontWeight: 600, letterSpacing: '-0.01em', margin: '0 0 0.5em', textAlign: 'left' }}>{p.title}</h2>
          {body[p.key]()}
        </section>
      ))}
      {guide && !own && generator && !run && !rewrite && (
        <button type="button" onClick={() => { setRewrite(true); box.current?.scrollIntoView({ block: 'start' }); }} style={action}>
          <I.sparkle size={13} />Write your own guide with Claude
        </button>
      )}
    </div>
  );
}

const flip = (s: Set<number>, i: number) => { const n = new Set(s); if (!n.delete(i)) n.add(i); return n; };

/** A button that shows or hides what follows it. */
function More({ open, onClick, children }: { open: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-expanded={open} onClick={onClick} style={action}><I.chevron size={13} style={{ transform: open ? 'rotate(90deg)' : 'none' }} />{children}</button>;
}

/** The guide's parts and chapters in the side panel. `current` is the part or chapter being read. */
export function GuideContents({ guide, paper, current, onGo }: { guide: Guide | null | undefined; paper: Paper; current: string; onGo: (at: string) => void }) {
  if (!guide) return <p style={{ fontSize: 13.5, lineHeight: 1.55, color: 'var(--ink-2)', margin: 16 }}>{guide === null ? 'The contents show here once the paper has a guide.' : 'Loading the guide…'}</p>;
  const row = (at: string, title: string, chapter: boolean) => (
    <button key={at} type="button" className="pr-row" aria-current={current === at ? 'location' : undefined} onClick={() => onGo(at)}
      style={{ display: 'block', width: '100%', border: 'none', borderRadius: 8, padding: chapter ? '7px 10px 7px 26px' : '9px 10px', textAlign: 'left', cursor: 'pointer', lineHeight: 1.4,
        fontSize: chapter ? 13 : 13.5, fontWeight: current === at ? 650 : chapter ? 400 : 600, background: current === at ? 'var(--surface-2)' : 'transparent', color: current === at ? 'var(--accent)' : chapter ? 'var(--ink-2)' : 'var(--ink)' }}>
      {title}
    </button>
  );
  return (
    <nav aria-label="Parts of the guide" className="grove-chrome" style={{ padding: '10px 10px 24px' }}>
      {guideParts(guide, hasConnections(paper)).flatMap((p) => [row(p.key, p.title, false), ...(p.key === 'chapters' ? guide.sections.map((s, i) => row(`chapter-${i}`, s.title, true)) : [])])}
    </nav>
  );
}

/** The paper's links to the rest of the catalogue, for papers and books that have no guide to list them. */
export function Connections({ paper, guide, heading = true }: { paper: Paper; guide: Guide | null; heading?: boolean }) {
  const related = guide?.related.filter((r) => paperById(r.id)) ?? (paper.related ?? []).map((id) => ({ id, why: '' }));
  const cites = (paper.cites ?? []).filter((id) => paperById(id));
  const citedBy = citedByOf(paper.id);
  if (!related.length && !cites.length && !citedBy.length) return null;
  return (
    <section>
      <div className="grove-chrome" style={{ ...label, display: 'flex', alignItems: 'center' }}>
        {heading && 'Connected papers'}
        <Link to={`/papers/graph?focus=${paper.id}`} className="pr-btn" style={{ marginLeft: heading ? 'auto' : 0, textTransform: 'none', letterSpacing: 0, fontWeight: 600, color: 'var(--accent)', fontSize: 12, textDecoration: 'none' }}>Open in graph</Link>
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

/** What a generated guide cost and what the checks did, for the line's tooltip. */
function ownSummary(own: GuideMeta) {
  const read = own.usage.input + own.usage.cacheWrite + own.usage.cacheRead;
  const lines = [`${read.toLocaleString('en-GB')} tokens read, ${own.usage.output.toLocaleString('en-GB')} written, about $${own.cost.toFixed(2)}.`];
  if (own.repaired) lines.push('A second pass fixed what the checks found.');
  if (own.dropped) lines.push(`${own.dropped} ${own.dropped === 1 ? 'note was' : 'notes were'} dropped: the passage could not be found on the page.`);
  return [...lines, ...own.warnings].join('\n');
}

const GUIDE_CSS = `
.paper-guide .guide-prose > * { margin: 0 0 0.9em !important; }
.paper-guide .guide-prose > *:last-child { margin-bottom: 0 !important; }
.paper-guide button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; border-radius: 4px; }
`;
const label: CSSProperties = { fontSize: 10.5, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)', marginBottom: 6 };
const small: CSSProperties = { fontFamily: 'var(--ui)', fontSize: 13, lineHeight: 1.5 };
const action: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 5, minHeight: 36, padding: 0, border: 'none', background: 'none', color: 'var(--accent)', fontFamily: 'var(--ui)', fontSize: 13, fontWeight: 600, textAlign: 'left', cursor: 'pointer' };
