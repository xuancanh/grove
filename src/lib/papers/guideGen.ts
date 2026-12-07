/**
 * Writes a version 2 reading guide for a paper with the reader's own Anthropic API key, from the browser.
 *
 * Two calls at most, both streamed, with the same system prompt, the same paper block (cached) and the same JSON
 * schema (`output_config.format`), so the second call reads the paper from the cache:
 *   1. write the guide (the schema's `guide` object);
 *   2. if the checker finds problems (a quote not on its page, a field too short), repair: only the problems and the
 *      fragments they are about go in, and small patches come back (the schema's `patches` list).
 * One schema serves both calls because changing the output format would invalidate the prompt cache.
 *
 * The run lives in this module, not in a component, so it carries on while the reader switches panel tabs or pages
 * inside the app. Nothing is saved until the guide has passed the checks; a cancelled or failed run leaves nothing.
 */
import Anthropic from '@anthropic-ai/sdk';
import { useSyncExternalStore } from 'react';
import { papers, type Paper } from './catalog';
import { apiErrorMessage, getApiKey } from './ai';
import type { Guide } from './guide';
import {
  GUIDE_KIND_IDS, applyPatches, checkGuide, dropUnanchored, polishGuide, pruneLinks, repairBrief, shortlistCatalog, splitPages,
  type CatalogEntry, type GuidePatch,
} from './guideCheck';
import { saveOwnGuide, type GuideMeta } from './store';

export const GUIDE_MODELS = [
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5', label: 'Best quality', note: 'The deepest critique. Recommended.', price: { input: 4, output: 20, cacheWrite: 5, cacheRead: 0.2 }, tokensPerSecond: 55 },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5', label: 'Faster and cheaper', note: 'About half the price and quicker; a little less depth.', price: { input: 2, output: 10, cacheWrite: 2.5, cacheRead: 0.1 }, tokensPerSecond: 90 },
] as const;
export type GuideModel = (typeof GUIDE_MODELS)[number]['id'];
export const modelInfo = (id: string) => GUIDE_MODELS.find((m) => m.id === id) ?? GUIDE_MODELS[0];

/** Effort stays the same on both calls: a change would invalidate the cached paper. */
const EFFORT = 'high' as const;
const MAX_TOKENS = 64000;
const REPAIR_MAX_TOKENS = 32000;
/** Under this much text (page markers aside) the PDF is treated as a scan and sent as a document. */
const SCAN_TEXT = 1500;

// ── the prompt ───────────────────────────────────────────────────────────────

