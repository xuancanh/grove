/**
 * Reading a paper aloud with the browser's own voices, a sentence at a time, from any sentence. The reflowed text is
 * what is read, so page headers, footnotes, captions and code are passed over, and it stops at the references.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { OPS, type PDFDocumentProxy } from 'pdfjs-dist';
import { documentBodySize, reflowPage, type Block } from '../../lib/papers/reflow';
import { breaths, sentences, spoken } from '../../lib/papers/sentences';

/** A sentence being read; `tail` is the part of it that runs on to the next page. */
export interface Line { page: number; text: string; tail?: string }
interface PageLines { lines: string[]; end: boolean }

export const canSpeak = () => typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
export const RATES = [0.8, 1, 1.2, 1.5, 1.8];
const PREF = 'grove.papers.listen';
const loadPref = (): { rate: number; voice: string } => { try { const p = JSON.parse(localStorage.getItem(PREF) ?? '{}'); return { rate: RATES.includes(p.rate) ? p.rate : 1, voice: typeof p.voice === 'string' ? p.voice : '' }; } catch { return { rate: 1, voice: '' }; } };

const REFS = /^\s*(?:[\dIVX]+\.?\s*)?(?:references|bibliography|literature cited|works cited)\s*$/i;
const bare = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** What is read from a page's blocks: headings and prose, up to the references. */
export function readable(blocks: Pick<Block, 'type' | 'text' | 'level'>[]): PageLines {
  const lines: string[] = [];
  for (const b of blocks) {
    if (b.type === 'h') { if (REFS.test(b.text)) return { lines, end: true }; if (b.text.trim()) lines.push(b.text.trim()); }
    if (b.type === 'p') lines.push(...sentences(b.text).filter((s) => /\p{L}{2}/u.test(spoken(s))));
  }
  return { lines, end: false };
}

