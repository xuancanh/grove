/** Outlines: numbering, the clean-up of detected headings, matching guide sections, and the section being read. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { confident, currentEntry, entryAt, guideSectionFor, numbering, outlineFor, pdfOutline, tidyDetected, type OutlineEntry } from '../src/lib/papers/outline';
import type { Guide } from '../src/lib/papers/guide';

test('numbering: depth from arabic, roman, letter and appendix numbers', () => {
  assert.deepEqual(numbering('3 Design'), { num: '3', depth: 0, kind: 'arabic' });
  assert.deepEqual(numbering('5.4.2 Committing entries'), { num: '5.4.2', depth: 2, kind: 'arabic' });
  assert.deepEqual(numbering('1. INTRODUCTION'), { num: '1', depth: 0, kind: 'arabic' });
  assert.deepEqual(numbering('IV. NON EXHAUSTIVE SEARCH'), { num: 'IV', depth: 0, kind: 'roman' });
  assert.equal(numbering('B. Indexing structure')?.kind, 'letter');
  assert.equal(numbering('Appendix A Proofs')?.kind, 'appendix');
  assert.equal(numbering('Introduction'), null);
});

test('detected headings: running heads, captions, cover lines and stray numbers are dropped; nesting follows numbering', () => {
  const f = (title: string, page: number, level = 2) => ({ title, page, level });
  const out = tidyDetected([
    f('This paper is included in the Proceedings of USENIX ATC', 1), f('Abstract', 2), f('1 Introduction', 2),
    f('Figure 3: Server states', 3), f('2 Background', 3), f('Results', 3), f('2.1 Model', 3, 3), f('64 bits per entry', 4),
    f('3 Design', 4), f('3.1 Leader', 4, 3), f('3.1.1 Terms', 5, 4), f('Distributed Systems Journal', 5), f('Distributed Systems Journal', 6),
    f('Distributed Systems Journal', 7), f('1 A list item that reads like a heading', 7), f('References', 8),
  ]);
  assert.deepEqual(out.map((e) => [e.title, e.depth]), [
    ['Abstract', 0], ['1 Introduction', 0], ['2 Background', 0], ['2.1 Model', 1], ['3 Design', 0], ['3.1 Leader', 1], ['3.1.1 Terms', 2], ['References', 0],
  ]);
  // Hyphenated line breaks in a heading are rejoined.
  assert.equal(tidyDetected([f('1 Intro', 1), f('2 Model', 1), f('3 Design', 2), f('4. WHEN DO BAD ESTI- MATES MATTER', 2)])[3].title, '4. WHEN DO BAD ESTIMATES MATTER');
});

test('a detected outline replaces the guide list only when numbered and complete', () => {
  const e = (title: string): OutlineEntry => ({ title, page: 1, depth: 0 });
  assert.ok(confident(['Abstract', '1 A', '2 B', '3 C', '4 D', 'References'].map(e), 5));
  assert.ok(!confident(['Two Models', 'Empirical Support', 'Conclusions'].map(e), 3));
  assert.ok(!confident(['1 A', '2 B', '3 C', '4 D'].map(e), 12));
});

const guide = {
  sections: [
    { title: 'Abstract and 1 Introduction', page: 2, summary: 'intro', notes: [] },
    { title: '5 The Raft consensus algorithm and 5.1 Raft basics', page: 4, summary: 'raft', notes: [] },
    { title: '5.2 Leader election', page: 6, summary: 'election', notes: [] },
    { title: '5.5 Follower and candidate crashes and 5.6 Timing and availability', page: 10, summary: 'timing', notes: [] },
    { title: '5.1 to 5.3 Microbenchmarks, availability and TrueTime', page: 12, summary: 'range', notes: [] },
  ],
} as unknown as Guide;

test('guide sections match headings by number, number range or words, with a parent fallback', () => {
  assert.deepEqual(guideSectionFor(guide, '5.2 Leader election', 6), { index: 2, parent: false });
  assert.deepEqual(guideSectionFor(guide, '5.6 Timing and availability', 10), { index: 3, parent: false });
  assert.deepEqual(guideSectionFor(guide, '5.1 Raft basics', 6), { index: 1, parent: false });
  assert.deepEqual(guideSectionFor(guide, '5.2.1 Terms', 6), { index: 2, parent: true });
  assert.deepEqual(guideSectionFor(guide, 'Introduction', 2), { index: 0, parent: false });
  assert.equal(guideSectionFor(guide, 'Acknowledgements', 15), null);
});

test('the section being read and the heading under a click', () => {
  const entries: OutlineEntry[] = [
    { title: 'A', page: 1, depth: 0, y: 0.1, box: [0.1, 0.1, 0.3, 0.02] },
    { title: 'B', page: 2, depth: 0, y: 0.5, box: [0.5, 0.5, 0.3, 0.02] },
    { title: 'C', page: 2, depth: 1, y: 0.8 },
  ];
  assert.equal(currentEntry(entries, 1, 0.05), -1);
  assert.equal(currentEntry(entries, 2, 0.3), 0);
  assert.equal(currentEntry(entries, 2, 0.6), 1);
  assert.equal(currentEntry(entries, 3, 0), 2);
  assert.equal(entryAt(entries, 2, 0.6, 0.51), 1);
  assert.equal(entryAt(entries, 2, 0.2, 0.51), -1);
});

test('a PDF outline resolves named and explicit destinations to pages and heights, and unwraps a title entry', async () => {
  const doc = {
    numPages: 3,
    getPage: async () => ({ view: [0, 0, 600, 800], getViewport: () => ({ width: 600, height: 800 }), getTextContent: async () => ({ items: [], styles: {} }) }),
    getOutline: async () => [{ title: 'The paper', dest: null, items: [
      { title: 'Intro', dest: 'sec1', items: [] },
      { title: 'Design ', dest: [{ num: 9 }, { name: 'XYZ' }, 0, 600, 0], items: [{ title: 'Details', dest: [{ num: 9 }, { name: 'FitH' }, 200], items: [] }] },
    ] }],
    getDestination: async () => [{ num: 5 }, { name: 'Fit' }],
    getPageIndex: async (ref: unknown) => ((ref as { num: number }).num === 5 ? 0 : 2),
  };
  assert.deepEqual(await pdfOutline(doc), [
    { title: 'Intro', page: 1, depth: 0 },
    { title: 'Design', page: 3, depth: 0, y: 0.25 },
    { title: 'Details', page: 3, depth: 1, y: 0.75 },
  ]);
});

test('a couple of cover-page bookmarks do not replace the guide sections', async () => {
  const open = (titles: string[]) => ({
    numPages: 9,
    getPage: async () => ({ view: [0, 0, 600, 800], getViewport: () => ({ width: 600, height: 800 }), getTextContent: async () => ({ items: [], styles: {} }) }),
    getOutline: async () => titles.map((title, i) => ({ title, dest: [i, { name: 'Fit' }], items: [] })),
    getDestination: async () => null,
    getPageIndex: async () => 0,
  });
  const long = { ...guide, sections: Array.from({ length: 9 }, (_, i) => ({ title: `${i + 1} Part`, page: i + 1, summary: '', notes: [] })) } as unknown as Guide;
  const source = async (key: string, titles: string[]) => (await outlineFor(key, open(titles), {} as never, Promise.resolve(long), () => true))?.source;
  assert.equal(await source('stub', ['Copyright notice', 'ERL-85-95']), 'guide');
  assert.equal(await source('real', ['Intro', 'Design', 'Results', 'Conclusion']), 'pdf');
});
