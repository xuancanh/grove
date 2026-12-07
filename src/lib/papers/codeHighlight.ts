/**
 * Syntax colours for code blocks in the paper text view, as style ranges over the block's own text (see Style in
 * reflow.ts), so they merge with bold and italic, guide notes, highlights and the selection like any other style.
 *
 * - Pseudocode (an algorithm listing set in the text's fonts) uses the small tokeniser here: keywords bold and
 *   coloured, comments (▷, //, #, "Comment:") muted and italic, the name after procedure or function and calls in the
 *   function colour, line numbers muted; maths is left as it is.
 * - Code in a typewriter face is tokenised by highlight.js, loaded only when such a block is first shown (code is rare
 *   in papers, so the reader's own chunk does not carry it). The language is guessed from a few common ones; when
 *   the guess is weak, a light generic tokeniser colours strings, numbers, comments and common keywords instead.
 *   Results are cached by text.
 * - A block's first `gutter` characters on each line are its line number.
 */
import type { Style, Tone } from './reflow';

type HLJS = typeof import('highlight.js/lib/core').default;

export interface CodeTones { lang: string; label: string; styles: Style[] }

/** Lines of a block: where each line's code starts in the text (after its line number) and the code itself. */
function linesOf(text: string, gutter: number) {
  const out: { at: number; code: string; gutterAt: number; gutterEnd: number }[] = [];
  let at = 0;
  for (const line of text.split('\n')) {
    const g = Math.min(gutter, line.length);
    out.push({ at: at + g, code: line.slice(g), gutterAt: at, gutterEnd: at + g });
    at += line.length + 1;
  }
  return out;
}

/** Line numbers: the digits in each line's gutter. */
function gutterTones(text: string, gutter: number): Style[] {
  if (!gutter) return [];
  const out: Style[] = [];
  for (const l of linesOf(text, gutter)) {
    const g = text.slice(l.gutterAt, l.gutterEnd), m = /\S+/.exec(g);
    if (m) out.push([l.gutterAt + m.index, l.gutterAt + m.index + m[0].length, '', 'ln']);
  }
  return out;
}

