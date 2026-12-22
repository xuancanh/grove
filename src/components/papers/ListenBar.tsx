/**
 * The listening bar: play, step by sentence, speed and voice, and a note spoken (or typed) about the sentence being
 * read, which lands on that sentence as a highlight.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { I } from '../icons';
import { fieldStyle, primaryBtn } from '../ui';
import { RATES, bestVoice, type useListen } from './useListen';

interface Heard { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }
interface Recogniser { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; abort(): void; onresult: ((e: Heard) => void) | null; onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null }
/** Speech to text, where the browser has it (Chrome, Edge, Safari). */
const recogniser = (): (new () => Recogniser) | undefined => {
  const w = window as unknown as Record<string, (new () => Recogniser) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

export function ListenBar({ listen, phone, following, onFollow, onNote }: {
  listen: ReturnType<typeof useListen>; phone: boolean; following: boolean; onFollow: () => void;
  onNote: (page: number, sentence: string, note: string) => Promise<void>;
}) {
  const { playing, line, prefs, voices } = listen;
  const [note, setNote] = useState<{ page: number; sentence: string; resume: boolean } | null>(null);
  const [pick, setPick] = useState(false);
  const size = phone ? 42 : 36;
  const btn: CSSProperties = { width: size, height: size, border: 'none', borderRadius: 9, background: 'transparent', color: 'var(--ink-2)', display: 'grid', placeItems: 'center', padding: 0, flex: 'none' };
  const voice = voices.find((v) => v.voiceURI === prefs.voice) ?? bestVoice(voices);
  if (note) {
    return <VoiceNote sentence={note.sentence} phone={phone}
      onCancel={() => { setNote(null); if (note.resume) void listen.again(); }}
      onSave={async (text) => { await onNote(note.page, note.sentence, text); setNote(null); if (note.resume) void listen.again(); }} />;
  }
  return (
    <div data-popover role="toolbar" aria-label="Listening" className="pr-float grove-chrome">
      <button className="pr-icon" aria-label="Previous sentence" title="Previous sentence" onClick={() => listen.skip(-1)} style={btn}><I.back size={17} /></button>
      <button aria-label={playing ? 'Pause' : 'Play'} title={playing ? 'Pause' : 'Play'} onClick={() => (playing ? listen.stop() : void listen.again())}
        style={{ ...btn, borderRadius: size, background: 'var(--accent)', color: 'var(--accent-ink)' }}>{playing ? <I.pause size={17} sw={2.4} /> : <I.play size={17} fill="currentColor" />}</button>
      <button className="pr-icon" aria-label="Next sentence" title="Next sentence" onClick={() => listen.skip(1)} style={btn}><I.chevron size={17} /></button>
      <i className="pr-float-sep" />
      <button className="pr-icon" aria-label={`Speed ${prefs.rate} times`} title="Speed" onClick={() => { listen.setPref({ rate: RATES[(RATES.indexOf(prefs.rate) + 1) % RATES.length] }); if (playing) void listen.again(); }}
        style={{ ...btn, width: 48, fontSize: 13, fontWeight: 650, fontVariantNumeric: 'tabular-nums' }}>{prefs.rate}×</button>
      {voices.length > 1 && (
        <span style={{ position: 'relative', display: 'inline-flex' }}>
          <button className="pr-icon" aria-label="Voice" title={voice ? `Voice: ${voice.name}` : 'Voice'} aria-expanded={pick} onClick={() => setPick(!pick)} style={btn}><I.settings size={17} /></button>
          {pick && (
            <div className="grove-scroll" role="listbox" aria-label="Voice" style={{ position: 'absolute', bottom: 'calc(100% + 12px)', left: '50%', transform: 'translateX(-50%)', width: 260, maxHeight: 280, overflowY: 'auto', background: 'var(--surface)', border: '1px solid var(--line-2)', borderRadius: 12, padding: 6, boxShadow: '0 16px 40px -14px rgba(0,0,0,0.45)' }}>
              {[...voices].sort((a, b) => Number(b.localService) - Number(a.localService) || a.name.localeCompare(b.name)).map((v) => (
                <button key={v.voiceURI} role="option" aria-selected={v === voice} className="pr-row" onClick={() => { listen.setPref({ voice: v.voiceURI }); setPick(false); if (playing) void listen.again(); }}
                  style={{ display: 'block', width: '100%', textAlign: 'left', border: 'none', background: v === voice ? 'var(--surface-2)' : 'transparent', borderRadius: 8, padding: '8px 10px', fontSize: 13, color: 'var(--ink)' }}>
                  {v.name}{!v.localService && <span style={{ display: 'block', fontSize: 11.5, color: 'var(--ink-3)' }}>Online: sends the text to {/google/i.test(v.name) ? 'Google' : /microsoft/i.test(v.name) ? 'Microsoft' : 'its maker'}</span>}
                </button>
              ))}
            </div>
          )}
        </span>
      )}
      {!following && <button onClick={onFollow} title="Go back to the sentence being read" style={{ ...btn, width: 'auto', padding: '0 10px', fontSize: 12.5, fontWeight: 600, color: 'var(--accent)' }}>Follow</button>}
      <i className="pr-float-sep" />
      <button className="pr-icon" disabled={!line} aria-label="Add a note to this sentence" title="Speak or type a note on this sentence" onClick={() => { if (line) { setNote({ page: line.page, sentence: line.text, resume: playing }); listen.stop(); } }}
        style={{ ...btn, width: 'auto', padding: '0 10px', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600 }}><I.mic size={17} />{!phone && 'Note'}</button>
      <button className="pr-icon" aria-label="Stop listening" title="Stop listening (Esc)" onClick={listen.close} style={btn}><I.close size={16} /></button>
    </div>
  );
}

function VoiceNote({ sentence, phone, onCancel, onSave }: { sentence: string; phone: boolean; onCancel: () => void; onSave: (text: string) => Promise<void> }) {
  const [text, setText] = useState('');
  const [hearing, setHearing] = useState(false);
  const [said, setSaid] = useState('');
  const rec = useRef<Recogniser | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const [can] = useState(() => !!recogniser());
  useEffect(() => () => rec.current?.abort(), []);
  useEffect(() => { if (!can) area.current?.focus(); }, [can]);
  const start = () => {
    const R = recogniser();
    if (!R) return;
    const r = new R();
    const base = text.trim();
    r.lang = navigator.language || 'en-GB';
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => { const heard = Array.from(e.results, (x) => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim(); setText([base, heard].filter(Boolean).join(' ')); };
    r.onerror = (e) => { setSaid(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? 'The microphone is blocked for this site. You can type instead.' : e.error === 'no-speech' ? 'Nothing was heard. Try again, or type.' : e.error === 'aborted' ? '' : 'Speech could not be turned into text. You can type instead.'); };
    r.onend = () => { setHearing(false); rec.current = null; };
    rec.current = r;
    setSaid('');
    try { r.start(); setHearing(true); } catch { setSaid('The microphone could not be started. You can type instead.'); }
  };
  const save = () => { rec.current?.abort(); if (text.trim()) void onSave(text.trim()); };
  return (
    <div data-popover role="dialog" aria-label="Note on this sentence" className="pr-float" style={{ display: 'block', width: phone ? 'calc(100vw - 24px)' : 460, padding: 12, whiteSpace: 'normal' }}>
      <blockquote style={{ fontFamily: 'var(--read)', fontSize: 14, lineHeight: 1.42, color: 'var(--ink-2)', margin: '0 0 8px', padding: '0 0 0 10px', borderLeft: '3px solid var(--tag-idea)', maxHeight: 62, overflow: 'hidden' }}>{sentence}</blockquote>
      <textarea ref={area} aria-label="Note" value={text} rows={3} placeholder={can ? 'Press Speak and say your note, or type it' : 'Your note on this sentence'} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Escape') { e.stopPropagation(); onCancel(); } if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save(); }}
        style={{ ...fieldStyle, fontSize: phone ? 16 : 14, resize: 'none', lineHeight: 1.45 }} />
      <div className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8 }}>
        {can && <button aria-pressed={hearing} onClick={() => (hearing ? rec.current?.stop() : start())} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 36, padding: '0 13px', border: 'none', borderRadius: 9, background: hearing ? '#c4352b' : 'var(--surface-2)', color: hearing ? '#fff' : 'var(--ink)', fontSize: 13, fontWeight: 600 }}><I.mic size={16} />{hearing ? 'Stop' : 'Speak'}</button>}
        <button onClick={onCancel} style={{ marginLeft: 'auto', height: 36, padding: '0 12px', border: 'none', background: 'transparent', color: 'var(--ink-2)', fontSize: 13, fontWeight: 600 }}>Cancel</button>
        <button onClick={save} disabled={!text.trim()} style={{ ...primaryBtn, padding: '9px 16px', fontSize: 13, opacity: text.trim() ? 1 : 0.5 }}>Save note</button>
      </div>
      <div role="status" style={{ fontSize: 11.5, lineHeight: 1.45, color: 'var(--ink-3)', marginTop: 8 }}>
        {said || (can ? 'Your browser turns speech into text, and may send the recording to its maker (Google, Microsoft or Apple) to do it. Grove keeps only the words, on this device.' : 'This browser cannot turn speech into text, so type the note.')}
      </div>
    </div>
  );
}
