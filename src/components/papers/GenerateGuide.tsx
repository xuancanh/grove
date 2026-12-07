/**
 * "Generate a reading guide": what it does, which model, what it costs and how long it takes, then the run's
 * progress (it carries on while the reader switches tabs) and a clear message if it fails.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { I } from '../icons';
import { linkBtn, primaryBtn, secondaryBtn } from '../ui';
import type { Paper } from '../../lib/papers/catalog';
import { getApiKey } from '../../lib/papers/ai';
import { splitPages } from '../../lib/papers/guideCheck';
import {
  GUIDE_MODELS, cancelGuideRun, countGuideTokens, estimateGuide, modelInfo, startGuideRun, useGuideRun,
  type Estimate, type GuideModel, type GuideRun,
} from '../../lib/papers/guideGen';

const MODEL_PREF = 'grove.papers.guideModel';
const readModel = (): GuideModel => { try { const v = localStorage.getItem(MODEL_PREF); return v === 'claude-sonnet-5-5' ? v : 'claude-opus-5-5'; } catch { return 'claude-opus-5-5'; } };

const usd = (lo: number, hi: number) => `$${lo.toFixed(2)} to $${hi.toFixed(2)}`;
const roundTokens = (n: number) => (Math.round(n / 100) * 100).toLocaleString('en-GB');

export function GenerateGuide({ paper, ready, paperText, paperPdf, onKeySetup, onClose, replacing, onStarted }: {
  paper: Paper;
  /** The PDF has opened, so its text can be read. */
  ready: boolean;
  paperText: () => Promise<string>;
  paperPdf: () => Promise<string | null>;
  /** Opens the API key setup (the Ask AI tab). */
  onKeySetup: () => void;
  /** Shown over an existing guide (Regenerate): a way back. */
  onClose?: () => void;
  replacing?: 'own' | 'shipped';
  onStarted?: () => void;
}) {
  const run = useGuideRun(paper.id);
  const [model, setModelState] = useState<GuideModel>(readModel);
  const setModel = (m: GuideModel) => { setModelState(m); try { localStorage.setItem(MODEL_PREF, m); } catch { /* storage blocked */ } };
  const [text, setText] = useState<string | null>(null);
  const [counted, setCounted] = useState<number | null>(null);
  const hasKey = !!getApiKey();

  useEffect(() => {
    if (!ready) return;
    let live = true;
    paperText().then((t) => {
      if (!live) return;
      setText(t);
      if (hasKey && t.replace(/\[Page \d+\]/g, '').trim().length >= 1500) countGuideTokens(paper, 'claude-opus-5-5', t, null).then((n) => { if (live && n) setCounted(n); });
    });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, paper.id, hasKey]);

  if (run) return <Progress run={run} paper={paper} onRetry={() => { cancelGuideRun(paper.id); startGuideRun({ paper, model: run.model, paperText, paperPdf }); }} />;

  const pages = text ? splitPages(text).length : 0;
  const est = (m: GuideModel): Estimate | null => (text ? estimateGuide(m, text, pages, counted ?? undefined) : null);
  const chosen = est(model);
  const start = () => { startGuideRun({ paper, model, paperText, paperPdf }); onStarted?.(); };

  return (
    <section aria-labelledby="gg-title" style={{ ...card, padding: 14 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
        <span aria-hidden style={{ width: 32, height: 32, borderRadius: 9, flex: 'none', display: 'grid', placeItems: 'center', background: 'color-mix(in srgb, var(--accent) 13%, transparent)', color: 'var(--accent)' }}><I.sparkle size={17} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h3 id="gg-title" style={{ margin: 0, fontFamily: 'var(--read)', fontWeight: 400, fontSize: 18, lineHeight: 1.25 }}>
            {replacing === 'own' ? 'Write a new guide' : replacing === 'shipped' ? 'Write your own guide' : 'Generate a reading guide'}
          </h3>
          <p style={{ ...muted, marginTop: 5 }}>
            Claude reads the whole paper and writes a critical guide like the catalogue's: the context it came from, a walk through each section
            with notes pinned to passages, the evaluation read critically, strengths and weaknesses, hindsight, a redesign for today, key terms and
            interview questions with answers.
          </p>
        </div>
        {onClose && <button aria-label="Close" title="Close" onClick={onClose} style={closeBtn}><I.close size={15} /></button>}
      </div>

      <fieldset style={{ border: 'none', padding: 0, margin: '12px 0 0', display: 'grid', gap: 6 }}>
        <legend style={{ ...label, marginBottom: 6 }}>Model</legend>
        {GUIDE_MODELS.map((m) => {
          const e = est(m.id);
          const on = model === m.id;
          return (
            <label key={m.id} className="pr-row" style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: '9px 10px', borderRadius: 10, cursor: 'pointer',
              border: `1px solid ${on ? 'color-mix(in srgb, var(--accent) 60%, transparent)' : 'var(--line)'}`, background: on ? 'color-mix(in srgb, var(--accent) 6%, transparent)' : 'transparent' }}>
              <input type="radio" name={`gg-model-${paper.id}`} checked={on} onChange={() => setModel(m.id)} style={{ marginTop: 3, accentColor: 'var(--accent)' }} />
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ display: 'block', fontSize: 13.5, fontWeight: 600 }}>{m.label} <span style={{ fontWeight: 400, color: 'var(--ink-3)' }}>· {m.name}</span></span>
                <span style={{ display: 'block', fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.45, marginTop: 1 }}>{m.note}</span>
                {e && <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-3)', marginTop: 3, fontVariantNumeric: 'tabular-nums' }}>About {usd(e.costLow, e.costHigh)} · {e.minutesLow} to {e.minutesHigh} min</span>}
              </span>
            </label>
          );
        })}
      </fieldset>

      <p style={{ ...muted, fontSize: 12.5, marginTop: 10 }}>
        {chosen
          ? <>The paper is {chosen.scan ? `a ${pages}-page scan, sent as page images` : `${pages} pages`}, about {roundTokens(chosen.inputTokens)} tokens to read{chosen.counted ? ' (counted)' : ' (estimated)'}; the guide is about {roundTokens(chosen.outputLow)} to {roundTokens(chosen.outputHigh)} tokens with Claude's thinking. Prices are Anthropic's list prices for {modelInfo(model).name}; a quick check afterwards may fix a few notes for a few cents more.</>
          : ready ? 'Reading the paper\'s text…' : 'The estimate appears once the paper has opened.'}
      </p>
      <p style={{ ...muted, fontSize: 12.5, marginTop: 6, display: 'flex', gap: 6 }}>
        <I.settings size={13} style={{ flex: 'none', marginTop: 3, color: 'var(--ink-3)' }} />
        <span>Uses your own Anthropic API key and is billed to it: the paper's text goes from this browser straight to Anthropic. The guide is saved on this device only.</span>
      </p>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginTop: 12 }}>
        {hasKey ? (
          <button type="button" onClick={start} disabled={!ready || !text} style={{ ...primaryBtn, padding: '10px 16px', fontSize: 13.5, opacity: ready && text ? 1 : 0.55 }}>
            <I.sparkle size={15} />{replacing ? 'Write the new guide' : 'Generate the guide'}
          </button>
        ) : (
          <>
            <button type="button" onClick={onKeySetup} style={{ ...primaryBtn, padding: '10px 16px', fontSize: 13.5 }}>Add your API key</button>
            <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>The same key Ask AI uses.</span>
          </>
        )}
        {onClose && <button type="button" onClick={onClose} style={{ ...secondaryBtn, padding: '9px 14px', fontSize: 13.5 }}>Cancel</button>}
      </div>
    </section>
  );
}

