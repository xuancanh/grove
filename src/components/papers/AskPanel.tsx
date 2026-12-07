/**
 * Ask Claude about the open paper with your own API key: free questions, quick prompts, and requests sent from a
 * selected passage, a guide note or a guide question. Answers can be saved into your notes on the paper.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { I } from '../icons';
import { fieldStyle, linkBtn, primaryBtn, secondaryBtn } from '../ui';
import type { Paper } from '../../lib/papers/catalog';
import { AI_MODELS, AiError, ask, conversationFor, getApiKey, getModel, setApiKey, setModel, type AiModel } from '../../lib/papers/ai';
import { Markdown } from './Markdown';

export interface AskSeed { id: number; question: string; effort: 'low' | 'medium' }

export function AskPanel({ paper, page, seed, paperText, paperPdf, guideSummary, onSaveNote, subject = 'paper', section }: {
  paper: Paper;
  /** A library article reads and suggests differently: sections instead of pages. */
  subject?: 'paper' | 'article';
  /** The section in view (articles). */
  section?: string;
  page: number;
  seed: AskSeed | null;
  paperText: () => Promise<string>;
  paperPdf: () => Promise<string | null>;
  guideSummary: string;
  onSaveNote: (text: string) => Promise<void>;
}) {
  const [hasKey, setHasKey] = useState(() => !!getApiKey());
  const [editingKey, setEditingKey] = useState(false);
  const [model, setModelState] = useState<AiModel>(getModel);
  const [turns, setTurns] = useState(() => [...conversationFor(paper.id).shown]);
  const [streaming, setStreaming] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [input, setInput] = useState('');
  const [saved, setSaved] = useState<number | null>(null);
  const abort = useRef<AbortController | null>(null);
  const handled = useRef<number | null>(null);
  const scroll = useRef<HTMLDivElement>(null);

  const send = async (question: string, effort: 'low' | 'medium' = 'medium') => {
    const q = question.trim();
    if (!q || streaming !== null) return;
    setError('');
    setInput('');
    setStreaming('');
    setTurns((t) => [...t, { role: 'user', text: q }]);
    const ctl = new AbortController();
    abort.current = ctl;
    try {
      const text = await paperText();
      // A scan has (almost) no text layer: send the PDF itself so Claude reads the page images.
      const pdf = text.replace(/\[Page \d+\]/g, '').trim().length < 1500 ? await paperPdf() : null;
      await ask({ paper, paperText: text, paperPdf: pdf, guideSummary, question: q, effort, signal: ctl.signal, onText: setStreaming, kind: subject });
    } catch (e) {
      setError(e instanceof AiError ? e.message : 'Something went wrong. Try again.');
      if (e instanceof AiError && e.partial) setTurns((t) => [...t, { role: 'assistant', text: e.partial }]);
    } finally {
      setStreaming(null);
      abort.current = null;
      setTurns([...conversationFor(paper.id).shown]);
    }
  };

  // A question sent from elsewhere in the reader (a selection, a guide note): ask it once, when a key is set.
  // Answers are not aborted when the panel closes: they finish into the paper's conversation and show on return.
  useEffect(() => {
    const seeds = conversationFor(paper.id).seeds;
    if (!seed || seeds.has(seed.id) || !hasKey) return;
    seeds.add(seed.id);
    handled.current = seed.id;
    send(seed.question, seed.effort);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seed, hasKey]);

  useEffect(() => { scroll.current?.scrollIntoView({ block: 'end' }); }, [turns.length, streaming]);

  if (!hasKey || editingKey) {
    return <KeySetup subject={subject} pending={seed && handled.current !== seed.id ? seed.question : null} editing={hasKey}
      onDone={(saved) => { setEditingKey(false); setHasKey(saved || !!getApiKey()); }} />;
  }

  const article = subject === 'article';
  const suggestions = article ? [
    'Explain the core idea in plain words.',
    'What would an interviewer probe here, and how should I answer?',
    'What are the main trade-offs and failure modes?',
    ...(section ? [`Walk me through the section "${section}".`] : []),
    'Quiz me with three questions, one at a time.',
  ] : [
    'Explain the core idea in plain words.',
    'What problem does this solve, and what did people do before?',
    'What are the main assumptions and weaknesses?',
    `Walk me through page ${page}.`,
    'Quiz me with three questions, one at a time.',
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
      <div style={{ flex: 1, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 12 }}>
        {turns.length === 0 && streaming === null && (
          <>
            <p style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.55, margin: 0 }}>
              {article
                ? <>Ask anything about this article. Claude reads the whole article and names the sections it draws on. You can also select text and choose <b>Ask AI</b>.</>
                : <>Ask anything about this paper. Claude reads the whole PDF and cites pages. You can also select text on a page and choose <b>Ask AI</b>.</>}
            </p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {suggestions.map((s) => (
                <button key={s} className="pr-row" onClick={() => send(s)} style={suggestion}><I.ask size={14} style={{ color: 'var(--ink-3)', flex: 'none', marginTop: 1 }} />{s}</button>
              ))}
            </div>
          </>
        )}
        {turns.map((t, i) => (
          t.role === 'user' ? (
            <div key={i} style={userBubble}>{t.text.length > 400 ? `${t.text.slice(0, 400)}…` : t.text}</div>
          ) : (
            <div key={i} style={answer}>
              <Markdown text={t.text} />
              <button style={{ ...linkBtn, fontSize: 12, padding: '4px 0', color: saved === i ? 'var(--ink-3)' : 'var(--accent)' }} onClick={async () => { await onSaveNote(t.text); setSaved(i); window.setTimeout(() => setSaved(null), 1600); }}>
                {saved === i ? <I.check size={13} /> : <I.note size={13} />}{saved === i ? 'Saved to your notes' : 'Save to my notes'}
              </button>
            </div>
          )
        ))}
        {streaming !== null && (
          <div style={answer}>
            {streaming ? <Markdown text={streaming} /> : (
              <div aria-busy="true" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{article ? 'Reading the article' : 'Reading the paper'}</span>
                {[100, 94, 70].map((w, k) => <div key={k} className="grove-skel" style={{ height: 11, width: `${w}%` }} />)}
              </div>
            )}
          </div>
        )}
        {error && <div role="alert" style={{ fontSize: 13, color: 'var(--tag-beautiful)', lineHeight: 1.5 }}>{error}</div>}
        <div ref={scroll} />
      </div>

      <div className="grove-chrome" style={{ position: 'sticky', bottom: 0, background: 'var(--surface)', borderTop: '1px solid var(--line)', padding: '10px 10px calc(10px + env(safe-area-inset-bottom, 0px))' }}>
        <form onSubmit={(e) => { e.preventDefault(); send(input); }} style={{ display: 'flex', gap: 6, alignItems: 'flex-end' }}>
          <textarea aria-label={article ? 'Ask about this article' : 'Ask about this paper'} value={input} rows={2} placeholder={article ? 'Ask about this article…' : 'Ask about this paper…'}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input); } }}
            style={{ ...fieldStyle, fontSize: 13.5, resize: 'none', lineHeight: 1.4, flex: 1 }} />
          {streaming !== null
            ? <button type="button" style={{ ...secondaryBtn, height: 40, padding: '0 12px', fontSize: 12.5 }} onClick={() => abort.current?.abort()}>Stop</button>
            : <button type="submit" aria-label="Send" title="Send (Enter)" disabled={!input.trim()} style={{ ...primaryBtn, width: 40, height: 40, padding: 0, justifyContent: 'center', opacity: input.trim() ? 1 : 0.45 }}><I.send size={16} /></button>}
        </form>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 6, fontSize: 11.5, color: 'var(--ink-3)' }}>
          <select aria-label="Model" value={model} onChange={(e) => { setModel(e.target.value as AiModel); setModelState(e.target.value as AiModel); }}
            style={{ ...fieldStyle, width: 'auto', padding: '3px 6px', fontSize: 11.5 }}>
            {AI_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>Billed to your key</span>
          <button style={{ ...linkBtn, fontSize: 11.5, padding: '4px 0' }} onClick={() => setEditingKey(true)}>API key</button>
        </div>
      </div>
    </div>
  );
}