export function useListen({ doc, title, onError }: { doc: PDFDocumentProxy | null; title: string; onError: (message: string) => void }) {
  const [on, setOn] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [line, setLine] = useState<Line | null>(null);
  const [prefs, setPrefs] = useState(loadPref);
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const cache = useRef<{ doc: PDFDocumentProxy; body: Promise<number | undefined>; pages: Map<number, Promise<PageLines>> } | null>(null);
  const at = useRef<{ page: number; i: number }>({ page: 1, i: 0 });
  /** Goes up whenever what is being said is replaced, so the old voice's late events are ignored. */
  const turn = useRef(0);
  const cur = useRef({ doc, prefs, voices, onError });
  useEffect(() => { cur.current = { doc, prefs, voices, onError }; });

  useEffect(() => {
    if (!canSpeak()) return;
    const read = () => setVoices(speechSynthesis.getVoices().filter((v) => /^en/i.test(v.lang)));
    read();
    speechSynthesis.addEventListener?.('voiceschanged', read);
    return () => speechSynthesis.removeEventListener?.('voiceschanged', read);
  }, []);

  const raw = useCallback((n: number): Promise<PageLines> => {
    const d = cur.current.doc;
    if (!d || n < 1 || n > d.numPages) return Promise.resolve({ lines: [], end: true });
    if (cache.current?.doc !== d) cache.current = { doc: d, body: documentBodySize(d as never).catch(() => undefined), pages: new Map() };
    const c = cache.current;
    let p = c.pages.get(n);
    if (!p) {
      p = (async () => readable(await reflowPage(await d.getPage(n) as never, OPS, { body: await c.body })))().catch(() => ({ lines: [], end: false }));
      c.pages.set(n, p);
    }
    return p;
  }, []);

  /** A page's sentences; one that runs over the page break belongs to the page it starts on. */
  const linesOf = useCallback(async (n: number): Promise<{ lines: Line[]; end: boolean }> => {
    const [prev, here, next] = await Promise.all([n > 1 ? raw(n - 1) : null, raw(n), raw(n + 1)]);
    const runsOn = (a: PageLines | null, b: PageLines) => !!a && !a.end && a.lines.length > 0 && b.lines.length > 0 && !/[.!?:]["'”’)\]]*$/.test(a.lines[a.lines.length - 1]) && /^[\p{Ll}(]/u.test(b.lines[0]);
    const lines: Line[] = here.lines.map((text) => ({ page: n, text }));
    if (runsOn(here, next)) lines[lines.length - 1].tail = next.lines[0];
    if (runsOn(prev, here)) lines.shift();
    return { lines, end: here.end };
  }, [raw]);

  const stop = useCallback(() => {
    turn.current++;
    if (canSpeak()) speechSynthesis.cancel();
    setPlaying(false);
  }, []);
  const close = useCallback(() => { stop(); setOn(false); setLine(null); }, [stop]);

  /** Finds the sentence at a place, going on (or back) over page breaks; null past the end. */
  const settle = useCallback(async (page: number, i: number): Promise<{ page: number; i: number; line: Line } | null> => {
    const pages = cur.current.doc?.numPages ?? 0;
    for (let guard = 0; page >= 1 && page <= pages && guard < 400; guard++) {
      const { lines, end } = await linesOf(page);
      if (i < 0) { page--; if (page < 1) return settleFirst(); i = (await linesOf(page)).lines.length - 1; if (i < 0) continue; }
      else if (i < lines.length) return { page, i, line: lines[i] };
      else if (end) return null;
      else { i -= lines.length; page++; if (i < 0) i = 0; }
    }
    return null;
    async function settleFirst() { const l = (await linesOf(1)).lines[0]; return l ? { page: 1, i: 0, line: l } : null; }
  }, [linesOf]);

  const play = useCallback(async (page: number, i: number) => {
    if (!canSpeak()) return;
    const mine = ++turn.current;
    speechSynthesis.cancel();
    setOn(true); setPlaying(true);
    let said = false;
    for (let spot = await settle(page, i); mine === turn.current; spot = await settle(spot.page, spot.i + 1)) {
      if (mine !== turn.current) return;
      if (!spot) {
        setPlaying(false);
        if (!said) cur.current.onError('There is no text to read aloud from here. The page may be a scan, or part of the references.');
        return;
      }
      at.current = { page: spot.page, i: spot.i };
      setLine(spot.line);
      said = true;
      const ok = await say(`${spot.line.text}${spot.line.tail ? ` ${spot.line.tail}` : ''}`, mine);
      if (mine !== turn.current) return;
      if (!ok) { setPlaying(false); cur.current.onError('The voice stopped. Your browser may have no voice for English; try another in the listening bar.'); return; }
    }

    async function say(text: string, id: number): Promise<boolean> {
      for (const part of breaths(spoken(text))) {
        if (id !== turn.current) return true;
        const ok = await new Promise<boolean>((done) => {
          const { prefs: p, voices: vs } = cur.current;
          const u = new SpeechSynthesisUtterance(part);
          const v = vs.find((x) => x.voiceURI === p.voice) ?? bestVoice(vs);
          if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-GB';
          u.rate = p.rate;
          let begun = false;
          // Some browsers never say so when they have no voice: give up if nothing starts.
          const quiet = window.setTimeout(() => { if (!begun) done(id !== turn.current); }, 8000);
          const end = (r: boolean) => { window.clearTimeout(quiet); done(r); };
          u.onstart = () => { begun = true; };
          u.onend = () => end(true);
          u.onerror = (e) => end(e.error === 'canceled' || e.error === 'interrupted');
          speechSynthesis.speak(u);
        });
        if (!ok) return false;
      }
      return true;
    }
  }, [settle]);

  const again = useCallback(() => play(at.current.page, at.current.i), [play]);
  const skip = useCallback((d: number) => {
    const { page, i } = at.current;
    void play(page, i + d);
  }, [play]);
  /** From a sentence (or a piece of one) on a page; from the top of the page when it is not found. */
  const from = useCallback(async (page: number, text?: string) => {
    const mine = ++turn.current;
    const want = bare(text ?? '');
    let spot = { page, i: 0 };
    if (want) {
      for (const n of [page, page - 1, page + 1]) {
        if (n < 1) continue;
        const { lines } = await linesOf(n);
        const i = lines.findIndex((l) => { const b = bare(l.text + (l.tail ?? '')); return b.includes(want.slice(0, 60)) || (b.length > 12 && want.includes(b.slice(0, 60))); });
        if (i >= 0) { spot = { page: n, i }; break; }
      }
    }
    if (mine === turn.current) await play(spot.page, spot.i);
  }, [linesOf, play]);

  const setPref = useCallback((p: Partial<{ rate: number; voice: string }>) => {
    const next = { ...cur.current.prefs, ...p };
    cur.current = { ...cur.current, prefs: next };
    setPrefs(next);
    try { localStorage.setItem(PREF, JSON.stringify(next)); } catch { /* storage blocked */ }
  }, []);

  // Leaving the paper, or opening another copy of it, ends the reading.
  useEffect(() => () => { turn.current++; if (canSpeak()) speechSynthesis.cancel(); }, [doc]);
  useEffect(() => {
    if (!on || !('mediaSession' in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title, artist: 'Grove' });
    return () => { navigator.mediaSession.metadata = null; };
  }, [on, title]);

  return useMemo(() => ({ on, playing, line, prefs, voices, linesOf, from, again, stop, skip, close, setPref }), [on, playing, line, prefs, voices, linesOf, from, again, stop, skip, close, setPref]);
}

/** A voice on the device first (nothing is sent away, and it works offline), British or the browser's own choice. */
export const bestVoice = (vs: SpeechSynthesisVoice[]) => {
  const near = vs.filter((v) => v.localService);
  const pool = near.length ? near : vs;
  return pool.find((v) => v.default) ?? pool.find((v) => /enhanced|premium|natural/i.test(v.name)) ?? pool.find((v) => /GB/.test(v.lang)) ?? pool[0];
};
