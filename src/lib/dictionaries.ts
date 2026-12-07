/**
 * The dictionaries a look-up can use, and which ones this reader has turned on, in their order.
 *
 * - WordNet: Open English WordNet on Grove's server (/api/define).
 * - Wiktionary, one source per edition. Each edition writes its definitions in its own language: English Wiktionary
 *   glosses words from thousands of languages in English; Vietnamese Wiktionary glosses English words in Vietnamese.
 * - Wikipedia, one source per language.
 *
 * The choice is a reading preference kept in this browser (localStorage), like the reader's text settings, and shared
 * live between Settings and the look-up card.
 */
import { useSyncExternalStore } from 'react';

export type DictKind = 'wordnet' | 'wiktionary' | 'wikipedia';
export interface DictSource { id: string; kind: DictKind; lang: string; label: string; native: string }

/** Wiktionary editions and Wikipedias offered: [code, English name, the language's own name]. */
export const DICT_LANGUAGES: [string, string, string][] = [
  ['en', 'English', 'English'], ['vi', 'Vietnamese', 'Tiếng Việt'], ['fr', 'French', 'Français'], ['de', 'German', 'Deutsch'],
  ['es', 'Spanish', 'Español'], ['it', 'Italian', 'Italiano'], ['pt', 'Portuguese', 'Português'], ['ru', 'Russian', 'Русский'],
  ['ja', 'Japanese', '日本語'], ['zh', 'Chinese', '中文'], ['ko', 'Korean', '한국어'], ['nl', 'Dutch', 'Nederlands'],
  ['pl', 'Polish', 'Polski'], ['sv', 'Swedish', 'Svenska'], ['fi', 'Finnish', 'Suomi'], ['el', 'Greek', 'Ελληνικά'],
  ['cs', 'Czech', 'Čeština'], ['tr', 'Turkish', 'Türkçe'], ['id', 'Indonesian', 'Bahasa Indonesia'], ['ca', 'Catalan', 'Català'],
  ['hu', 'Hungarian', 'Magyar'],
];

export const DICT_SOURCES: DictSource[] = [
  { id: 'wordnet', kind: 'wordnet', lang: 'en', label: 'English (WordNet)', native: 'Open English WordNet' },
  ...DICT_LANGUAGES.map(([lang, name, native]): DictSource => ({ id: `wkt:${lang}`, kind: 'wiktionary', lang, label: `${name} Wiktionary`, native })),
  ...DICT_LANGUAGES.map(([lang, name, native]): DictSource => ({ id: `wiki:${lang}`, kind: 'wikipedia', lang, label: `${name} Wikipedia`, native })),
];
const BY_ID = new Map(DICT_SOURCES.map((s) => [s.id, s]));
export const dictSource = (id: string) => BY_ID.get(id);

export const DEFAULT_DICTS = ['wordnet', 'wkt:en', 'wiki:en'];
const KEY = 'grove.lookup.dictionaries';

function read(): string[] {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw == null) return DEFAULT_DICTS;
    const ids = JSON.parse(raw);
    return Array.isArray(ids) ? [...new Set(ids.filter((x): x is string => typeof x === 'string' && BY_ID.has(x)))] : DEFAULT_DICTS;
  } catch {
    return DEFAULT_DICTS;
  }
}

let current: string[] | null = null;
const listeners = new Set<() => void>();
const snapshot = () => (current ??= read());
function subscribe(cb: () => void) {
  listeners.add(cb);
  // Another tab changed it.
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) { current = null; cb(); } };
  window.addEventListener('storage', onStorage);
  return () => { listeners.delete(cb); window.removeEventListener('storage', onStorage); };
}