const BRIEF = `You write the reading guide for one paper a reader has opened in Grove, a reading app for engineers. The guide is a critical review a senior engineer would write after reading the paper closely and knowing the years that followed it. It is not a paraphrase: say whether the paper is right, what it got wrong or assumed, how good its evidence is, and what happened next.

Readers see the guide in a side panel (the long-form fields) and as notes pinned to passages of the paper. They are engineers preparing for system design and papers interviews, and people who want to really understand the field. They are smart: do not explain basics at length; explain what is hard, subtle, contested or consequential.

## Input
The paper's text, page by page, marked [Page N] (or the PDF itself when it is a scan). Read all of it. For very long papers (over 40 pages) read the introduction, design and evaluation closely and skim the rest. Rely on the paper and your own knowledge of the field and its history. If the paper is recent or obscure and you know little of what followed it, say so briefly in the hindsight and future fields and reason from where the field was heading; never invent systems, papers, numbers or dates.

## Output
A JSON object in the given schema. When asked to write the guide, fill \`guide\` and leave \`patches\` empty. The guide's fields:
- tldr: 3-4 sentences: what the paper builds, the one idea that makes it work, and the verdict in one clause.
- why: 2-4 sentences: why the paper matters today, for whom.
- context: markdown, 300-600 words. The problem as it stood when the paper was written: the workloads, hardware, scale and organisation that produced it; what existed before (name the prior systems and papers) and exactly why it fell short; the bet the authors made. Paragraphs, no headings.
- contributions: 3-6 concrete contributions, each one sentence.
- sections: the paper's own sections in order. title: the paper's own section name, e.g. "5.2 Leader election". page: where it starts. summary: 3-6 sentences, what this part argues and how, in plain words, with the reasoning, not a table of contents. notes: the annotations pinned to passages in that section (rules below).
- evaluation: markdown, 200-450 words. The evaluation read critically: what was measured, on what hardware and workload, against which baselines; which numbers matter and how to read the key figures; what is missing (baselines, tail latency, failure cases, cost, scale, operational data); threats to validity; whether the claims follow.
- strengths: 3-6 of {point: a short title, detail: 2-4 sentences, why it is a strength, with evidence}.
- weaknesses: 4-8 of {point, detail: 2-4 sentences, the assumption, limitation or flaw, what breaks, who fixed it later}.
- hindsight: markdown, 250-550 words. What aged well and what did not: adoption (which real systems use it, which abandoned it), successors and critiques (name papers and systems, with years), what industry learned that the paper did not anticipate, which claims turned out wrong or too narrow.
- future: markdown, 150-350 words. If you redesigned it today: what you would keep, what you would change and why (new hardware, workloads, cloud economics, newer techniques); open problems that remain.
- refs: ids of catalogue papers (list below) mentioned in context, evaluation, hindsight or future.
- terms: 6-15 of {term, meaning: one or two sentences, in this paper's sense}.
- questions: 6-10 of {q: a critique or design question an interviewer might ask, a: 3-6 sentences, a strong answer with the trade-off and evidence}.
- related: 3-8 of {id: a catalogue id, why: one sentence on the real connection: builds on, replaces, competes with, critiques}. Fewer when fewer catalogue papers are truly related; none is fine.

Notes: 12-28 in all (short papers fewer, at least 8). Each note is {page, quote, kind, note, refs}:
- page: the [Page N] number the quote is on.
- quote: an exact phrase from that page's text, 6-20 words, within one line of the text. Spacing and punctuation do not matter, words do. Avoid phrases that cross a page break, captions with odd spacing, maths, tables, running headers and footers.
- kind: key, method, result, definition, limitation, context, critique or hindsight.
- note: 3-6 sentences (about 50-140 words).
- refs: catalogue ids the note mentions, or an empty list.
The whole guide is typically 4,000-7,000 words; long, dense papers may need up to 8,000. Depth over length: every sentence must carry information.

## Rules for notes
A note exists only if a careful reader would want a senior colleague's comment at that exact spot. Good reasons to pin a note:
- the central idea or the subtle mechanism that makes the design work, and why it is needed (what breaks without it);
- a hidden assumption, a cost the paper glosses over, a claim the evidence does not support (critique);
- a number or figure that matters, how to read it, and what it does and does not show (result);
- a decision that later work reversed, extended or proved right, with the name and year of that work (hindsight);
- history or a comparison that changes how you read the passage (context);
- a definition only when the term is subtle or used in an unusual sense.
Do not pin notes that restate the passage, praise it, or define obvious terms. Each note must add something the passage does not say: the reasoning, the consequence, the trade-off, the weakness, the evidence quality, or what happened later. Use at least 3 critique and 2 hindsight notes where the paper allows. Spread notes across the paper, weighted to where the ideas are. Quotes are anchors only: never copy sentences from the paper into your own prose.

## Style
British spelling. Plain, direct, specific, like a senior engineer writing for colleagues. Concrete names, numbers and years. Take positions and justify them; mark genuine uncertainty briefly. No em or en dashes (use commas, colons, full stops). Avoid filler and AI-sounding words: delve, crucial, robust, seamless, leverage, landscape, pivotal, showcase, underscore, moreover, furthermore, "it's worth noting", "in summary", tapestry, game-changer. Markdown in the long fields: paragraphs, occasional **bold** for a key term, short bullet lists only where a list is clearer. Mention other catalogue papers by their short name in prose and list their ids in refs.

If the paper is not a computer systems paper, write the same kind of critical guide for its own field and readers.`;

