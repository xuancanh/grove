/** Papers: catalog shape, highlight geometry, and the on-device store (fake-indexeddb). */
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../src/assets/papers.json' with { type: 'json' };
import {
  _resetPapersDb, addAnnotation, allStates, annotationsFor, createList, deleteAnnotation, deleteList, getList, getNote, getState,
  moveAliasedPapers, notesMarkdown, recordProgress, saveNote, setInList, setStatus, toPageRects, updateAnnotation,
  type MinePaper,
} from '../src/lib/papers/store';
import { readingPapers } from '../src/lib/papers/reading';

test('catalog: unique ids, known topics, PDF sources are web addresses (the worker fetches them server-side) and public facts only', () => {
  const ids = new Set(catalog.papers.map((p) => p.id));
  assert.equal(ids.size, catalog.papers.length);
  const topics = new Set(catalog.topics.map((t) => t.id));
  for (const p of catalog.papers as Record<string, unknown>[]) {
    assert.ok(topics.has(p.topicId as string), `${p.id} topic`);
    assert.ok(p.title && p.short, `${p.id} title`);
    if (p.pdfSource) assert.match(p.pdfSource as string, /^https?:\/\//, `${p.id} pdf`);
    for (const key of ['problem', 'idea', 'stillTrue']) assert.equal(p[key], undefined, `${p.id} carries no critique text`);
  }
  const onlyPapers = catalog.papers.filter((p) => (p as { kind?: string }).kind !== 'book');
  assert.ok(onlyPapers.filter((p) => p.pdfSource).length / onlyPapers.length > 0.9, 'most papers have a PDF');
  for (const b of catalog.papers.filter((p) => (p as { kind?: string }).kind === 'book') as Record<string, unknown>[]) {
    assert.ok(b.pdfSource || b.readUrl, `${b.id} can be read somewhere`);
    if (b.redistributable) assert.match(String(b.licence), /^(CC|Creative Commons|MIT|Apache|ISC|GFDL|GNU|public domain|Open Publication|Open Software)/i, `${b.id} licence allows copies`);
  }
});

test('catalog: every paper has a subject, every subject and topic has papers, and added papers say what they are', () => {
  const subjects = new Map(catalog.subjects.map((s) => [s.id, 0]));
  const topics = new Map(catalog.topics.map((t) => [t.id, t as { id: string; label: string; subject?: string }]));
  assert.equal(new Set(catalog.topics.map((t) => t.id)).size, catalog.topics.length);
  for (const p of catalog.papers as { id: string; kind?: string; topicId: string; collections: string[]; note?: string; authors?: string; year?: number | null }[]) {
    const subject = topics.get(p.topicId)?.subject;
    if (p.kind === 'book') { assert.equal(subject, undefined, p.id); continue; }
    assert.ok(subject && subjects.has(subject), `${p.id} subject`);
    subjects.set(subject, subjects.get(subject)! + 1);
    assert.ok(p.authors && p.year, `${p.id} authors and year`);
    if (p.collections.includes('more')) assert.match(p.note ?? '', /^[A-Z0-9].{20,}\.$/, `${p.id} note`);
  }
  for (const [id, count] of subjects) assert.ok(count >= 10, `${id} has ${count}`);
  for (const t of topics.keys()) assert.ok(catalog.papers.some((p) => p.topicId === t), t);
  // The same PDF twice means the same paper twice.
  const pdfs = catalog.papers.map((p) => (p as { pdfSource?: string }).pdfSource?.replace(/v\d+$|\.pdf$/g, '')).filter(Boolean);
  assert.deepEqual(pdfs.filter((u, i) => pdfs.indexOf(u) !== i), []);
});

test('toPageRects: merges a line, splits columns and lines, clips to the page', () => {
  const page = { left: 100, top: 50, width: 600, height: 800 };
  const rects = toPageRects([
    { left: 160, top: 100, width: 100, height: 12 },
    { left: 262, top: 100, width: 80, height: 12 }, // same line, touching: merged
    { left: 160, top: 115, width: 200, height: 12 }, // next line
    { left: 420, top: 100, width: 120, height: 12 }, // other column on the same baseline
    { left: 650, top: 140, width: 200, height: 12 }, // runs off the page edge: clipped
    { left: 10, top: 10, width: 0, height: 0 }, // empty
  ], page);
  assert.equal(rects.length, 4);
  const [first] = rects;
  assert.deepEqual(first, [0.1, 0.0625, 0.3033, 0.015]);
  assert.ok(rects.every(([x, y, w, h]) => x >= 0 && y >= 0 && x + w <= 1.0001 && y + h <= 1.0001));
});

test('store: status, progress, highlights, notes and Markdown export', async () => {
  await _resetPapersDb();
  const id = catalog.papers[0].id;
  await setStatus(id, 'want');
  assert.equal((await getState(id))?.status, 'want');
  await recordProgress(id, 3, 12);
  const st = await getState(id);
  assert.equal(st?.status, 'reading');
  assert.equal(st?.page, 3);

  const a = await addAnnotation({ paperId: id, page: 2, rects: [[0.1, 0.5, 0.3, 0.02]], text: 'second', tag: 'key' });
  await addAnnotation({ paperId: id, page: 1, rects: [[0.1, 0.2, 0.3, 0.02]], text: 'first', tag: 'question' });
  await updateAnnotation(a.id, { note: 'why?', tag: 'doubt' });
  const anns = await annotationsFor(id);
  assert.deepEqual(anns.map((x) => x.text), ['first', 'second'], 'sorted by page');
  assert.equal(anns[1].note, 'why?');

  await saveNote(id, 'The core idea.');
  assert.equal(await getNote(id), 'The core idea.');
  const md = notesMarkdown({ title: 'T', authors: 'A', venue: 'V', year: 2020 }, await getNote(id), anns);
  assert.match(md, /^# T\n\nA, V 2020\n/);
  assert.match(md, /- p\. 2 · Doubt: "second"\n {2}- why\?/);

  await deleteAnnotation(a.id);
  assert.equal((await annotationsFor(id)).length, 1);
  await saveNote(id, '  ');
  assert.equal(await getNote(id), '');
  await setStatus(id, null);
  assert.equal((await allStates()).length, 0);
});

test('aliases: merged ids point at catalog papers, and what the device kept under an old id moves to the new one', async () => {
  const ids = new Set(catalog.papers.map((p) => p.id));
  for (const [from, to] of Object.entries((catalog as { aliases?: Record<string, string> }).aliases ?? {})) {
    assert.ok(!ids.has(from) && ids.has(to), `${from} -> ${to}`);
  }
  await _resetPapersDb();
  const [to, other] = catalog.papers.map((p) => p.id);
  const from = 'old-merged-id-1999';
  await setStatus(to, 'want');
  await recordProgress(from, 4, 10);
  await setStatus(from, 'read');
  await addAnnotation({ paperId: from, page: 4, rects: [[0.1, 0.1, 0.2, 0.02]], text: 'kept', tag: 'key' });
  await saveNote(from, 'old note');
  const list = await createList('L');
  await setInList(list.id, { ref: `paper:${from}`, title: 'Old' }, true);
  await setInList(list.id, { ref: `paper:${other}`, title: 'Other' }, true);
  await setInList(list.id, { ref: `paper:${to}`, title: 'New' }, true);
  await moveAliasedPapers({ [from]: to });
  assert.equal(await getState(from), undefined);
  assert.equal((await getState(to))?.status, 'read', 'the more advanced status wins');
  assert.deepEqual((await annotationsFor(to)).map((a) => a.text), ['kept']);
  assert.equal(await getNote(to), 'old note');
  assert.deepEqual((await getList(list.id))?.items.map((i) => i.ref), [`paper:${to}`, `paper:${other}`], 'renamed in place, no duplicate');
  await _resetPapersDb();
});

test('reading guides: every shipped guide is well formed and links only to catalog papers', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const dir = new URL('../public/guides/', import.meta.url);
  const ids = new Set(catalog.papers.map((p) => p.id));
  const kinds = new Set(['key', 'method', 'result', 'definition', 'limitation', 'context', 'critique', 'hindsight']);
  const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
  const { guideMinutes, guideParts } = await import('../src/lib/papers/guide');
  const order = ['short', 'context', 'why', 'contributions', 'terms', 'chapters', 'evaluation', 'strengths', 'weaknesses', 'hindsight', 'today', 'questions', 'next'];
  for (const f of files) {
    const g = JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
    assert.equal(`${g.id}.json`, f);
    assert.ok(ids.has(g.id), `${g.id} is in the catalog`);
    assert.ok(catalog.papers.find((p) => p.id === g.id)?.guide, `${g.id} is flagged as having a guide`);
    assert.ok(g.tldr && g.why && g.sections.length >= 3 && g.questions.length >= 3, `${g.id} has its parts`);
    for (const s of g.sections) for (const n of s.notes) {
      assert.ok(kinds.has(n.kind), `${g.id} note kind ${n.kind}`);
      assert.ok(n.quote && n.note && n.page >= 1, `${g.id} note complete`);
      for (const r of n.refs ?? []) assert.ok(ids.has(r), `${g.id} ref ${r}`);
    }
    for (const r of g.related) assert.ok(ids.has(r.id), `${g.id} related ${r.id}`);
    assert.deepEqual(guideParts(g).map((p) => p.key), order, `${g.id} has every part, in reading order`);
    assert.ok(g.sections.every((s: { summary: string }) => s.summary), `${g.id} summarises every chapter`);
    assert.ok(guideMinutes(g, true) > guideMinutes(g, false), `${g.id} takes longer with its notes`);
    // Version 2: the critical review parts, answered questions and refs that point into the catalog.
    if (g.version === 2) {
      assert.ok(g.context && g.evaluation && g.hindsight && g.future, `${g.id} has the review parts`);
      assert.ok(g.strengths?.length && g.weaknesses?.length, `${g.id} has strengths and weaknesses`);
      for (const q of g.questions) assert.ok(typeof q === 'object' && q.q && q.a, `${g.id} question has an answer`);
      for (const r of g.refs ?? []) assert.ok(ids.has(r), `${g.id} ref ${r}`);
    }
  }
});

test('ReadableStream async iteration works with the polyfill (Safari lacks it)', async () => {
  const saved = Object.getOwnPropertyDescriptor(ReadableStream.prototype, Symbol.asyncIterator);
  const savedValues = Object.getOwnPropertyDescriptor(ReadableStream.prototype, 'values');
  delete (ReadableStream.prototype as unknown as Record<PropertyKey, unknown>)[Symbol.asyncIterator];
  delete (ReadableStream.prototype as unknown as Record<PropertyKey, unknown>).values;
  try {
    await import(`../src/lib/polyfills.ts?fresh=${Date.now()}`);
    const stream = new ReadableStream<number>({ start(c) { c.enqueue(1); c.enqueue(2); c.enqueue(3); c.close(); } });
    const got: number[] = [];
    for await (const n of stream as unknown as AsyncIterable<number>) got.push(n);
    assert.deepEqual(got, [1, 2, 3]);
    const early = new ReadableStream<number>({ start(c) { c.enqueue(1); c.enqueue(2); } });
    for await (const n of early as unknown as AsyncIterable<number>) { assert.equal(n, 1); break; }
    assert.equal(early.locked, false);
  } finally {
    if (saved) Object.defineProperty(ReadableStream.prototype, Symbol.asyncIterator, saved);
    if (savedValues) Object.defineProperty(ReadableStream.prototype, 'values', savedValues);
  }
});

test('the glossary starts empty and follows the papers on the reading list and in collections', async () => {
  const { followGlossary, loadMyGlossary } = await import('../src/lib/my-glossary');
  const realFetch = globalThis.fetch;
  let fetched = 0;
  globalThis.fetch = (async () => { fetched++; return new Response(JSON.stringify([
    { term: 'Lease', key: 'lease', uses: [{ id: 'gfs-2003', meaning: 'a' }, { id: 'chubby-2006', meaning: 'b' }] },
    { term: 'Tablet', key: 'tablet', uses: [{ id: 'bigtable-2006', meaning: 'c' }] },
  ])); }) as typeof fetch;
  try {
    await _resetPapersDb();
    assert.deepEqual((await loadMyGlossary()).terms, []);
    assert.equal(fetched, 0, 'an empty glossary downloads nothing');
    await setStatus('gfs-2003', 'want');
    assert.deepEqual((await loadMyGlossary()).terms.map((t) => [t.key, t.uses.length]), [['lease', 1]]);
    const list = await createList('Storage');
    await setInList(list.id, { ref: 'paper:bigtable-2006', title: 'Bigtable' }, true);
    await setInList(list.id, { ref: 'pg:11', title: 'Alice' }, true);
    const both = await loadMyGlossary();
    assert.deepEqual(both.terms.map((t) => t.key), ['lease', 'tablet']);
    assert.deepEqual([...both.lists[0].papers], ['bigtable-2006']);
    await deleteList(list.id);
    await setStatus('gfs-2003', null);
    assert.deepEqual((await loadMyGlossary()).terms, []);
  } finally { globalThis.fetch = realFetch; }
  // A guide written for the reader replaces the shipped terms of that paper, and only for followed papers.
  const own = [{ paperId: 'mine-1', guide: { terms: [{ term: 'Lease', meaning: 'mine' }] } }] as unknown as Parameters<typeof followGlossary>[2];
  const all = [{ term: 'Lease', key: 'lease', uses: [{ id: 'mine-1', meaning: 'old' }] }];
  assert.deepEqual(followGlossary(all, new Set(['mine-1']), own)[0].uses, [{ id: 'mine-1', meaning: 'mine' }]);
  assert.deepEqual(followGlossary(all, new Set(), own), []);
});

test('the shelves show papers with a reading state, uploads included, and drop ones that are gone', () => {
  const state = (paperId: string) => ({ paperId, status: 'reading' as const, page: 3, pages: 12, minutes: 4, addedAt: '', lastReadAt: '2026-01-01' });
  const mine = [{ id: 'mine-1', title: 'My upload', authors: 'A. Reader' }] as MinePaper[];
  const shown = readingPapers([state('mapreduce-2004'), state('mine-1'), state('mine-gone'), state('not-a-paper')], mine);
  assert.deepEqual(shown.map((p) => p.id), ['mapreduce-2004', 'mine-1']);
  assert.equal(shown[1].title, 'My upload');
  assert.ok(shown[0].short && shown[0].by);
  assert.equal(shown[0].page, 3);
});
