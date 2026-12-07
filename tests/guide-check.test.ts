/** Generated reading guides: the in-browser checker, the anchor fixer, the style polish and the repair patches. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Guide, GuideNote } from '../src/lib/papers/guide';
import {
  applyPatches, checkGuide, dropUnanchored, polishGuide, polishText, pruneLinks, repairBrief, shortlistCatalog, splitPages, wordCount,
} from '../src/lib/papers/guideCheck';
import { guessFromFirstPage } from '../src/lib/papers/mine';

// A made-up three-page paper about a log-structured cache.
const PAGES = [
  'Lumen: a log structured cache for flash\nWe present Lumen, a cache that writes every update to an append only log on flash.\n'
    + 'Random writes wear flash quickly, so Lumen batches them into large sequential segments. '.repeat(4),
  '3 Design\nEach segment holds sixty four megabytes of objects and a small index at its tail.\n'
    + 'Garbage collection copies live objects forward when a segment is mostly dead. '.repeat(4),
  '5 Evaluation\nOn our production trace Lumen cuts flash writes by a factor of nine.\n'
    + 'We compare against a hash table cache that updates objects in place. '.repeat(4),
];
const TEXT = PAGES.map((p, i) => `[Page ${i + 1}]\n${p}`).join('\n\n');
const words = (n: number, w = 'word') => Array.from({ length: n }, () => w).join(' ');
const noteText = words(40, 'detail');
const note = (page: number, quote: string, kind: GuideNote['kind'] = 'key'): GuideNote => ({ page, quote, kind, note: noteText });

function goodGuide(): Guide {
  return {
    id: 'mine-test', version: 2,
    tldr: 'Lumen is a flash cache that turns random writes into a sequential log, cutting wear by nine times.',
    why: 'Flash caches sit in front of most large services today, and write amplification decides their cost.',
    context: words(300), evaluation: words(200), hindsight: words(260), future: words(160),
    contributions: ['A log structured flash cache.', 'A segment collector.', 'A production evaluation.'],
    sections: [
      { title: '1 Introduction', page: 1, summary: 'Why flash wears.', notes: [note(1, 'writes every update to an append only log on flash'), note(1, 'batches them into large sequential segments', 'method'), note(1, 'a cache that writes every update', 'critique')] },
      { title: '3 Design', page: 2, summary: 'Segments and their index.', notes: [note(2, 'holds sixty four megabytes of objects', 'definition'), note(2, 'copies live objects forward when a segment is mostly dead', 'critique'), note(2, 'a small index at its tail', 'method')] },
      { title: '5 Evaluation', page: 3, summary: 'The trace replay.', notes: [note(3, 'cuts flash writes by a factor of nine', 'result'), note(3, 'a hash table cache that updates objects in place', 'hindsight')] },
    ],
    strengths: [1, 2, 3].map((i) => ({ point: `S${i}`, detail: words(25) })),
    weaknesses: [1, 2, 3, 4].map((i) => ({ point: `W${i}`, detail: words(25) })),
    questions: [1, 2, 3, 4, 5, 6].map((i) => ({ q: `Q${i}?`, a: words(40) })),
    terms: [{ term: 'Segment', meaning: 'A 64 MB unit of the log.' }],
    related: [{ id: 'known-paper', why: 'Also a log.' }],
    refs: ['known-paper'],
  };
}
const known = new Set(['known-paper', 'other-paper']);

test('splitPages: reads the [Page N] markers back into page texts', () => {
  const pages = splitPages(TEXT);
  assert.equal(pages.length, 3);
  assert.ok(pages[1].startsWith('3 Design'));
  assert.ok(!pages[0].includes('[Page'));
});

test('checkGuide: a good guide passes; counts, words and kinds are reported', () => {
  const r = checkGuide(goodGuide(), splitPages(TEXT), { known });
  assert.deepEqual(r.errors, []);
  assert.equal(r.notes, 8);
  assert.ok(r.words > 1000);
});

test('checkGuide: required fields, word ranges, counts, note kinds and banned words are errors', () => {
  const g = goodGuide();
  g.context = words(100);
  g.weaknesses = g.weaknesses!.slice(0, 2);
  g.questions = [{ q: 'Too short?', a: 'Yes.' }, ...g.questions.slice(1)];
  g.sections[0].notes[0].kind = 'praise' as GuideNote['kind'];
  g.sections[1].notes[0].note = 'Too short.';
  g.why = 'This is a crucial paper — read it before anything else on flash caches.';
  const r = checkGuide(g, splitPages(TEXT), { known });
  const paths = r.errors.map((e) => e.path);
  assert.ok(paths.includes('context'), 'context below 250 words');
  assert.ok(r.errors.some((e) => e.path === 'weaknesses' && e.type === 'count'));
  assert.ok(paths.includes('questions.0'), 'an answer under 35 words');
  assert.ok(r.errors.some((e) => e.path === 'sections.0.notes.0' && /kind/.test(e.message)));
  assert.ok(r.errors.some((e) => e.path === 'sections.1.notes.0' && /words/.test(e.message)));
  assert.ok(r.errors.some((e) => e.path === 'why' && e.type === 'style'), 'dash and banned word');
});

test('checkGuide: unknown links are warnings, and pruneLinks drops them and links to the paper itself', () => {
  const g = goodGuide();
  g.refs = ['known-paper', 'made-up-2020', 'mine-test'];
  g.related.push({ id: 'made-up-2020', why: 'Invented.' });
  g.sections[0].notes[0].refs = ['made-up-2020', 'other-paper'];
  const r = checkGuide(g, splitPages(TEXT), { known, selfId: 'mine-test' });
  assert.ok(r.warnings.some((w) => /made-up-2020/.test(w)));
  pruneLinks(g, known, 'mine-test');
  assert.deepEqual(g.refs, ['known-paper']);
  assert.deepEqual(g.related.map((r) => r.id), ['known-paper']);
  assert.deepEqual(g.sections[0].notes[0].refs, ['other-paper']);
});

test('anchors: a quote on exactly one other page moves there; a missing or ambiguous quote is an anchor error', () => {
  const g = goodGuide();
  g.sections[1].notes[0].page = 3; // really on page 2: moved
  g.sections[2].notes[0].quote = 'Lumen invents a quote that is on no page at all'; // not found
  g.sections[0].notes[2].quote = 'Lumen'; // too short to anchor
  const pages = splitPages(TEXT);
  const r = checkGuide(g, pages, { known, fix: true });
  assert.equal(r.moved, 1);
  assert.equal(g.sections[1].notes[0].page, 2);
  const anchors = r.errors.filter((e) => e.type === 'anchor').map((e) => e.path).sort();
  assert.deepEqual(anchors, ['sections.0.notes.2', 'sections.2.notes.0']);
  // Spacing, case and punctuation do not matter, as in the reader's own matcher.
  const h = goodGuide();
  h.sections[2].notes[0].quote = 'Cuts  FLASH writes, by a factor-of nine';
  assert.equal(checkGuide(h, pages, { known }).errors.filter((e) => e.type === 'anchor').length, 0);
});

test('anchors: without fix, a quote on another page is reported, not moved', () => {
  const g = goodGuide();
  g.sections[1].notes[0].page = 3;
  const r = checkGuide(g, splitPages(TEXT), { known });
  assert.equal(g.sections[1].notes[0].page, 3);
  assert.ok(r.errors.some((e) => e.path === 'sections.1.notes.0' && /on pages 2/.test(e.message)));
});

test('dropUnanchored: keeps notes found on their page, moves single matches, drops the rest', () => {
  const g = goodGuide();
  g.sections[0].notes[1].page = 2; // on page 1 only: kept and moved back
  g.sections[2].notes[1].quote = 'nothing like this appears in the paper text';
  const dropped = dropUnanchored(g, splitPages(TEXT));
  assert.equal(dropped, 1);
  assert.equal(g.sections[0].notes[1].page, 1);
  assert.equal(g.sections[2].notes.length, 1);
  // A scan (no text layer) keeps every note: there is nothing to check quotes against.
  const s = goodGuide();
  s.sections[2].notes[1].quote = 'nothing like this appears in the paper text';
  assert.equal(dropUnanchored(s, splitPages(TEXT), true), 0);
});

test('a scan skips the quote checks, as the catalogue checker does', () => {
  const g = goodGuide();
  g.sections[0].notes[0].quote = 'a phrase read from a page image';
  assert.equal(checkGuide(g, ['', '', ''], { known, garbled: true }).errors.filter((e) => e.type === 'anchor').length, 0);
});

test('polish: dashes become commas or "to", banned words become plain ones, quotes are untouched', () => {
  assert.equal(polishText('It was 2014–2016. The log — not the index — matters.'), 'It was 2014 to 2016. The log, not the index, matters.');
  assert.equal(polishText('Moreover, a crucial and robust design leverages flash.'), 'Also, a key and resilient design uses flash.');
  assert.equal(polishText("It's worth noting that writes dominate."), 'Writes dominate.');
  const g = goodGuide();
  g.hindsight = `${words(250)} — a pivotal landscape.`;
  g.sections[0].notes[0].quote = 'writes every update to an append only log on flash';
  polishGuide(g);
  assert.ok(!/[—–]|pivotal|landscape/.test(g.hindsight!));
  assert.equal(checkGuide(g, splitPages(TEXT), { known }).errors.filter((e) => e.type === 'style').length, 0);
});

test('applyPatches: replaces a note, drops a note, appends one, edits text and sets fields; bad patches are skipped', () => {
  const g = goodGuide();
  const fixed = { page: 3, quote: 'cuts flash writes by a factor of nine', kind: 'result', note: noteText, refs: [] };
  const { guide, applied, skipped } = applyPatches(g, [
    { path: 'sections.0.notes.2', find: '', replace: '', value_json: JSON.stringify({ ...fixed, page: 1, quote: 'a cache that writes every update' }) },
    { path: 'sections.2.notes.1', find: '', replace: '', value_json: 'null' },
    { path: 'sections.2.notes.new', find: '', replace: '', value_json: JSON.stringify(fixed) },
    { path: 'why', find: 'most large services', replace: 'most big services', value_json: '' },
    { path: 'context', find: '', replace: '', value_json: JSON.stringify(words(320)) },
    { path: 'context', find: '', replace: '', value_json: '[1, 2]' }, // wrong shape
    { path: 'secrets', find: '', replace: '', value_json: '"x"' }, // unknown path
    { path: 'sections.1.notes.0', find: '', replace: '', value_json: '{"note": "no quote"}' }, // not a note
    { path: 'tldr', find: 'not there', replace: 'x', value_json: '' }, // find misses
  ]);
  assert.equal(applied, 5);
  assert.deepEqual(skipped, ['context', 'secrets', 'sections.1.notes.0', 'tldr']);
  assert.equal(guide.sections[2].notes.length, 2, 'one dropped, one appended');
  assert.equal(guide.sections[2].notes[1].quote, fixed.quote);
  assert.match(guide.why, /most big services/);
  assert.equal(wordCount(guide.context), 320);
  assert.equal(g.sections[2].notes.length, 2, 'the original guide is untouched');
  assert.equal(g.sections[2].notes[1].kind, 'hindsight');
});

test('repairBrief: lists each problem with the fragment it is about', () => {
  const g = goodGuide();
  g.sections[2].notes[0].quote = 'an invented quote nowhere in the text';
  g.context = words(50);
  const brief = repairBrief(g, checkGuide(g, splitPages(TEXT), { known }).errors);
  assert.match(brief, /path: sections\.2\.notes\.0/);
  assert.match(brief, /an invented quote nowhere in the text/);
  assert.match(brief, /path: context\n {2}problem: 50 words/);
});

test('shortlistCatalog: papers the text names or shares rare words with come first; books and the paper itself are left out', () => {
  const catalog = [
    { id: 'lfs-1992', short: 'LFS', title: 'The Design and Implementation of a Log-Structured File System', year: 1992, abstract: 'A log-structured file system writes all modifications to disk sequentially in a log, with segment cleaning.' },
    { id: 'gfs-2003', short: 'GFS', title: 'The Google File System', year: 2003, abstract: 'A scalable distributed file system for large data-intensive applications.' },
    { id: 'raft-2014', short: 'Raft', title: 'In Search of an Understandable Consensus Algorithm', year: 2014, abstract: 'Raft is a consensus algorithm for managing a replicated log.' },
    { id: 'flash-book', short: 'Flash', title: 'A Book About Flash Segments', year: 2020, kind: 'book', abstract: 'flash segments flash segments' },
    { id: 'lumen-self', short: 'Lumen', title: 'Lumen: a log structured cache for flash', year: 2024 },
  ];
  const text = `${TEXT}\nReferences\n[3] M. Rosenblum. The design and implementation of a log-structured file system. SOSP 1991.`;
  const list = shortlistCatalog(text, catalog, { selfTitle: 'Lumen: a log structured cache for flash' });
  assert.equal(list[0].id, 'lfs-1992');
  assert.ok(!list.some((p) => p.id === 'flash-book' || p.id === 'lumen-self'));
  assert.ok(list.length <= 3);
});

test('guessFromFirstPage: the title is the largest type at the top, authors the name lines under it', () => {
  const H = 792;
  const item = (str: string, y: number, size: number) => ({ str, transform: [size, 0, 0, size, 72, y], height: size });
  const r = guessFromFirstPage([
    item('In Search of an Understandable', 700, 17), item('Consensus Algorithm', 680, 17),
    item('Diego Ongaro and John Ousterhout', 650, 12), item('Stanford University', 636, 11),
    item('Abstract', 600, 10), item('Raft is a consensus algorithm for managing a replicated log. It produces a result equivalent to Paxos.', 588, 9),
    item('1 Introduction', 560, 10), item('USENIX ATC 2014', 40, 8),
  ], H);
  assert.equal(r.title, 'In Search of an Understandable Consensus Algorithm');
  assert.equal(r.authors, 'Diego Ongaro and John Ousterhout');
  assert.equal(r.year, 2014);
  assert.match(r.abstract, /^Raft is a consensus algorithm/);
});