const catalogueBlock = (list: CatalogEntry[]) => list.length
  ? `## Grove's catalogue: papers you may link to\nrelated, refs and note refs may use only these ids. They were picked for likely relevance; link only where the connection is real.\nid | short | title | year\n${list.map((p) => `${p.id} | ${p.short} | ${p.title} | ${p.year ?? ''}`).join('\n')}`
  : '## Grove\'s catalogue\nNo catalogue paper looks related, so leave related, refs and note refs empty.';

const WRITE = 'Write the reading guide for this paper now. Fill `guide`; leave `patches` as an empty list.';

const REPAIR = (problems: string) => `The guide you wrote for this paper failed some checks. Fix only these problems. Return \`guide\` as null and one patch per fix in \`patches\`.

How to write a patch:
- To replace a value, set \`path\` and \`value_json\` (the new value, as JSON), and leave \`find\` and \`replace\` empty.
- To change words inside a text value, set \`path\`, \`find\` (the exact text there now) and \`replace\`, and leave \`value_json\` empty.
- A note's path is sections.S.notes.N and its value is the whole note object {"page", "quote", "kind", "note", "refs"}. When a quote is not on its page, find a 6-20 word phrase on the page the note is about, copy it exactly from that page's text, and correct the page number if needed. If no passage fits the note, set \`value_json\` to null to drop it.
- To add a note to a section, use the path sections.S.notes.new.
- For a field that is too short, rewrite the whole field to fit its range. For a list that needs more items, set the whole list (the items it has plus the new ones).
- Keep the style rules: British spelling, no dashes, none of the banned words.

The problems:
${problems}`;

// ── the schema (one for both calls) ──────────────────────────────────────────

function guideSchema(ids: string[]) {
  const s = { type: 'string' } as const;
  const id = ids.length ? { type: 'string', enum: ids } : { type: 'string' };
  const obj = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
  const arr = (items: unknown) => ({ type: 'array', items });
  const point = obj({ point: s, detail: s });
  const note = obj({ page: { type: 'integer' }, quote: s, kind: { type: 'string', enum: GUIDE_KIND_IDS }, note: s, refs: arr(id) });
  const guide = obj({
    tldr: s, why: s, context: s, contributions: arr(s),
    sections: arr(obj({ title: s, page: { type: 'integer' }, summary: s, notes: arr(note) })),
    evaluation: s, strengths: arr(point), weaknesses: arr(point), hindsight: s, future: s, refs: arr(id),
    terms: arr(obj({ term: s, meaning: s })), questions: arr(obj({ q: s, a: s })), related: arr(obj({ id, why: s })),
  });
  return obj({
    guide: { anyOf: [guide, { type: 'null' }] },
    patches: arr(obj({ path: s, find: s, replace: s, value_json: s })),
  });
}

// ── the request ──────────────────────────────────────────────────────────────

interface Source { paper: Paper; text: string; pdf: string | null; shortlist: CatalogEntry[] }

function request(src: Source, model: GuideModel, instruction: string, maxTokens: number) {
  const { paper } = src;
  const attr = (v: string) => v.replace(/"/g, "'");
  const paperBlock: Anthropic.Beta.BetaContentBlockParam = src.pdf
    ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: src.pdf }, title: paper.title, cache_control: { type: 'ephemeral' } }
    : { type: 'text', text: `<paper title="${attr(paper.title)}" authors="${attr(paper.authors)}" year="${paper.year ?? ''}">\n${src.text}\n</paper>`, cache_control: { type: 'ephemeral' } };
  return {
    model,
    max_tokens: maxTokens,
    system: [{ type: 'text' as const, text: `${BRIEF}\n\n${catalogueBlock(src.shortlist)}` }],
    messages: [{ role: 'user' as const, content: [paperBlock, { type: 'text' as const, text: instruction }] }],
    output_config: { effort: EFFORT, format: { type: 'json_schema' as const, schema: guideSchema(src.shortlist.map((p) => p.id)) } },
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default' as const,
  };
}

