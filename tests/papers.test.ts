/** Papers: catalog shape, highlight geometry, and the on-device store (fake-indexeddb). */
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import catalog from '../src/assets/papers.json' with { type: 'json' };
import {
  _resetPapersDb, addAnnotation, allStates, annotationsFor, deleteAnnotation, getNote, getState,
  notesMarkdown, recordProgress, saveNote, setStatus, toPageRects, updateAnnotation,
} from '../src/lib/papers/store';

test('catalog: unique ids, known topics, PDF sources are https and public facts only', () => {
  const ids = new Set(catalog.papers.map((p) => p.id));
  assert.equal(ids.size, catalog.papers.length);
  const topics = new Set(catalog.topics.map((t) => t.id));
  for (const p of catalog.papers as Record<string, unknown>[]) {
    assert.ok(topics.has(p.topicId as string), `${p.id} topic`);
    assert.ok(p.title && p.short, `${p.id} title`);
    if (p.pdfSource) assert.match(p.pdfSource as string, /^https:\/\//, `${p.id} pdf`);
    for (const key of ['problem', 'idea', 'stillTrue']) assert.equal(p[key], undefined, `${p.id} carries no critique text`);
  }
  assert.ok(catalog.papers.filter((p) => p.pdfSource).length / catalog.papers.length > 0.9, 'most papers have a PDF');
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