// ── pseudocode ──
const PSEUDO_WORDS = 'for|foreach|forall|each|all|while|do|if|then|else|elif|elseif|end|endif|endfor|endwhile|endfunction|endprocedure|return|returns|procedure|function|func|def|let|repeat|until|parallel|upon|break|continue|loop|switch|case|goto|yield|begin|var|const|struct|class|true|false|null|nil|none|and|or|not|in|downto|to|step|with|of';
/** Keywords anywhere in a line ("then", "do"), and a few more that count only where a statement starts. */
const PSEUDO_KW = new RegExp(`(?<![\\p{L}\\p{N}_.])(${PSEUDO_WORDS})(?![\\p{L}\\p{N}_])`, 'giu');
const IS_PSEUDO_KW = new RegExp(`^(${PSEUDO_WORDS})$`, 'i');
const PSEUDO_LEAD_ONLY = /^((input|output|require|requires|ensure|ensures|data|result|pre|post|invariant)\s?:|(when|on|wait|send|receive|broadcast|trigger|assert|atomically|lock|unlock|spawn|await|emit|initiali[sz]e|signal)\b)/i;
/** Joining words that read as keywords only in a statement's own structure ("for i = 1 to n", "x in S"). */
const PSEUDO_WEAK = /^(and|or|not|in|to|step|with|of|all|each|downto)$/i;
const PSEUDO_COMMENT = /(▷|⊲|\/\/|(?:^|\s)#\s|\/\*|\{\*|\bComment:|(?:^|\s)--\s)/;

/**
 * Pseudocode colours. `styles` are the block's own (bold from the PDF): a short bold word is a keyword however it
 * is spelt ("foreach", "Function").
 */
export function pseudoTones(text: string, gutter = 0, styles: Style[] = []): Style[] {
  const out: Style[] = gutterTones(text, gutter);
  const lines = linesOf(text, gutter);
  const commentFrom = new Map<number, number>();
  for (const { at, code } of lines) {
    const c = PSEUDO_COMMENT.exec(code);
    let end = code.length;
    if (c) {
      const from = c.index + (c[0].length - c[0].trimStart().length);
      end = from;
      commentFrom.set(at, at + from);
      out.push([at + from, at + code.length, 'i', 'com']);
    }
    const body = code.slice(0, end);
    // Strings.
    for (const m of body.matchAll(/"[^"\n]*"|“[^”\n]*”/g)) out.push([at + m.index, at + m.index + m[0].length, '', 'str']);
    // Keywords: the structure words anywhere, a statement's opening verb, and the weaker joining words only on a line
    // that already has a structure keyword ("for i = 1 to n do").
    const kws = [...body.matchAll(PSEUDO_KW)].filter((m) => {
      const w = m[0];
      return w === w.toLowerCase() || /^\p{Lu}\p{Ll}+$/u.test(w);
    });
    const strong = kws.filter((m) => !PSEUDO_WEAK.test(m[0]));
    const lead = PSEUDO_LEAD_ONLY.exec(body.trimStart());
    if (lead) { const i = body.length - body.trimStart().length; out.push([at + i, at + i + lead[0].length, 'b', 'kw']); }
    for (const m of kws) {
      if (PSEUDO_WEAK.test(m[0]) && !strong.some((s) => /^(for|foreach|forall|while|if|elif|elseif|until|parallel)$/i.test(s[0]))) continue;
      out.push([at + m.index, at + m.index + m[0].length, 'b', 'kw']);
    }
    // The name a procedure or function is given, and calls.
    for (const m of body.matchAll(/\b(?:procedure|function|func|def|Procedure|Function)\s+([\p{L}_][\p{L}\p{N}_.-]*)/gu)) {
      const i = m.index + m[0].length - m[1].length;
      out.push([at + i, at + i + m[1].length, '', 'fn']);
    }
    for (const m of body.matchAll(/(?<![\p{L}\p{N}_.])([\p{L}_][\p{L}\p{N}_]{2,})\s?(?=\()/gu)) {
      if (IS_PSEUDO_KW.test(m[1])) continue;
      out.push([at + m.index, at + m.index + m[1].length, '', 'fn']);
    }
  }
  // Bold words from the page are keywords, unless they sit in a comment.
  for (const [a, b, f] of styles) {
    if (f !== 'b' && f !== 'bi') continue;
    const word = text.slice(a, b);
    const line = lines.find((l) => a >= l.at && a <= l.at + l.code.length);
    const com = line ? commentFrom.get(line.at) : undefined;
    if (/^[\p{L}][\p{L}\s-]{0,30}:?$/u.test(word.trim()) && word.trim().split(/\s+/).length <= 3 && (com === undefined || a < com)) out.push([a, b, 'b', 'kw']);
  }
  return out;
}

// ── generic code ──
const GENERIC_KW = /(?<![\w$])(if|else|elif|for|foreach|while|do|return|break|continue|switch|case|default|goto|function|def|fn|func|class|struct|enum|union|interface|impl|trait|let|var|const|val|mut|static|public|private|protected|import|from|package|module|use|include|define|new|delete|try|catch|except|finally|throw|raise|async|await|yield|lambda|match|with|as|in|is|not|and|or|void|int|long|short|char|bool|boolean|float|double|unsigned|signed|auto|string|true|false|null|nil|None|True|False|self|this|select|where|insert|update|group|order|by|join|on|create|table|begin|end|then|procedure|type|record)(?![\w$])/g;

/** Strings, numbers, comments, common keywords and calls: a fair colouring for code in any language. */
export function genericTones(text: string, gutter = 0): Style[] {
  const out: Style[] = gutterTones(text, gutter);
  for (const { at, code } of linesOf(text, gutter)) {
    const c = /(\/\/|(?:^|\s)#(?!include|define|if|endif|pragma)|\/\*|(?:^|\s)--\s|(?:^|\s);\s|▷|⊲)/.exec(code);
    const end = c ? c.index + (c[0].length - c[0].trimStart().length) : code.length;
    if (c) out.push([at + end, at + code.length, 'i', 'com']);
    const body = code.slice(0, end);
    const taken: [number, number][] = [];
    for (const m of body.matchAll(/"(?:[^"\\\n]|\\.)*"|(?<![\p{L}\p{N}])'(?:[^'\\\n]|\\.)*'|`[^`\n]*`/gu)) {
      out.push([at + m.index, at + m.index + m[0].length, '', 'str']);
      taken.push([m.index, m.index + m[0].length]);
    }
    const free = (i: number) => !taken.some(([a, b]) => i >= a && i < b);
    for (const m of body.matchAll(/(?<![\w.])(0x[0-9a-f]+|\d+(\.\d+)?([eE][+-]?\d+)?)[uUlLfF]*(?![\w])/g)) if (free(m.index)) out.push([at + m.index, at + m.index + m[0].length, '', 'num']);
    for (const m of body.matchAll(GENERIC_KW)) if (free(m.index)) out.push([at + m.index, at + m.index + m[0].length, '', 'kw']);
    for (const m of body.matchAll(/(?<![\w$])([A-Za-z_][\w]*)(?=\s?\()/g)) {
      if (!free(m.index) || /^(if|for|while|switch|return|catch|sizeof|and|or|not)$/.test(m[1])) continue;
      out.push([at + m.index, at + m.index + m[1].length, '', 'fn']);
    }
  }
  return out;
}

// ── highlight.js, loaded on demand ──
const LANGS: [string, string][] = [['c', 'C'], ['cpp', 'C++'], ['java', 'Java'], ['python', 'Python'], ['go', 'Go'], ['rust', 'Rust'], ['javascript', 'JavaScript'], ['sql', 'SQL'], ['bash', 'Shell'], ['haskell', 'Haskell'], ['ocaml', 'OCaml']];
let loading: Promise<HLJS> | null = null;
function loadHljs(): Promise<HLJS> {
  loading ??= Promise.all([
    import('highlight.js/lib/core'),
    import('highlight.js/lib/languages/c'), import('highlight.js/lib/languages/cpp'), import('highlight.js/lib/languages/java'),
    import('highlight.js/lib/languages/python'), import('highlight.js/lib/languages/go'), import('highlight.js/lib/languages/rust'),
    import('highlight.js/lib/languages/javascript'), import('highlight.js/lib/languages/sql'), import('highlight.js/lib/languages/bash'),
    import('highlight.js/lib/languages/haskell'), import('highlight.js/lib/languages/ocaml'),
  ]).then(([core, ...defs]) => {
    const hljs = core.default;
    LANGS.forEach(([name], k) => { if (!hljs.getLanguage(name)) hljs.registerLanguage(name, defs[k].default); });
    return hljs;
  });
  loading.catch(() => { loading = null; });
  return loading;
}

const TONE_OF: [RegExp, Tone][] = [
  [/^hljs-(comment|quote|doctag)$/, 'com'],
  [/^hljs-(string|regexp|char|subst|symbol)$/, 'str'],
  [/^hljs-(number|literal)$/, 'num'],
  // (Not hljs-function or hljs-params: they wrap a whole signature, keywords and all.)
  [/^hljs-(title|section|name)$/, 'fn'],
  [/^hljs-(keyword|built_in|type|meta|selector-tag)$/, 'kw'],
];
const ENTITY: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#x27': "'", '#39': "'" };

/**
 * highlight.js output (HTML with nested `<span class="hljs-…">`) turned back into tone ranges over the code it came
 * from, counting characters after entities are decoded. Null when the decoded text is not the code (it never should
 * be, but offsets that drift would colour the wrong words).
 */
export function tonesFromHtml(html: string, code: string): [number, number, Tone][] | null {
  const out: [number, number, Tone][] = [];
  const stack: (Tone | null)[] = [];
  let pos = 0, decoded = '';
  const emit = (ch: string) => {
    const tone = [...stack].reverse().find((t) => t) ?? null;
    if (tone) { const last = out[out.length - 1]; if (last && last[2] === tone && last[1] === pos) last[1] = pos + ch.length; else out.push([pos, pos + ch.length, tone]); }
    decoded += ch;
    pos += ch.length;
  };
  for (let i = 0; i < html.length;) {
    if (html.startsWith('<span', i)) {
      const end = html.indexOf('>', i);
      const cls = /class="([^"]*)"/.exec(html.slice(i, end))?.[1] ?? '';
      const parts = cls.split(/\s+/);
      // (A compound class such as "hljs-title function_" takes its first part.)
      stack.push(TONE_OF.find(([re]) => parts.some((p) => re.test(p)))?.[1] ?? null);
      i = end + 1;
    } else if (html.startsWith('</span>', i)) { stack.pop(); i += 7; }
    else if (html[i] === '&') {
      const end = html.indexOf(';', i);
      const name = html.slice(i + 1, end);
      const ch = ENTITY[name] ?? (/^#x[0-9a-f]+$/i.test(name) ? String.fromCodePoint(parseInt(name.slice(2), 16)) : /^#\d+$/.test(name) ? String.fromCodePoint(+name.slice(1)) : null);
      if (end < 0 || ch === null) { emit('&'); i++; } else { emit(ch); i = end + 1; }
    } else {
      // (One code point at a time, so characters outside the basic plane keep their length.)
      const ch = String.fromCodePoint(html.codePointAt(i)!);
      emit(ch);
      i += ch.length;
    }
  }
  return decoded === code ? out : null;
}

const cache = new Map<string, CodeTones>();
const keyOf = (text: string, gutter: number) => `${gutter}\u0000${text}`;

/** Colours already worked out for this text, if any (so a block shown again is coloured at once). */
export function cachedTones(text: string, gutter = 0): CodeTones | undefined {
  return cache.get(keyOf(text, gutter));
}

/** Colours for code in a typewriter face: highlight.js with the language guessed, or the generic tokeniser. */
export async function codeTones(text: string, gutter = 0): Promise<CodeTones> {
  const key = keyOf(text, gutter);
  const hit = cache.get(key);
  if (hit) return hit;
  const lines = linesOf(text, gutter);
  const code = lines.map((l) => l.code).join('\n');
  let result: CodeTones = { lang: 'code', label: 'Code', styles: genericTones(text, gutter) };
  // (Pseudocode set in a typewriter face, with arrows and set symbols, reads better with the generic colours.)
  const mathy = (code.match(/[←⇐≔∈∉∪∩∀∃≤≥≠⊲▷]/g) ?? []).length >= Math.max(2, lines.length * 0.2);
  if (!mathy && code.trim().length >= 20) {
    try {
      const hljs = await loadHljs();
      const auto = hljs.highlightAuto(code, LANGS.map(([n]) => n));
      // A weak guess (few keywords for its length) is no better than the generic colours.
      if (auto.language && auto.relevance >= Math.max(6, Math.min(20, lines.length * 0.8))) {
        const ranges = tonesFromHtml(auto.value, code);
        if (ranges) {
          // Code offsets back to the block's text, line by line.
          const starts: number[] = [];
          let c = 0;
          for (const l of lines) { starts.push(c); c += l.code.length + 1; }
          const toText = (i: number) => { let k = starts.length - 1; while (k > 0 && starts[k] > i) k--; return lines[k].at + (i - starts[k]); };
          const styles: Style[] = gutterTones(text, gutter);
          for (const [a, b, tone] of ranges) {
            // (A range that crosses a line break is cut at each line, since the gutter sits between.)
            let s = a;
            while (s < b) {
              const nl = code.indexOf('\n', s);
              const e = nl >= 0 && nl < b ? nl : b;
              if (e > s) styles.push([toText(s), toText(s) + (e - s), tone === 'com' ? 'i' : '', tone]);
              s = e + 1;
            }
          }
          result = { lang: auto.language, label: LANGS.find(([n]) => n === auto.language)?.[1] ?? auto.language, styles };
        }
      }
    } catch { /* highlight.js failed to load: the generic colours stand */ }
  }
  cache.set(key, result);
  return result;
}
