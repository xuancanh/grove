/**
 * Translating what is being read, into one language the reader picks once for papers, articles and books.
 *
 * Two translators:
 * - the browser's own (the Translator API: Chrome and Edge), which runs on the device: free, private, works offline
 *   once the language has been downloaded;
 * - Claude, with the reader's own Anthropic key (the one Ask AI uses), which knows the paper and its terms.
 * "auto" uses the browser's when it can do the pair of languages, and Claude otherwise. Nothing is sent to Grove.
 *
 * Translations are kept on this device, so reading a page again costs nothing.
 */
import { useSyncExternalStore } from 'react';
import Dexie, { type Table } from 'dexie';
import { DICT_LANGUAGES, guessLanguage } from './dictionaries';
import { isUnnamed } from './papers/trace';

/** [code, English name, the language's own name]. Codes are the ones the browser's translator takes. */
export const TRANSLATE_LANGUAGES: [string, string, string][] = [
  ...DICT_LANGUAGES.filter(([c]) => c !== 'zh'),
  ['zh', 'Chinese (Simplified)', '简体中文'], ['zh-Hant', 'Chinese (Traditional)', '繁體中文'],
  ['ar', 'Arabic', 'العربية'], ['bn', 'Bengali', 'বাংলা'], ['bg', 'Bulgarian', 'Български'], ['da', 'Danish', 'Dansk'],
  ['he', 'Hebrew', 'עברית'], ['hi', 'Hindi', 'हिन्दी'], ['no', 'Norwegian', 'Norsk'], ['ro', 'Romanian', 'Română'],
  ['th', 'Thai', 'ไทย'], ['uk', 'Ukrainian', 'Українська'],
].sort((a, b) => a[1].localeCompare(b[1])) as [string, string, string][];
const NAMES = new Map(TRANSLATE_LANGUAGES.map(([c, name]) => [c, name]));
export const languageName = (code: string) => NAMES.get(code) ?? code;
export const isRtl = (code: string) => code === 'ar' || code === 'he';

/** A browser language ("vi-VN", "zh-TW", "nb") as one of ours, or undefined. */
export function toLanguage(tag: string): string | undefined {
  const t = tag.toLowerCase();
  if (/^zh\b/.test(t)) return /hant|-(?:tw|hk|mo)\b/.test(t) ? 'zh-Hant' : 'zh';
  const base = t.split(/[-_]/)[0];
  const code = ({ iw: 'he', nb: 'no', nn: 'no', in: 'id' } as Record<string, string>)[base] ?? base;
  return NAMES.has(code) ? code : undefined;
}

// ── the reader's choice ──
export type Engine = 'auto' | 'device' | 'claude';
/** `to` is empty until a language is chosen; `inText` shows a translation under each paragraph of a paper's text view. */
export interface TranslatePrefs { to: string; engine: Engine; inText: boolean }
const KEY = 'grove.translate';

/** The first of the browser's languages that is not English (what most papers and books here are in). */
export const firstGuess = (tags: readonly string[]) => tags.map(toLanguage).find((c) => c && c !== 'en') ?? '';

function read(): TranslatePrefs {
  const none = { to: firstGuess(typeof navigator === 'undefined' ? [] : navigator.languages ?? []), engine: 'auto' as Engine, inText: false };
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<TranslatePrefs> | null;
    if (!p) return none;
    return {
      to: typeof p.to === 'string' && NAMES.has(p.to) ? p.to : none.to,
      engine: p.engine === 'device' || p.engine === 'claude' ? p.engine : 'auto',
      inText: p.inText === true,
    };
  } catch { return none; }
}
let current: TranslatePrefs | null = null;
const listeners = new Set<() => void>();
export const translatePrefs = () => (current ??= read());
export function setTranslatePrefs(p: Partial<TranslatePrefs>) {
  current = { ...translatePrefs(), ...p };
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* storage blocked: kept for this visit */ }
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { current = null; cb(); } };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(cb); window.removeEventListener('storage', onStorage); };
}
export const useTranslatePrefs = () => useSyncExternalStore(subscribe, translatePrefs, translatePrefs);