const client = (apiKey: string) => new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });

/** The catalogue papers a guide for this paper may link to. */
function shortlistFor(paper: Paper, text: string) {
  return shortlistCatalog(`${paper.title}\n${paper.abstract ?? ''}\n${text}`, papers.filter((p) => p.id !== paper.id), { selfTitle: paper.title, limit: 40 });
}

const isScan = (text: string) => text.replace(/\[Page \d+\]/g, '').trim().length < SCAN_TEXT;

// ── estimate ─────────────────────────────────────────────────────────────────

export interface Estimate {
  inputTokens: number;
  /** Counted by Anthropic's token counter, or estimated from the text length. */
  counted: boolean;
  outputLow: number;
  outputHigh: number;
  costLow: number;
  costHigh: number;
  minutesLow: number;
  minutesHigh: number;
  scan: boolean;
}

/** Input from the length of the text (about 3.7 characters a token for extracted PDF text), or the page count for scans. */
export function estimateGuide(model: GuideModel, text: string, pages: number, counted?: number): Estimate {
  const m = modelInfo(model);
  const scan = isScan(text);
  const input = counted ?? Math.round(4300 + (scan ? pages * 2200 : text.length / 3.7));
  // The guide itself is about 9,000 to 16,000 tokens of JSON, plus the model's thinking.
  const body = Math.min(16000, Math.max(9000, 8000 + pages * 280));
  const outputLow = body + 4000, outputHigh = body + 14000;
  // The paper is written to the cache once; a repair pass, when needed, reads it back and adds a little output.
  const cost = (out: number, repair: boolean) => (input * m.price.cacheWrite + out * m.price.output + (repair ? input * m.price.cacheRead + 5000 * m.price.output : 0)) / 1e6;
  return {
    inputTokens: input, counted: counted !== undefined, outputLow, outputHigh,
    costLow: cost(outputLow, false), costHigh: cost(outputHigh, true),
    minutesLow: Math.max(1, Math.round(outputLow / m.tokensPerSecond / 60)), minutesHigh: Math.max(2, Math.round((outputHigh + 5000) / m.tokensPerSecond / 60)),
    scan,
  };
}

/** Asks Anthropic's free token counter how big the first request is; null when it cannot (no key, offline). */
export async function countGuideTokens(paper: Paper, model: GuideModel, text: string, pdf: string | null): Promise<number | null> {
  const key = getApiKey();
  if (!key) return null;
  try {
    const src: Source = { paper, text, pdf, shortlist: shortlistFor(paper, text) };
    const { system, messages } = request(src, model, WRITE, MAX_TOKENS);
    const r = await client(key).beta.messages.countTokens({ model, system, messages });
    return r.input_tokens + 900; // the schema is not counted here
  } catch {
    return null;
  }
}

// ── the run ──────────────────────────────────────────────────────────────────

export type RunStage = 'preparing' | 'reading' | 'writing' | 'checking' | 'repairing' | 'saving' | 'error';
export interface GuideRun {
  paperId: string;
  model: GuideModel;
  stage: RunStage;
  /** The part of the guide being written now, e.g. "the context". */
  part: string;
  startedAt: number;
  words: number;
  sections: number;
  notes: number;
  problems: number;
  error?: string;
}

const runs = new Map<string, { view: GuideRun; abort: AbortController }>();
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const update = (paperId: string, patch: Partial<GuideRun>) => {
  const r = runs.get(paperId);
  if (!r) return;
  r.view = { ...r.view, ...patch };
  emit();
};
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

/** The run for this paper, if one is going (or has just failed), kept across tab switches. */
export function useGuideRun(paperId: string) {
  return useSyncExternalStore(subscribe, () => runs.get(paperId)?.view ?? null);
}
export const guideRunFor = (paperId: string) => runs.get(paperId)?.view ?? null;

/** Stops a run (the request is aborted) or clears a failed one. */
export function cancelGuideRun(paperId: string) {
  const r = runs.get(paperId);
  if (!r) return;
  r.abort.abort();
  runs.delete(paperId);
  emit();
}

