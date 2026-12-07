/**
 * Reading Wiktionary entries into plain text. Two shapes come in:
 *
 * - English Wiktionary's definition endpoint (/api/rest_v1/page/definition/<word>): JSON grouped by language code,
 *   each definition a fragment of HTML. `fromDefinitionJson` reads it.
 * - Any edition's parsed page (action=parse&prop=text): the whole entry as HTML. `fromParsedPage` walks it:
 *   language headings (h2, or h1 on the Russian and Portuguese editions), the part-of-speech heading nearest above
 *   each list of senses, and the senses themselves (`ol > li`, or the numbered `dl > dd` lines that the German and
 *   Polish editions use).
 *
 * Only text leaves this module (textContent of a parsed, never attached document); Wiktionary's HTML is never shown.
 * The DOMParser is passed in so tests can use jsdom.
 */
export interface WkSense { def: string; ex?: string }
export interface WkBlock {
  /** The entry language as the edition names it ("French", "Tiếng Anh", "Deutsch"). */
  lang: string;
  /** An ISO code when the page gives one (English Wiktionary's keys, the French edition's section ids, ...). */
  code?: string;
  pos: string;
  senses: WkSense[];
  /** "plural of house": the base form the senses point to, when every sense is such a pointer. */
  formOf?: string;
  /** Set on blocks read from the base form's page ("house" when "houses" was looked up). */
  word?: string;
}

type DomParserLike = { parseFromString(html: string, type: 'text/html'): Document };

const MAX_DEF = 360;
const MAX_EX = 160;