// ── the text ──
/** A passage as it should be translated: lines of a PDF joined, words cut at a line's end put back together. */
export const cleanPassage = (text: string) => text
  // "applica-\ntion", "applica- tion"; but "pre- and post-" keeps its hyphen.
  .replace(/(\p{Ll})[-\u00ad\u2010]\s+(?!(?:and|or|to|und|oder|et|ou|y|o)\b)(\p{Ll})/gu, '$1$2')
  .replace(/\s+/g, ' ').trim();

/** Worth translating: it has words, not only numbers, symbols or a lone link. */
export const hasWords = (text: string) => (text.replace(/https?:\S+|\S+@\S+/g, '').match(/\p{L}{3,}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/gu) ?? []).length >= 1;

/** The language of a passage: guessed from its words when there are enough, else the book's or paper's. */
export const sourceLanguage = (text: string, lang?: string) => (text.length >= 80 ? guessLanguage(text) : undefined) ?? (lang ? toLanguage(lang) ?? lang : undefined) ?? guessLanguage(text) ?? 'en';

// ── the browser's translator ──
type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';
interface DeviceTranslator { translate(text: string, o?: { signal?: AbortSignal }): Promise<string>; destroy?(): void }
interface TranslatorApi {
  availability(o: { sourceLanguage: string; targetLanguage: string }): Promise<Availability>;
  create(o: { sourceLanguage: string; targetLanguage: string; monitor?: (m: EventTarget) => void }): Promise<DeviceTranslator>;
}
const api = () => (globalThis as { Translator?: TranslatorApi }).Translator;

export async function deviceState(from: string, to: string): Promise<Availability> {
  try { return (await api()?.availability({ sourceLanguage: from, targetLanguage: to })) ?? 'unavailable'; } catch { return 'unavailable'; }
}
const made = new Map<string, Promise<DeviceTranslator>>();
const watching = new Map<string, Set<(share: number) => void>>();
/**
 * The translator for a pair, made once. The first time a language is used the browser downloads it, which it allows
 * only just after a click or key press.
 */
function deviceTranslator(from: string, to: string, onDownload?: (share: number) => void): Promise<DeviceTranslator> {
  const pair = `${from}|${to}`;
  if (!watching.has(pair)) watching.set(pair, new Set());
  if (onDownload) watching.get(pair)!.add(onDownload);
  let p = made.get(pair);
  if (!p) {
    p = api()!.create({
      sourceLanguage: from, targetLanguage: to,
      monitor: (m) => m.addEventListener('downloadprogress', (e) => watching.get(pair)?.forEach((f) => f((e as ProgressEvent).loaded))),
    });
    made.set(pair, p);
    p.catch(() => made.delete(pair));
  }
  return p.finally(() => { if (onDownload) watching.get(pair)?.delete(onDownload); });
}