/** The parts of a guide in the order the schema writes them, for the progress line. */
const PARTS: [RegExp, string][] = [
  [/"tldr"\s*:/, 'the summary'], [/"context"\s*:/, 'the context'], [/"contributions"\s*:/, 'the contributions'], [/"sections"\s*:/, 'the sections'],
  [/"evaluation"\s*:/, 'the evaluation'], [/"strengths"\s*:/, 'the strengths'], [/"weaknesses"\s*:/, 'the weaknesses'], [/"hindsight"\s*:/, 'the hindsight'],
  [/"future"\s*:/, 'a redesign for today'], [/"terms"\s*:/, 'the key terms'], [/"questions"\s*:/, 'the interview questions'], [/"related"\s*:/, 'the connections'],
];
export function progressOf(json: string) {
  let part = '';
  for (const [re, label] of PARTS) if (re.test(json)) part = label;
  return {
    part,
    sections: (json.match(/"summary"\s*:/g) ?? []).length,
    notes: (json.match(/"quote"\s*:/g) ?? []).length,
    words: (json.match(/[A-Za-z][A-Za-z'-]*/g) ?? []).length,
  };
}

type Usage = GuideMeta['usage'];
const addUsage = (a: Usage, u: Anthropic.Beta.BetaUsage): Usage => ({
  input: a.input + (u.input_tokens ?? 0), cacheWrite: a.cacheWrite + (u.cache_creation_input_tokens ?? 0),
  cacheRead: a.cacheRead + (u.cache_read_input_tokens ?? 0), output: a.output + (u.output_tokens ?? 0),
});
export const costOf = (model: string, u: Usage) => {
  const p = modelInfo(model).price;
  return (u.input * p.input + u.cacheWrite * p.cacheWrite + u.cacheRead * p.cacheRead + u.output * p.output) / 1e6;
};

class RunError extends Error {}

/** One streamed call; returns the parsed JSON and the final message. */
async function call(key: string, body: ReturnType<typeof request>, signal: AbortSignal, onJson: (soFar: string) => void, onThinking: () => void) {
  const stream = client(key).beta.messages.stream(body, { signal, timeout: 30 * 60 * 1000 });
  let json = '';
  let last = 0;
  for await (const event of stream) {
    if (event.type === 'content_block_start' && (event.content_block as { type: string }).type === 'fallback') json = '';
    if (event.type === 'content_block_delta') {
      if (event.delta.type === 'text_delta') {
        json += event.delta.text;
        if (Date.now() - last > 250) { last = Date.now(); onJson(json); }
      } else if (event.delta.type === 'thinking_delta' || event.delta.type === 'signature_delta') onThinking();
    }
  }
  const final = await stream.finalMessage();
  if (final.stop_reason === 'refusal') throw new RunError('Claude declined to write a guide for this paper.');
  if (final.stop_reason === 'max_tokens') throw new RunError('The guide ran past the output limit. Try again, or try the other model.');
  // The answer is the text after the last fallback switch (a declined attempt's partial text comes before it).
  const blocks = final.content as { type: string; text?: string }[];
  const from = blocks.map((b) => b.type).lastIndexOf('fallback') + 1;
  const text = blocks.slice(from).filter((b) => b.type === 'text').map((b) => b.text ?? '').join('');
  let parsed: { guide: Guide | null; patches: GuidePatch[] };
  try { parsed = JSON.parse(text); } catch { throw new RunError('Claude\'s answer could not be read. Try again.'); }
  return { parsed, final };
}

export interface StartOptions {
  paper: Paper;
  model: GuideModel;
  /** The paper's text with [Page N] markers, as the reader extracted it. */
  paperText: () => Promise<string>;
  /** The PDF as base64, for scans. */
  paperPdf: () => Promise<string | null>;
}

/** Starts writing a guide (unless one is already being written for this paper). */
export function startGuideRun(opts: StartOptions) {
  const { paper, model } = opts;
  const existing = runs.get(paper.id);
  if (existing && existing.view.stage !== 'error') return;
  const abort = new AbortController();
  runs.set(paper.id, { abort, view: { paperId: paper.id, model, stage: 'preparing', part: '', startedAt: Date.now(), words: 0, sections: 0, notes: 0, problems: 0 } });
  emit();
  run(opts, abort.signal).catch((e) => {
    if (abort.signal.aborted || e instanceof Anthropic.APIUserAbortError) { if (runs.get(paper.id)?.abort === abort) { runs.delete(paper.id); emit(); } return; }
    const message = e instanceof RunError ? e.message : apiErrorMessage(e) ?? 'Something went wrong while writing the guide. Try again.';
    if (!(e instanceof RunError) && !apiErrorMessage(e)) console.error(e);
    update(paper.id, { stage: 'error', error: message });
  });
}

async function run({ paper, model, paperText, paperPdf }: StartOptions, signal: AbortSignal) {
  const key = getApiKey();
  if (!key) throw new RunError('Add your Anthropic API key first.');
  const text = await paperText();
  const scan = isScan(text);
  const pdf = scan ? await paperPdf() : null;
  if (scan && !pdf) throw new RunError('This PDF is a scan too large to send (over 24 MB).');
  if (signal.aborted) return;
  const pages = splitPages(text);
  const src: Source = { paper, text, pdf, shortlist: shortlistFor(paper, text) };
  const known = new Set(papers.map((p) => p.id));
  const opts = { known, garbled: scan, fix: true, selfId: paper.id };
  update(paper.id, { stage: 'reading' });

  // 1. The guide.
  let usage: Usage = { input: 0, cacheWrite: 0, cacheRead: 0, output: 0 };
  const first = await call(key, request(src, model, WRITE, MAX_TOKENS), signal,
    (json) => update(paper.id, { stage: 'writing', ...progressOf(json) }), () => {});
  usage = addUsage(usage, first.final.usage);
  const raw = first.parsed.guide;
  if (!raw || !Array.isArray(raw.sections)) throw new RunError('Claude\'s answer had no guide in it. Try again.');
  let guide: Guide = { ...raw, id: paper.id, version: 2, ...(scan ? { textLayer: 'garbled' as const } : {}) };
  polishGuide(guide);
  pruneLinks(guide, known, paper.id);
  update(paper.id, { stage: 'checking', ...progressOf(JSON.stringify(guide)) });
  const check = checkGuide(guide, pages, opts);

  // 2. One repair pass, reading the paper from the cache.
  let repaired = false;
  if (check.errors.length) {
    update(paper.id, { stage: 'repairing', problems: check.errors.length });
    const fix = await call(key, request(src, model, REPAIR(repairBrief(guide, check.errors)), REPAIR_MAX_TOKENS), signal, () => {}, () => {});
    usage = addUsage(usage, fix.final.usage);
    guide = applyPatches(guide, fix.parsed.patches ?? []).guide;
    polishGuide(guide);
    pruneLinks(guide, known, paper.id);
    repaired = true;
    // Moves notes whose quote the repair put on another page.
    checkGuide(guide, pages, opts);
  }

  // 3. Notes that still cannot be found on their page are dropped; anything else left over is noted, not fatal.
  const dropped = dropUnanchored(guide, pages, scan);
  guide.sections = guide.sections.filter((s) => s.title && s.summary);
  if (!guide.tldr || !guide.sections.length) throw new RunError('Claude\'s guide came back incomplete. Try again.');
  const final = checkGuide(guide, pages, opts);
  if (signal.aborted) return;
  update(paper.id, { stage: 'saving' });
  const meta: GuideMeta = {
    model, servedBy: first.final.model !== model ? first.final.model : undefined, createdAt: new Date().toISOString(), usage,
    cost: costOf(model, usage), repaired, dropped, words: final.words,
    warnings: [...final.errors.map((e) => `${e.path}: ${e.message}`), ...final.warnings],
  };
  await saveOwnGuide({ paperId: paper.id, guide, meta });
  runs.delete(paper.id);
  emit();
}