/** The sources turned on, in the reader's order. */
export function setDicts(ids: string[]) {
  current = [...new Set(ids.filter((x) => BY_ID.has(x)))];
  try { localStorage.setItem(KEY, JSON.stringify(current)); } catch { /* storage blocked: kept for this visit */ }
  listeners.forEach((l) => l());
}
export const toggleDict = (id: string, on: boolean) => {
  const ids = snapshot();
  setDicts(on ? (ids.includes(id) ? ids : [...ids, id]) : ids.filter((x) => x !== id));
};
export const moveDict = (id: string, by: -1 | 1) => {
  const ids = [...snapshot()];
  const i = ids.indexOf(id), j = i + by;
  if (i < 0 || j < 0 || j >= ids.length) return;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  setDicts(ids);
};

export function useDicts(): string[] {
  return useSyncExternalStore(subscribe, snapshot, () => DEFAULT_DICTS);
}

/** "en-US", "fre", "English" → "en"; unknown → undefined. */
export function langCode(raw: string | null | undefined): string | undefined {
  const v = (raw ?? '').trim().toLowerCase().split(/[;,\s]/)[0];
  if (!v) return undefined;
  const m = v.match(/^([a-z]{2,3})(?:[-_].*)?$/);
  if (!m) return undefined;
  const three: Record<string, string> = { eng: 'en', fra: 'fr', fre: 'fr', deu: 'de', ger: 'de', spa: 'es', ita: 'it', por: 'pt', rus: 'ru', jpn: 'ja', zho: 'zh', chi: 'zh', kor: 'ko', nld: 'nl', dut: 'nl', pol: 'pl', vie: 'vi', lat: 'la', ell: 'el', gre: 'el', grc: 'el', fin: 'fi', swe: 'sv' };
  return three[m[1]] ?? (m[1].length === 2 ? m[1] : undefined);
}

/**
 * A rough guess at a text's language from its common words and script, for books imported before Grove kept the
 * language. Returns undefined when nothing stands out.
 */
export function guessLanguage(text: string): string | undefined {
  const sample = text.slice(0, 6000);
  if (!sample.trim()) return undefined;
  const count = (re: RegExp) => (sample.match(re) ?? []).length;
  const letters = count(/\p{L}/gu) || 1;
  if (count(/[぀-ヿ]/g) / letters > 0.05) return 'ja';
  if (count(/[가-힯]/g) / letters > 0.2) return 'ko';
  if (count(/[一-鿿]/g) / letters > 0.2) return 'zh';
  if (count(/\p{Script=Cyrillic}/gu) / letters > 0.3) return 'ru';
  if (count(/\p{Script=Greek}/gu) / letters > 0.3) return 'el';
  if (count(/[ăâđêôơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/gi) / letters > 0.03) return 'vi';
  const words = sample.toLowerCase().match(/\p{L}+/gu) ?? [];
  const STOP: Record<string, string> = {
    en: 'the and of to in that is was he it with for as his on be at by had not but',
    fr: 'le la les et des du un une est que qui dans pour pas sur au avec il elle ne',
    de: 'der die und das den nicht ist des ein eine zu mit sich auf dem ich sie es',
    es: 'el la los las y que de del en un una por con no se su para es al lo',
    it: 'il la le e che di del della un una per non con si è sono gli nel alla',
    pt: 'o a os as e que de do da em um uma para com não se por mais ao é',
    nl: 'de het een en van in is dat op te zijn met voor niet die aan er hij',
    la: 'et in est non ad cum quod qui quae ut sed per esse sunt enim autem',
    sv: 'och att det som en på är av för med till den inte har jag om',
    fi: 'ja on ei se että hän oli mutta kun niin myös ovat tai joka',
    pl: 'i w na nie się że do jest to z jak po co ale tak od',
  };
  let best: string | undefined, bestN = 0;
  for (const [code, list] of Object.entries(STOP)) {
    const set = new Set(list.split(' '));
    const n = words.reduce((a, w) => a + (set.has(w) ? 1 : 0), 0);
    if (n > bestN) { best = code; bestN = n; }
  }
  return bestN >= Math.max(5, words.length * 0.08) ? best : undefined;
}