// ── kept translations ──
interface Kept { id: string; text: string; at: number }
class TranslationDb extends Dexie {
  kept!: Table<Kept, string>;
  constructor() { super('grove-translations'); this.version(1).stores({ kept: 'id, at' }); }
}
let db: TranslationDb | null = null;
const store = () => (typeof indexedDB === 'undefined' ? null : (db ??= new TranslationDb()));
const MAX_KEPT = 6000;
const memory = new Map<string, string>();
/** Two 32-bit hashes and the length: short, and a clash is not a practical worry. */
export function textKey(s: string) {
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b, 33) + c) | 0; }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}${s.length.toString(36)}`;
}
async function recall(id: string) {
  if (memory.has(id)) return memory.get(id)!;
  const row = await store()?.kept.get(id).catch(() => undefined);
  if (row) memory.set(id, row.text);
  return row?.text;
}
function keep(id: string, text: string) {
  memory.set(id, text);
  const t = store()?.kept;
  if (!t) return;
  void (async () => {
    await t.put({ id, text, at: Date.now() });
    // The oldest go once there are many; checked now and then, not on every paragraph.
    if (Math.random() < 0.02) { const over = (await t.count()) - MAX_KEPT; if (over > 0) await t.orderBy('at').limit(over).delete(); }
  })().catch(() => undefined);
}

// ── translating ──
export type Problem = 'no-language' | 'same' | 'no-engine' | 'needs-tap' | 'failed' | 'stopped';
export class TranslateError extends Error {
  problem: Problem;
  constructor(problem: Problem, message: string) { super(message); this.problem = problem; }
}
export interface TranslateRequest {
  text: string;
  /** The book's or paper's language, when known. */
  from?: string;
  to: string;
  engine: Engine;
  /** What is being read, and the sentence around a word or phrase: Claude picks the right sense from them. */
  title?: string;
  context?: string;
  signal?: AbortSignal;
  onText?: (soFar: string) => void;
  onDownload?: (share: number) => void;
}
export interface Translation { text: string; from: string; by: 'device' | 'claude' }

const hasKey = () => { try { return !!localStorage.getItem('grove.papers.anthropicKey'); } catch { return false; } };

/** Which translators can do a pair of languages here. */
export async function enginesFor(from: string, to: string): Promise<{ device: Availability; claude: boolean }> {
  return { device: from === to ? 'unavailable' : await deviceState(from, to), claude: hasKey() };
}

export async function translate(req: TranslateRequest): Promise<Translation> {
  const text = cleanPassage(req.text);
  if (!req.to) throw new TranslateError('no-language', 'Choose a language to translate into.');
  const from = sourceLanguage(text, req.from);
  if (from === req.to) throw new TranslateError('same', `This is already in ${languageName(req.to)}.`);
  const can = await enginesFor(from, req.to);
  const device = can.device !== 'unavailable';
  const by = req.engine === 'claude' && can.claude ? 'claude' : device ? 'device' : can.claude ? 'claude' : null;
  if (!by) throw new TranslateError('no-engine', 'This browser cannot translate this by itself.');
  // A word is translated for its sentence, so the sentence is part of what is kept.
  const id = `${by}|${from}|${req.to}|${textKey(by === 'claude' ? `${text}\n${req.context ?? ''}` : text)}`;
  const known = await recall(id);
  if (known) return { text: known, from, by };
  const stopped = () => new TranslateError('stopped', 'Stopped.');
  if (req.signal?.aborted) throw stopped();
  let out: string;
  if (by === 'device') {
    try {
      const t = await deviceTranslator(from, req.to, req.onDownload);
      if (req.signal?.aborted) throw stopped();
      // Glyphs the PDF gives no name trip the translator and mean nothing to it.
      out = await t.translate([...text].filter((c) => !isUnnamed(c)).join(''), { signal: req.signal });
    } catch (e) {
      if (e instanceof TranslateError) throw e;
      if (req.signal?.aborted) throw stopped();
      if ((e as DOMException)?.name === 'NotAllowedError') throw new TranslateError('needs-tap', `The browser has to download ${languageName(req.to)} first.`);
      throw new TranslateError('failed', 'The browser could not translate this. Try again.');
    }
  } else {
    const { claudeTranslate } = await import('./papers/ai');
    try {
      out = await claudeTranslate({ text, from: languageName(from), to: languageName(req.to), title: req.title, context: req.context, signal: req.signal, onText: req.onText });
    } catch (e) {
      if (req.signal?.aborted) throw stopped();
      throw new TranslateError('failed', (e as Error).message || 'Claude could not translate this. Try again.');
    }
  }
  out = out.trim();
  if (!out) throw new TranslateError('failed', 'Nothing came back. Try again.');
  keep(id, out);
  return { text: out, from, by };
}

/** Google Translate with the passage filled in, for browsers with no translator of their own. */
export const googleTranslateUrl = (text: string, to: string) => `https://translate.google.com/?${new URLSearchParams({ sl: 'auto', tl: to === 'zh' ? 'zh-CN' : to === 'zh-Hant' ? 'zh-TW' : to === 'he' ? 'iw' : to, op: 'translate', text: cleanPassage(text).slice(0, 1800) })}`;