const squash = (s: string) => s.replace(/\s+/g, ' ').replace(/\s+([,.;:!?)])/g, '$1').replace(/\(\s+/g, '(').trim();

/** Bits of a sense line that are not the definition: examples, quotations, sub-senses, references, inline styles. */
const JUNK = [
  'ul', 'ol', 'dl', 'style', 'link', 'script', 'sup', 'table',
  '.example', '.example-fullblock', '.example-block', '.h-usage-example', '.h-quotation', '.citation-whole',
  '.sources', '.mw-ref', '.reference', '.HQToggle', '.nyms', '.mw-editsection', '.defdate', '.noprint',
].join(',');

function cleanText(el: Element): string {
  const c = el.cloneNode(true) as Element;
  c.querySelectorAll(JUNK).forEach((n) => n.remove());
  return squash(c.textContent ?? '');
}

function clip(s: string, n: number) {
  return s.length > n ? `${s.slice(0, n - 1).replace(/\s+\S*$/, '')}…` : s;
}

/** A short usage example under a sense, when there is one (quotations with a source are left out). */
function exampleOf(li: Element): string | undefined {
  const pick = (el: Element | null) => {
    if (!el) return undefined;
    const c = el.cloneNode(true) as Element;
    c.querySelectorAll('.example-details, .sources, sup, style, link, .citation-source').forEach((n) => n.remove());
    const t = squash((c.textContent ?? '').replace(/^[◆\s]+/, ''));
    // The Russian edition's placeholder for a missing example.
    return t && t.length <= MAX_EX && !/^Отсутствует пример/.test(t) ? t : undefined;
  };
  const scoped = (sel: string) => [...li.querySelectorAll(sel)].find((n) => n.closest('li') === li) ?? null;
  return pick(scoped('.e-example'))
    ?? pick(scoped('.example q'))
    ?? pick(scoped('.example-block'))
    ?? pick([...li.querySelectorAll(':scope > dl > dd')].find((dd) => !dd.querySelector('.h-quotation, .citation-whole, ol, ul')) ?? null);
}

/** Headings whose text is a section label, not a part of speech ("Meaning" in the Russian and Czech editions). */
const NOT_POS = /^(значение|семантические свойства|význam|значення|bedeutungen|znaczenia|jelentés|betydelser?|merkitykset|釋義|释义|((etymology|étymologie|etimología|etimologia|詞源|词源|어원|發音|发音|pronunciation)\s*\d*))$/i;
/** Headings over lists that are not senses: related words, translations, anagrams, sayings. */
const NOT_SENSES = new RegExp('^(' + [
  'synonym', 'antonym', 'hypernym', 'hyponym', 'meronym', 'holonym', 'derived', 'related', 'translation', 'anagram', 'see also', 'descendants',
  'synonymes', 'antonymes', 'dérivés', 'apparentés', 'traductions', 'anagrammes', 'voir aussi', 'hyperonymes', 'hyponymes',
  'sinónimos', 'antónimos', 'traducciones', 'sinonimi', 'contrari', 'traduzione', 'sinônimos', 'antônimos', 'tradução', 'anagramas',
  'синонимы', 'антонимы', 'гиперонимы', 'гипонимы', 'холонимы', 'меронимы', 'родственные', 'перевод',
  'synonyma', 'antonyma', 'překlady', 'související', 'synoniemen', 'antoniemen', 'vertalingen', 'übersetzungen', 'synonyme',
  'przykłady', 'tłumaczenia', 'synonimy', 'antonimy', '관련 어휘', '번역', '翻譯', '翻译', '同義詞', '近义词', '反義詞', '類義語', '対義語', '翻訳',
  'översättningar', 'käännökset', 'synonyymit',
].join('|') + ')', 'i');

function headingText(h: Element): string {
  return cleanText(h).replace(/\s*\[\s*edit\s*\]$/i, '');
}

/** "Haus (Deutsch)", "dom (język polski)": the language in brackets after the word. */
function languageOf(text: string, title: string): string {
  const m = text.match(/^(.*?)\s*\((.+)\)\s*$/);
  if (m && (!title || m[1].toLowerCase() === title.toLowerCase())) return m[2].trim();
  return text;
}

/** An ISO code a language heading carries: an element id or data attribute ("fr", "es", data-code="id"). */
function codeOf(h: Element): string | undefined {
  for (const el of [h, ...h.querySelectorAll('[id], [data-code], [data-iso]')]) {
    const v = el.getAttribute('data-code') ?? el.getAttribute('data-iso') ?? el.getAttribute('id') ?? '';
    if (/^[a-z]{2,3}$/.test(v)) return v;
  }
  const paren = headingText(h).match(/\(([a-z]{2,3})\)\s*$/);
  return paren?.[1];
}

const formLink = (el: Element) => el.querySelector('.form-of-definition-link a') ?? [...el.querySelectorAll('.form-of-definition a[href]')].pop() ?? null;
const formTarget = (a: Element | null) => {
  const href = a?.getAttribute('href') ?? '';
  const m = href.match(/^(?:\.\/|\/wiki\/)([^#?]+)/);
  return m ? decodeURIComponent(m[1]).replace(/_/g, ' ') : a ? squash(a.textContent ?? '') : undefined;
};

/** A whole parsed page from any edition. `title` is the page's title (used to read "Word (Language)" headings). */
export function fromParsedPage(html: string, title: string, DP: DomParserLike): WkBlock[] {
  const doc = DP.parseFromString(html, 'text/html');
  const root = doc.querySelector('.mw-parser-output') ?? doc.body;
  const out: WkBlock[] = [];
  const all = [...root.querySelectorAll('h1, h2, h3, h4, h5, h6, ol, dl, p')];
  const isHeading = (el: Element) => /^H[1-6]$/.test(el.tagName);
  const skip = (el: Element) => !!el.closest('table, .toc, #toc, .NavFrame, .references, .mw-references-wrap, .thumb, figure') || el.id === 'mw-toc-heading';
  const headings = all.filter((el) => isHeading(el) && !skip(el));
  // The language level is the highest heading level in use (h1 on the Russian and Portuguese editions, else h2).
  const langLevel = Math.min(...headings.map((h) => Number(h.tagName[1])), 2);

  let lang = '';
  let code: string | undefined;
  const stack: { level: number; text: string }[] = [];
  let posHint = '';
  let mode: '' | 'de' | 'de-ex' | 'pl' = '';
  const deNums = new Map<WkSense, string>();
  const done = new Set<Element>();

  const pos = () => {
    for (let i = stack.length - 1; i >= 0; i--) {
      const t = stack[i].text.replace(/\s*\[[a-z-]+\]$/, '');
      if (NOT_POS.test(t)) continue;
      return t.toLowerCase() === title.toLowerCase() ? posHint : t;
    }
    return posHint;
  };
  const nymHeading = () => !!stack.length && NOT_SENSES.test(stack[stack.length - 1].text);
  const push = (senses: WkSense[], formOf?: string, posText = pos()) => {
    if (!senses.length) return;
    const last = out[out.length - 1];
    if (last && last.lang === (lang || '') && last.pos === posText && !formOf && !last.formOf) last.senses.push(...senses);
    else out.push({ lang, ...(code ? { code } : {}), pos: posText, senses, ...(formOf ? { formOf } : {}) });
  };

  for (const el of all) {
    if (skip(el) || done.has(el)) continue;
    if (isHeading(el)) {
      const level = Number(el.tagName[1]);
      const text = headingText(el);
      mode = '';
      if (level <= langLevel) {
        lang = languageOf(text, title);
        code = codeOf(el);
        stack.length = 0;
        posHint = '';
      } else {
        while (stack.length && stack[stack.length - 1].level >= level) stack.pop();
        stack.push({ level, text });
        if (/^Морфологические/.test(text)) posHint = '';
      }
      continue;
    }
    // Lists inside a sense (sub-senses, examples) were read with their parent.
    if (el.parentElement?.closest('li, dd') && root.contains(el.parentElement.closest('li, dd'))) continue;

    if (el.tagName === 'P') {
      const t = squash(el.textContent ?? '');
      if (/^Bedeutungen:?$/.test(t)) { mode = 'de'; continue; }
      if (/^Beispiele:?$/.test(t)) { mode = 'de-ex'; continue; }
      if (mode === 'pl' && el.children.length === 1 && el.firstElementChild?.tagName === 'I') { posHint = t; stack.length = 0; continue; }
      // Russian: the part of speech opens a paragraph under the morphology heading ("Существительное, неодушевлённое").
      if (!posHint && stack.some((x) => /^Морфологические/.test(x.text))) posHint = t.match(/^(Существительное|Прилагательное|Глагол|Наречие|Местоимение|Числительное|Предлог|Союз|Частица|Междометие|Причастие|Деепричастие|Имя собственное)/)?.[1] ?? '';
      if (mode === 'de' || mode === 'de-ex') mode = '';
      continue;
    }

    if (el.tagName === 'DL') {
      const field = el.querySelector(':scope > dt [data-field], :scope > dt .field');
      if (field) { mode = field.getAttribute('data-field') === 'znaczenia' || /znaczenia/.test(field.className) ? 'pl' : ''; if (mode === 'pl') stack.length = 0; continue; }
      const dds = [...el.querySelectorAll(':scope > dd')];
      if (mode === 'de') {
        const senses: WkSense[] = [];
        for (const dd of dds) {
          const t = cleanText(dd);
          const def = clip(t.replace(/^\[[^\]]*\]\s*/, ''), MAX_DEF);
          if (!def) continue;
          const s: WkSense = { def };
          const num = t.match(/^\[(\d+[a-z]?)\]/)?.[1];
          if (num) deNums.set(s, num);
          senses.push(s);
        }
        push(senses);
        mode = '';
        continue;
      }
      if (mode === 'de-ex') {
        // "[1] Das Haus ist groß.": the first short example for each numbered sense of the block just read.
        const byNum = new Map<string, string>();
        for (const dd of dds) {
          const t = cleanText(dd);
          const num = t.match(/^\[(\d+[a-z]?)\]/)?.[1];
          const ex = t.replace(/^\[[^\]]*\]\s*/, '');
          if (num && ex && ex.length <= MAX_EX && !byNum.has(num)) byNum.set(num, ex);
        }
        for (const s of out[out.length - 1]?.senses ?? []) { const ex = byNum.get(deNums.get(s) ?? ''); if (ex) s.ex = ex; }
        mode = '';
        continue;
      }
      if (mode === 'pl') {
        const senses = dds.map((dd) => cleanText(dd)).filter((t) => /^\(\d+\.\d+\)/.test(t)).map((t) => ({ def: clip(t.replace(/^\(\d+\.\d+\)\s*/, ''), MAX_DEF) })).filter((s) => s.def);
        push(senses);
        continue;
      }
      // Spanish: one "<dt>1 Vivienda</dt><dd>definition</dd>" list per sense.
      const dt = el.querySelector(':scope > dt');
      if (lang && dt && /^\d+/.test(squash(dt.textContent ?? '')) && dds.length && !nymHeading()) {
        push(dds.map((dd) => ({ def: clip(cleanText(dd), MAX_DEF) })).filter((x) => x.def));
      }
      continue;
    }

    // An ordered list of senses.
    if (el.tagName === 'OL' && lang) {
      if (el.classList.contains('references')) continue;
      // Synonyms, translations, anagrams: lists that are not senses. One that carries on a numbering (Korean pages
      // put related words between senses) still belongs to the block above.
      const continues = Number(el.getAttribute('start') ?? 1) > 1;
      if (nymHeading() && !continues) continue;
      let items = [...el.querySelectorAll(':scope > li')].filter((li) => !li.classList.contains('mw-empty-elt'));
      // Italian: the list's items are headword lines ("casa f sing (pl.: case)") with the senses in a list below.
      const head = (li: Element) => li.firstElementChild?.tagName === 'B' && squash(li.firstElementChild.textContent ?? '').toLowerCase() === title.toLowerCase();
      if (items.length && items.every(head)) items = items.flatMap((li) => [...li.querySelectorAll(':scope > ul > li')]);
      const senses: WkSense[] = [];
      const forms: (string | undefined)[] = [];
      for (const li of items) {
        const def = cleanText(li);
        if (!def || def === '—' || li.querySelector(':scope > .mw-cite-backlink')) continue;
        const ex = exampleOf(li);
        senses.push({ def: clip(def, MAX_DEF), ...(ex ? { ex } : {}) });
        forms.push(formTarget(formLink(li)));
      }
      const formOf = senses.length && forms.every(Boolean) ? forms[0] : undefined;
      const last = out[out.length - 1];
      if (continues && nymHeading() && last) last.senses.push(...senses);
      else push(senses, formOf);
    }
  }
  return out;
}

interface DefinitionJson {
  [code: string]: { partOfSpeech?: string; language?: string; definitions?: { definition?: string; examples?: string[] }[] }[];
}

/** English Wiktionary's definition endpoint (keys are language codes, "other" for the rest). */
export function fromDefinitionJson(json: DefinitionJson, DP: DomParserLike): WkBlock[] {
  const text = (html: string) => {
    const doc = DP.parseFromString(`<div>${html}</div>`, 'text/html');
    const el = doc.body.firstElementChild!;
    return { text: cleanText(el), form: formTarget(formLink(el)) };
  };
  const out: WkBlock[] = [];
  for (const [key, entries] of Object.entries(json ?? {})) {
    if (!Array.isArray(entries)) continue;
    for (const e of entries) {
      const senses: WkSense[] = [];
      const forms: (string | undefined)[] = [];
      for (const d of e.definitions ?? []) {
        if (!d.definition) continue;
        const { text: def, form } = text(d.definition);
        if (!def) continue;
        const ex = (d.examples ?? []).map((x) => text(x).text).find((x) => x && x.length <= MAX_EX);
        senses.push({ def: clip(def, MAX_DEF), ...(ex ? { ex } : {}) });
        forms.push(form);
      }
      if (!senses.length) continue;
      const formOf = forms.every(Boolean) ? forms[0] : undefined;
      out.push({ lang: e.language ?? key, ...(key !== 'other' ? { code: key } : {}), pos: e.partOfSpeech ?? '', senses, ...(formOf ? { formOf } : {}) });
    }
  }
  return out;
}

/** Other names editions give a language, beyond what Intl.DisplayNames says. */
const ALIASES: Record<string, string[]> = {
  zh: ['漢語', '汉语', '中文', '官話', '官话'],
  en: ['english'],
  el: ['ελληνικά', 'νέα ελληνικά'],
  la: ['latina', 'latin'],
};
const ISO3: Record<string, string> = { eng: 'en', fra: 'fr', fre: 'fr', deu: 'de', ger: 'de', spa: 'es', ita: 'it', por: 'pt', rus: 'ru', jpn: 'ja', zho: 'zh', chi: 'zh', kor: 'ko', nld: 'nl', dut: 'nl', pol: 'pl', vie: 'vi', lat: 'la', ell: 'el', gre: 'el', fin: 'fi', swe: 'sv' };

const names = new Map<string, string[]>();
function namesFor(code: string, edition: string): string[] {
  const k = `${code}|${edition}`;
  let n = names.get(k);
  if (!n) {
    n = [...(ALIASES[code] ?? [])];
    for (const loc of [edition, 'en']) {
      try { const v = new Intl.DisplayNames([loc], { type: 'language' }).of(code); if (v && v !== code) n.push(v.toLowerCase()); } catch { /* no Intl data */ }
    }
    names.set(k, n);
  }
  return n;
}

/** Whether a block is in the language `want` (an ISO code such as "fr"), as named by `edition`. */
export function blockIsIn(b: WkBlock, want: string, edition: string): boolean {
  if (b.code) return (ISO3[b.code] ?? b.code) === want;
  const l = b.lang.toLowerCase();
  return namesFor(want, edition).some((n) => l === n || l.endsWith(` ${n}`) || l.startsWith(`${n} `) || l === n.replace(/^(tiếng|język|bahasa) /, ''));
}

/** The reading language's blocks first, the rest in page order. */
export function preferLanguage(blocks: WkBlock[], want: string | undefined, edition: string): WkBlock[] {
  if (!want) return blocks;
  const mine = blocks.filter((b) => blockIsIn(b, want, edition));
  return [...mine, ...blocks.filter((b) => !mine.includes(b))];
}

/** Lower-case form, capitalised form (German nouns), and English-style base forms, to try when a page is missing. */
export function candidateTitles(word: string): string[] {
  const w = word.trim();
  const lower = w.toLowerCase();
  const out = [lower, lower.charAt(0).toUpperCase() + lower.slice(1)];
  if (/^[a-z]+$/.test(lower) && lower.length > 3) {
    if (lower.endsWith('ies')) out.push(`${lower.slice(0, -3)}y`);
    if (lower.endsWith('s') && !lower.endsWith('ss')) out.push(lower.slice(0, -1));
    if (lower.endsWith('es')) out.push(lower.slice(0, -2));
    if (lower.endsWith('ed')) out.push(lower.slice(0, -2), lower.slice(0, -1));
    if (lower.endsWith('ing')) out.push(lower.slice(0, -3), `${lower.slice(0, -3)}e`);
  }
  return [...new Set(out)].filter((t) => t && t !== w);
}