function KeySetup({ pending, editing, onDone, subject }: { pending: string | null; editing: boolean; onDone: (saved: boolean) => void; subject: 'paper' | 'article' }) {
  const [key, setKey] = useState('');
  const [model, setModelState] = useState<AiModel>(getModel);
  const valid = /^sk-ant-[\w-]{20,}$/.test(key.trim());
  return (
    <div style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ fontFamily: 'var(--read)', fontSize: 18 }}>Ask Claude about this {subject}</div>
      {pending && <div style={{ ...userBubble, alignSelf: 'stretch' }}>{pending.length > 200 ? `${pending.slice(0, 200)}…` : pending}</div>}
      <p style={{ fontSize: 13.5, color: 'var(--ink-2)', lineHeight: 1.55, margin: 0 }}>
        The AI features use your own Anthropic API key. It is stored only in this browser, and questions go straight from
        here to Anthropic: Grove's server never sees the key or the conversation. Usage is billed to your Anthropic account.
      </p>
      <p style={{ fontSize: 13, color: 'var(--ink-3)', lineHeight: 1.5, margin: 0 }}>
        Create a key at <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer" style={{ color: 'var(--accent)', fontWeight: 600, textDecoration: 'none' }}>console.anthropic.com ↗</a>. {subject === 'article' ? 'A question about a typical article costs a few cents on Opus; follow-ups reuse the cached article and cost less.' : 'A question about a typical 15-page paper costs a few cents on Opus; follow-ups reuse the cached paper and cost less.'}
      </p>
      <form onSubmit={(e) => { e.preventDefault(); if (!valid) return; setApiKey(key); setModel(model); onDone(true); }} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <input type="password" autoComplete="off" aria-label="Anthropic API key" placeholder="sk-ant-…" value={key}
          onChange={(e) => setKey(e.target.value)} style={{ ...fieldStyle, fontSize: 13.5, fontFamily: 'var(--mono)' }} />
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, color: 'var(--ink-2)' }}>
          Model
          <select value={model} onChange={(e) => setModelState(e.target.value as AiModel)} style={{ ...fieldStyle, width: 'auto', padding: '5px 8px', fontSize: 13 }}>
            {AI_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}: {m.note}</option>)}
          </select>
        </label>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button type="submit" disabled={!valid} title={valid ? undefined : 'Paste a key that starts with sk-ant-'} style={{ ...primaryBtn, padding: '10px 18px', opacity: valid ? 1 : 0.5 }}>Save key</button>
          {editing && <button type="button" style={{ ...secondaryBtn, padding: '10px 16px' }} onClick={() => onDone(false)}>Cancel</button>}
          {editing && <button type="button" style={{ ...linkBtn, marginLeft: 'auto', color: 'var(--ink-3)' }} onClick={() => { setApiKey(null); onDone(false); }}><I.trash size={14} />Forget key</button>}
        </div>
      </form>
    </div>
  );
}

const suggestion: CSSProperties = {
  display: 'flex', alignItems: 'flex-start', gap: 8, textAlign: 'left', fontSize: 13, padding: '10px 11px', minHeight: 40, borderRadius: 10, border: '1px solid var(--line)',
  background: 'var(--surface)', color: 'var(--ink)', cursor: 'pointer', lineHeight: 1.4,
};
const userBubble: CSSProperties = {
  alignSelf: 'flex-end', maxWidth: '90%', background: 'var(--surface-2)', borderRadius: 12, padding: '8px 11px',
  fontSize: 13.5, lineHeight: 1.45, whiteSpace: 'pre-wrap',
};
const answer: CSSProperties = { fontSize: 13.5, lineHeight: 1.6, color: 'var(--ink)' };