const STEPS: { key: GuideRun['stage'][]; label: (r: GuideRun) => string }[] = [
  { key: ['preparing', 'reading'], label: () => 'Reading the paper' },
  { key: ['writing'], label: (r) => (r.part ? `Writing ${r.part}` : 'Writing the guide') },
  { key: ['checking'], label: () => 'Checking every quote against its page' },
  { key: ['repairing'], label: (r) => `Fixing ${r.problems} ${r.problems === 1 ? 'problem' : 'problems'}` },
  { key: ['saving'], label: () => 'Saving the guide on this device' },
];
const ORDER: GuideRun['stage'][] = ['preparing', 'reading', 'writing', 'checking', 'repairing', 'saving'];

function Progress({ run, paper, onRetry }: { run: GuideRun; paper: Paper; onRetry: () => void }) {
  const [now, setNow] = useState(run.startedAt);
  useEffect(() => { if (run.stage === 'error') return; const t = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(t); }, [run.stage]);
  const secs = Math.max(0, Math.round((now - run.startedAt) / 1000));
  const elapsed = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  if (run.stage === 'error') {
    return (
      <section role="alert" style={{ ...card, padding: 14, borderColor: 'color-mix(in srgb, var(--tag-beautiful) 45%, var(--line))' }}>
        <div style={{ fontSize: 14, fontWeight: 600, marginBottom: 4 }}>The guide was not written</div>
        <p style={{ ...muted, margin: 0 }}>{run.error} Nothing was saved.</p>
        <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
          <button type="button" onClick={onRetry} style={{ ...primaryBtn, padding: '9px 14px', fontSize: 13.5 }}><I.refresh size={14} />Try again</button>
          <button type="button" onClick={() => cancelGuideRun(paper.id)} style={{ ...secondaryBtn, padding: '9px 14px', fontSize: 13.5 }}>Dismiss</button>
        </div>
      </section>
    );
  }
  const step = ORDER.indexOf(run.stage);
  const steps = STEPS.filter((s) => s.key[0] !== 'repairing' || run.stage === 'repairing' || run.problems > 0);
  return (
    <section aria-live="polite" aria-busy="true" aria-label="Writing the reading guide" style={{ ...card, padding: 14 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
        <div style={{ fontFamily: 'var(--read)', fontSize: 17, flex: 1 }}>Writing your reading guide</div>
        <span style={{ fontSize: 12, color: 'var(--ink-3)', fontFamily: 'var(--mono)', fontVariantNumeric: 'tabular-nums' }}>{elapsed}</span>
      </div>
      <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 2 }}>{modelInfo(run.model).name}</div>
      <ol style={{ listStyle: 'none', margin: '12px 0 0', padding: 0, display: 'grid', gap: 8 }}>
        {steps.map((s) => {
          const at = ORDER.indexOf(s.key[s.key.length - 1]);
          const first = ORDER.indexOf(s.key[0]);
          const state = step > at ? 'done' : step >= first ? 'now' : 'todo';
          return (
            <li key={s.key[0]} style={{ display: 'flex', gap: 9, alignItems: 'flex-start', fontSize: 13.5, color: state === 'todo' ? 'var(--ink-3)' : 'var(--ink)' }}>
              <span aria-hidden style={{ width: 18, height: 18, flex: 'none', marginTop: 1, display: 'grid', placeItems: 'center', borderRadius: 9,
                background: state === 'done' ? 'var(--accent)' : 'transparent', color: 'var(--accent-ink)', border: state === 'done' ? 'none' : `1.5px solid ${state === 'now' ? 'var(--accent)' : 'var(--line-2)'}` }}>
                {state === 'done' ? <I.check size={12} /> : state === 'now' ? <span className="gg-pulse" style={{ width: 7, height: 7, borderRadius: 4, background: 'var(--accent)' }} /> : null}
              </span>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontWeight: state === 'now' ? 600 : 400 }}>{s.label(run)}</span>
                {s.key[0] === 'writing' && state !== 'todo' && run.words > 0 && (
                  <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-3)', marginTop: 1, fontVariantNumeric: 'tabular-nums' }}>
                    {run.sections} {run.sections === 1 ? 'section' : 'sections'} · {run.notes} {run.notes === 1 ? 'note' : 'notes'} · about {run.words.toLocaleString('en-GB')} words
                  </span>
                )}
                {s.key[0] === 'preparing' && state === 'now' && <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-3)', marginTop: 1 }}>Claude thinks through the paper before writing; this takes a minute or two.</span>}
              </span>
            </li>
          );
        })}
      </ol>
      <p style={{ ...muted, fontSize: 12.5, marginTop: 12 }}>Keep reading if you like: the guide appears here when it is ready, even if you switch tabs.</p>
      <button type="button" onClick={() => cancelGuideRun(paper.id)} style={{ ...linkBtn, marginTop: 8, fontSize: 13, color: 'var(--ink-2)' }}><I.close size={13} />Cancel</button>
      <style>{'@keyframes ggPulse { 0%, 100% { opacity: .35 } 50% { opacity: 1 } } .gg-pulse { animation: ggPulse 1.2s ease-in-out infinite } @media (prefers-reduced-motion: reduce) { .gg-pulse { animation: none } }'}</style>
    </section>
  );
}

const card: CSSProperties = { border: '1px solid var(--line)', borderRadius: 14, background: 'var(--surface)' };
const muted: CSSProperties = { fontSize: 13, lineHeight: 1.55, color: 'var(--ink-2)', margin: 0 };
const label: CSSProperties = { fontSize: 10.5, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)', padding: 0 };
const closeBtn: CSSProperties = { width: 30, height: 30, flex: 'none', borderRadius: 8, border: 'none', background: 'var(--surface-2)', color: 'var(--ink-2)', display: 'grid', placeItems: 'center', cursor: 'pointer' };
