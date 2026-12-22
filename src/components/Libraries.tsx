/** The libraries built into Grove: papers by subject, the open books, and the free archives. Shown on the Libraries page. */
import type { CSSProperties, ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { I } from './icons';
import { card } from './ui';
import { KitStyle } from './CollectionKit';
import '../styles/libraries.css';
import { BUILT_IN, type BuiltIn } from '../lib/collections';
import { isBook, paperById, papers, subjectOf, subjects, topics } from '../lib/papers/catalog';

const CLASSIC_SAMPLES = ['Pride and Prejudice', 'Moby Dick', 'Frankenstein', 'The Odyssey', 'Meditations'];
const OTHER_SAMPLES: Record<string, string[]> = {
  standard: ['Middlemarch', 'The Brothers Karamazov', 'Meditations', 'Dracula', 'The Art of War'],
  open: ['Introduction to Statistics', 'OpenStax Calculus', 'Linear Algebra', 'Open-access monographs'],
  library: ['System design', 'Algorithms', 'ML systems', 'Coding rounds', 'CS fundamentals'],
};

export function Libraries() {
  const navigate = useNavigate();
  const sample = (c: BuiltIn) => {
    if (c.samples) return c.samples;
    if (c.kind === 'gutenberg') return CLASSIC_SAMPLES;
    if (c.kind !== 'catalog') return OTHER_SAMPLES[c.kind] ?? [];
    return papers.filter(isBook).slice(0, 5).map((p) => p.short);
  };
  const groups: [string, string, BuiltIn[]][] = [
    ['Books', 'Free textbooks, academic books and the classics', BUILT_IN.filter((c) => c.holds !== 'papers')],
  ];

  return (
    <div className="gk-ui">
      <KitStyle />
      <PaperSubjects />
      {groups.map(([name, note, items]) => (
        <section key={name} style={{ marginBottom: 28 }} aria-labelledby={`dg-${name.replace(/\s/g, '-')}`}>
          <SectionHead id={`dg-${name.replace(/\s/g, '-')}`} title={name} note={note} />
          <div className="gk-desk" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
            {items.map((c) => (
              <button key={c.id} type="button" className="press dc-card" onClick={() => navigate(`/c/${c.id}`)}
                style={{ ...card, padding: '16px 18px', textAlign: 'left', color: 'var(--ink)', display: 'flex', flexDirection: 'column', gap: 6, minHeight: 176, position: 'relative', overflow: 'hidden' }}>
                <span aria-hidden style={{ position: 'absolute', right: -24, top: -24, width: 88, height: 88, borderRadius: 44, background: c.accent, opacity: 0.13 }} />
                <span className="eyebrow" style={{ fontSize: 10, color: c.accent }}>{c.count}</span>
                <span style={{ fontFamily: 'var(--read)', fontSize: 20, lineHeight: 1.2 }}>{c.title}</span>
                <span style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.5 }}>{c.blurb}</span>
                <span style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 'auto', lineHeight: 1.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sample(c).join(' · ')}</span>
              </button>
            ))}
          </div>
          <div className="gk-phone gk-list" style={{ ...card, padding: 0, overflow: 'hidden' }}>
            {items.map((c, i) => (
              <button key={c.id} type="button" className="gk-row-main" onClick={() => navigate(`/c/${c.id}`)}
                style={{ width: '100%', minHeight: 72, padding: '12px 14px 12px 16px', borderTop: i ? '1px solid var(--line)' : 'none' }}>
                <span aria-hidden style={{ width: 40, height: 40, borderRadius: 11, flex: 'none', display: 'grid', placeItems: 'center', background: `color-mix(in srgb, ${c.accent} 16%, transparent)`, color: c.accent }}>
                  {c.kind === 'library' ? <I.notes size={20} /> : <I.book size={20} />}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontFamily: 'var(--read)', fontSize: 16.5, lineHeight: 1.25 }}>{c.title}</span>
                  <span style={{ display: 'block', fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.count} · {sample(c).slice(0, 3).join(', ')}</span>
                </span>
                <I.chevron size={16} style={{ color: 'var(--ink-3)', flex: 'none' }} />
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

const paperCount = new Map(subjects.map((s) => [s.id, papers.filter((p) => subjectOf(p.topicId) === s).length]));
const allPapers = [...paperCount.values()].reduce((a, b) => a + b, 0);

/** Papers, one card per subject, with the topics inside it. */
function PaperSubjects() {
  return (
    <section style={{ marginBottom: 32 }} aria-labelledby="dg-Papers">
      <SectionHead id="dg-Papers" title="Papers" note="Computer science by subject" right={
        <span style={{ display: 'inline-flex', gap: 18 }}>
          <Link to="/papers/graph" className="press gk-desk" style={sectionLink}><I.layers size={15} /> See how they connect</Link>
          <Link to="/c/papers" className="press" style={sectionLink}>All {allPapers} papers <I.arrowRight size={15} /></Link>
        </span>
      } />
      <div className="ps-grid">
        {subjects.map((s) => (
          <Link key={s.id} to={`/c/papers?subject=${s.id}`} className="press ps-card" style={{ ['--ps' as string]: s.accent }}>
            <span className="ps-name">{s.label}</span>
            <span className="ps-count">{paperCount.get(s.id)} papers</span>
            <span className="ps-topics">{topics.filter((t) => t.subject === s.id).map((t) => t.label).join(' · ')}</span>
            <span className="ps-samples">{s.samples.map((id) => paperById(id)?.short).join(', ')}</span>
          </Link>
        ))}
      </div>
    </section>
  );
}

function SectionHead({ id, title, note, right }: { id: string; title: string; note?: string; right?: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: '2px 10px', marginBottom: 10, flexWrap: 'wrap' }}>
      <h2 id={id} style={sectionTitle}>{title}</h2>
      {note && <span className="gk-desk" style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{note}</span>}
      {right && <span style={{ marginLeft: 'auto' }}>{right}</span>}
    </div>
  );
}

const sectionTitle: CSSProperties = { fontFamily: 'var(--read)', fontWeight: 400, fontSize: 21, margin: 0 };
const sectionLink: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 5, height: 32, border: 'none', background: 'none', color: 'var(--accent)', fontSize: 13, fontWeight: 600, padding: 0, textDecoration: 'none' };
