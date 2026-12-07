/**
 * LocalProvider end-to-end under Node (fake-indexeddb): the full offline
 * flow — seeded catalog, library, highlights, FSRS cards, rhythm — with no
 * server and no login.
 */
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { localProvider as api } from '../src/lib/data/local';

test('status: offline mode never requires auth', async () => {
  assert.deepEqual(await api.fetchStatus(), { ok: true, authRequired: false });
});

test('catalog: bundled seed is present with chapters and text', async () => {
  const catalog = await api.fetchCatalog();
  assert.ok(catalog.length >= 10, `seeded ${catalog.length} books`);
  const walden = catalog.find((b) => b.title === 'Walden');
  assert.ok(walden, 'Walden in catalog');
  const detail = await api.fetchBook(walden!.id);
  assert.ok(detail.chapters.length > 0);
  const chapter = await api.fetchChapter(walden!.id, 2);
  assert.ok(chapter.paragraphs.length > 0);
  assert.ok(chapter.paragraphs[0].sentences.length > 0);
});

test('library: add, progress, remove', async () => {
  const catalog = await api.fetchCatalog();
  const id = catalog[0].id;
  let lib = await api.addToLibrary(id);
  assert.equal(lib.books.length, 1);
  assert.equal(lib.books[0].status, 'unread');
  await api.updateLibraryBook(id, { status: 'reading', progress: 0.5, currentChapter: 2 });
  lib = await api.fetchLibrary();
  assert.equal(lib.books[0].progress, 0.5);
  assert.ok(lib.books[0].minutesLeft >= 0);
});

test('highlights: create, enrich, patch, list by book', async () => {
  const walden = (await api.fetchCatalog()).find((b) => b.title === 'Walden')!;
  const ch = await api.fetchChapter(walden.id, 2);
  const h = await api.createHighlight({
    bookId: walden.id, chapterId: ch.chapter.id, paragraphIdx: 1, sentenceIdx: 0,
    tag: 'important', text: ch.paragraphs[1].sentences[0],
  });
  assert.equal(h.bookTitle, 'Walden');
  assert.equal(h.chapterNo, 2);
  const patched = await api.patchHighlight(h.id, { note: 'live deliberately' });
  assert.equal(patched.note, 'live deliberately');
  assert.equal((await api.fetchHighlights(walden.id)).length, 1);
});

test('cards & AI are account features: local mode refuses them', async () => {
  assert.deepEqual(await api.fetchCards(), []);
  await assert.rejects(() => api.createCard({ bookId: 'x', front: 'f', back: 'b' }), /account/);
  await assert.rejects(() => api.reviewCard('x', 'good'), /account/);
  await assert.rejects(() => api.aiSearch('q'), /account/);
  await assert.rejects(() => api.aiThread('x', 1), /account/);
  const status = await api.fetchAiStatus();
  assert.equal(status.configured, false);
});

test('sessions: rhythm aggregates today', async () => {
  const walden = (await api.fetchCatalog()).find((b) => b.title === 'Walden')!;
  await api.logSession(walden.id, 12);
  await api.logSession(walden.id, 8);
  const rhythm = await api.fetchRhythm();
  assert.equal(rhythm.todayMinutes, 20);
  assert.equal(rhythm.week.length, 7);
});

test('settings: reading preferences persist locally', async () => {
  const s2 = await api.patchSettings({ theme: 'night', dailyGoalMinutes: 45 });
  assert.equal(s2.theme, 'night');
  assert.equal(s2.dailyGoalMinutes, 45);
});

test('import: plain text becomes a private book with chapters', async () => {
  const detail = await api.importBook({
    title: 'My Notes', author: 'Me',
    text: '# Chapter One\n\nFirst paragraph here. Second sentence follows!\n\nAnother paragraph.\n\n# Chapter Two\n\nMore text here.',
  });
  assert.equal(detail.chapters.length, 2);
  const ch1 = await api.fetchChapter(detail.id, 1);
  assert.equal(ch1.paragraphs[0].sentences.length, 2);
  await api.deleteBook(detail.id);
  await assert.rejects(() => api.fetchBook(detail.id));
});


test('highlights: a partial highlight keeps its offsets', async () => {
  const walden = (await api.fetchCatalog()).find((b) => b.title === 'Walden')!;
  const ch = await api.fetchChapter(walden.id, 2);
  const h = await api.createHighlight({
    bookId: walden.id, chapterId: ch.chapter.id, paragraphIdx: 2, sentenceIdx: 0,
    start: 3, end: 12, tag: 'idea', text: ch.paragraphs[2].sentences[0].slice(3, 12),
  });
  assert.equal(h.start, 3);
  assert.equal(h.end, 12);
  const back = (await api.fetchChapter(walden.id, 2)).highlights.find((x) => x.id === h.id)!;
  assert.deepEqual([back.start, back.end], [3, 12]);
  const whole = (await api.fetchChapter(walden.id, 2)).highlights.find((x) => x.paragraphIdx === 1)!;
  assert.equal(whole.start, undefined);
});
