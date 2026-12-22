/**
 * Translation for everything that can be read: a card for a selected passage, one line for a looked-up word, the
 * paragraph translations of a paper's text view, and the choice of language and translator they all share.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { I } from './icons';
import { linkBtn } from './ui';
import { Floating, type At } from './papers/Popovers';
import {
  TRANSLATE_LANGUAGES, TranslateError, cleanPassage, enginesFor, googleTranslateUrl, isRtl, languageName, setTranslatePrefs, sourceLanguage, translate,
  useTranslatePrefs, type Engine, type Translation,
} from '../lib/translate';

export interface TranslateAsk extends At { text: string; lang?: string; title?: string; context?: string }

type Shown = { text: string; done?: Translation; error?: TranslateError; share?: number };

/** Translates `text` whenever it or the language changes. `retry` runs it again (straight from the click: the browser may have to download the language). */
function useTranslation(ask: Omit<TranslateAsk, 'x' | 'y'>, to: string, engine: Engine) {
  const key = `${to}|${engine}|${ask.text}|${ask.context ?? ''}`;
  const [state, setState] = useState<Shown & { key: string }>({ key: '', text: '' });
  const [run, setRun] = useState(0);
  useEffect(() => {
    const stop = new AbortController();
    const put = (s: Partial<Shown>) => { if (!stop.signal.aborted) setState((p) => ({ ...(p.key === key ? p : { text: '' }), ...s, key })); };
    translate({ text: ask.text, from: ask.lang, title: ask.title, context: ask.context, to, engine, signal: stop.signal, onText: (text) => put({ text }), onDownload: (share) => put({ share }) })
      .then((done) => put({ text: done.text, done, error: undefined, share: undefined }), (error: TranslateError) => put({ error, share: undefined }));
    return () => stop.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` stands for the request
  }, [key, run]);
  const shown: Shown = state.key === key ? state : { text: '' };
  return { ...shown, retry: () => { setState({ key: '', text: '' }); setRun((n) => n + 1); } };
}

const selectStyle: CSSProperties = { border: '1px solid var(--line-2)', borderRadius: 9, background: 'var(--surface)', color: 'var(--ink)', fontSize: 13, fontWeight: 600, height: 36, padding: '0 8px', minWidth: 0, flex: 1 };

export function LanguageSelect({ style }: { style?: CSSProperties }) {
  const { to } = useTranslatePrefs();
  return (
    <select aria-label="Translate into" value={to} onChange={(e) => setTranslatePrefs({ to: e.target.value })} style={{ ...selectStyle, ...style }}>
      {!to && <option value="">Choose a language</option>}
      {TRANSLATE_LANGUAGES.map(([c, name, native]) => <option key={c} value={c}>{name === native ? name : `${name} · ${native}`}</option>)}
    </select>
  );
}

const ENGINES: [Engine, string][] = [['auto', 'Automatic'], ['device', 'This browser'], ['claude', 'Claude']];
export function EngineSelect({ style }: { style?: CSSProperties }) {
  const { engine } = useTranslatePrefs();
  return (
    <select aria-label="Translated by" value={engine} onChange={(e) => setTranslatePrefs({ engine: e.target.value as Engine })} style={{ ...selectStyle, ...style }}>
      {ENGINES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
    </select>
  );
}

/** What to do when it did not work: choose a language, let the browser download one, add a key, or go elsewhere. */
function Trouble({ error, text, to, onRetry, onAddKey }: { error: TranslateError; text: string; to: string; onRetry: () => void; onAddKey?: () => void }) {
  if (error.problem === 'no-language') return <p style={quiet}>Choose the language you want to read in. Grove remembers it.</p>;
  if (error.problem === 'same') return <p style={quiet}>{error.message} Pick another language above.</p>;
  if (error.problem === 'needs-tap') return (
    <div>
      <p style={quiet}>{error.message} It is a one-time download, and translating then works offline.</p>
      <button style={action} onClick={onRetry}><I.upload size={15} style={{ transform: 'rotate(180deg)' }} />Download and translate</button>
    </div>
  );
  if (error.problem === 'no-engine') return (
    <div>
      <p style={quiet}>
        This browser has no translator for {languageName(to)}. Recent versions of Chrome and Edge have one built in.
        {onAddKey ? ' Claude can also translate, with your own Anthropic key.' : ' Claude can also translate, once you add an Anthropic key in a paper’s Ask AI tab.'}
      </p>
      {onAddKey && <button style={action} onClick={onAddKey}><I.ask size={15} />Use Claude</button>}
      {text && <a style={{ ...action, textDecoration: 'none' }} href={googleTranslateUrl(text, to)} target="_blank" rel="noopener noreferrer" title="Sends this passage to Google">Open in Google Translate ↗</a>}
    </div>
  );
  return <div><p role="alert" style={quiet}>{error.message}</p><button style={action} onClick={onRetry}>Try again</button></div>;
}

/** The translation of a selected passage. */
export function TranslateCard({ ask, phone, onClose, onSave, onLookup, onAddKey }: {
  ask: TranslateAsk; phone: boolean; onClose: () => void;
  /** Keep the passage as a highlight with the translation as its note. */
  onSave?: (translation: string) => void;
  /** A word or short phrase: its dictionary entries. */
  onLookup?: () => void;
  onAddKey?: () => void;
}) {
  const { to, engine } = useTranslatePrefs();
  const t = useTranslation(ask, to, engine);
  const [copied, setCopied] = useState(false);
  const [both, setBoth] = useState(false);
  const from = sourceLanguage(cleanPassage(ask.text), ask.lang);
  useEffect(() => {
    let live = true;
    // The choice of translator shows only where there is one.
    enginesFor(from, to).then((e) => { if (live) setBoth(e.device !== 'unavailable' && e.claude); });
    return () => { live = false; };
  }, [from, to]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const short = ask.text.length <= 60;
  return (
    <Floating at={ask} width={420} label="Translation" phone={phone} onClose={onClose}>
      <div className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 10 }}>
        <I.translate size={17} style={{ color: 'var(--ink-3)', flex: 'none', margin: '0 2px' }} />
        <LanguageSelect />
        {both && <EngineSelect style={{ flex: '0 0 112px' }} />}
        <button aria-label="Close" onClick={onClose} style={{ width: 36, height: 36, border: 'none', borderRadius: 9, background: 'transparent', color: 'var(--ink-2)', display: 'grid', placeItems: 'center', padding: 0, flex: 'none' }}><I.close size={16} /></button>
      </div>
      <div style={{ padding: '0 6px' }}>
        <div lang={from} style={{ fontFamily: 'var(--read)', fontSize: 13.5, lineHeight: 1.45, color: 'var(--ink-2)', maxHeight: 82, overflowY: 'auto', borderLeft: '3px solid var(--line-2)', paddingLeft: 10, marginBottom: 10 }}>{cleanPassage(ask.text)}</div>
        {t.error ? <Trouble error={t.error} text={ask.text} to={to} onRetry={t.retry} onAddKey={onAddKey} />
          : t.text ? <div lang={to} dir={isRtl(to) ? 'rtl' : undefined} aria-live="polite" style={{ fontFamily: 'var(--read)', fontSize: short ? 20 : 16, lineHeight: 1.55, color: 'var(--ink)', maxHeight: '38vh', overflowY: 'auto', whiteSpace: 'pre-wrap' }}>{t.text}</div>
            : <Waiting share={t.share} to={to} />}
      </div>
      <div className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: 2, borderTop: '1px solid var(--line)', marginTop: 10, paddingTop: 6, minHeight: 40 }}>
        {t.done && <button style={foot} onClick={() => { void navigator.clipboard?.writeText(t.text).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); }, () => undefined); }}><I.check size={14} style={{ display: copied ? undefined : 'none' }} />{copied ? 'Copied' : 'Copy'}</button>}
        {t.done && onSave && <button style={foot} onClick={() => onSave(t.text)}><I.note size={14} />Save as note</button>}
        {onLookup && <button style={foot} onClick={onLookup}><I.search size={14} />Look up</button>}
        <span style={{ marginLeft: 'auto', fontSize: 11.5, color: 'var(--ink-3)', paddingRight: 6, textAlign: 'right' }}>
          {t.done ? (t.done.by === 'device' ? 'Translated on this device' : 'Translated by Claude') : ''}
        </span>
      </div>
    </Floating>
  );
}

function Waiting({ share, to }: { share?: number; to: string }) {
  if (share !== undefined && share < 1) return (
    <div role="status" style={quiet}>Downloading {languageName(to)}, {Math.round(share * 100)}%
      <div style={{ height: 4, borderRadius: 2, background: 'var(--line)', marginTop: 8, overflow: 'hidden' }}><div style={{ height: '100%', width: `${share * 100}%`, background: 'var(--accent)' }} /></div>
    </div>
  );
  return <div role="status" aria-label="Translating" style={{ display: 'flex', flexDirection: 'column', gap: 9, padding: '4px 0 8px' }}>{[100, 72].map((w) => <div key={w} className="grove-skel" style={{ height: 11, width: `${w}%`, borderRadius: 5, background: 'var(--line)', animation: 'groveShimmer 1.6s infinite' }} />)}</div>;
}

/**
 * The looked-up word in the reader's language, above the dictionaries. It comes by itself only when the browser has the
 * language already: a download, or a request on the reader's own Claude key, waits for a tap.
 */
export function WordTranslation({ term, lang }: { term: string; lang?: string }) {
  const { to, engine } = useTranslatePrefs();
  const from = sourceLanguage(term, lang), key = `${from}|${to}|${engine}`;
  const [can, setCan] = useState<{ key: string; how: 'now' | 'download' | 'claude' | 'no' } | null>(null);
  const [asked, setAsked] = useState('');
  useEffect(() => {
    if (!to || from === to) return;
    let live = true;
    enginesFor(from, to).then((e) => {
      const how = engine === 'claude' && e.claude ? 'claude' : e.device === 'available' ? 'now' : e.device !== 'unavailable' ? 'download' : e.claude ? 'claude' : 'no';
      if (live) setCan({ key, how });
    });
    return () => { live = false; };
  }, [key, from, to, engine]);
  const how = can?.key === key ? can.how : 'no';
  if (!to || from === to || how === 'no') return null;
  return (
    <section style={{ borderTop: '1px solid var(--line)', padding: '10px 0 8px' }}>
      <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)', marginBottom: 4 }}>In {languageName(to)}</div>
      {how === 'now' || asked === `${key}|${term}` ? <Word term={term} lang={lang} />
        : <button style={{ ...linkBtn, fontSize: 13, minHeight: 32 }} onClick={() => setAsked(`${key}|${term}`)}>{how === 'download' ? `Download ${languageName(to)} and translate` : 'Translate with Claude'}</button>}
    </section>
  );
}
function Word({ term, lang }: { term: string; lang?: string }) {
  const { to, engine } = useTranslatePrefs();
  const t = useTranslation({ text: term, lang }, to, engine);
  if (t.error) return <button style={{ ...linkBtn, fontSize: 13, minHeight: 32 }} onClick={t.retry}>{t.error.message} Try again</button>;
  return t.text ? <div lang={to} dir={isRtl(to) ? 'rtl' : undefined} style={{ fontFamily: 'var(--read)', fontSize: 18, lineHeight: 1.4 }}>{t.text}</div> : <Waiting share={t.share} to={to} />;
}

/** A paragraph's translation in the text view. Marked as interface text, so highlights, search and listening pass over it. */
export function InTextSlot({ id, slot, to, onRetry, onAddKey, style }: { id: string; slot?: { text?: string; error?: TranslateError }; to: string; onRetry: () => void; onAddKey?: () => void; style?: CSSProperties }) {
  if (!slot) return <div data-tr={id} aria-hidden />;
  if (slot.error) return <div data-tr={id} data-popover className="grove-chrome" style={{ fontFamily: 'var(--ui)', textAlign: 'left', border: '1px solid var(--line-2)', borderRadius: 10, padding: '10px 12px 4px', margin: '0 0 1.1em' }}><Trouble error={slot.error} text="" to={to} onRetry={onRetry} onAddKey={onAddKey} /></div>;
  return (
    <div data-tr={id} className="grove-chrome" lang={to} dir={isRtl(to) ? 'rtl' : undefined}
      style={{ margin: '0 0 1.1em', paddingInlineStart: 12, borderInlineStart: '2px solid var(--accent)', color: 'var(--ink-2)', fontSize: '0.94em', textIndent: 0, animation: 'groveFadeIn .25s both', ...style, userSelect: 'none', WebkitUserSelect: 'none' }}>{slot.text}</div>
  );
}

const quiet: CSSProperties = { fontSize: 13.5, lineHeight: 1.5, color: 'var(--ink-2)', margin: '0 0 8px' };
const action: CSSProperties = { ...linkBtn, minHeight: 38, marginRight: 16, fontSize: 13.5 };
const foot: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 6, border: 'none', background: 'transparent', color: 'var(--accent)', fontSize: 12.5, fontWeight: 600, borderRadius: 8, padding: '0 9px', minHeight: 36, whiteSpace: 'nowrap' };
