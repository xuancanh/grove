import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import starters from '../src/assets/catalog.json' with { type: 'json' };
import { rolls, shelves } from '../src/lib/curated/shelves';
import software from '../papers-sources/software-papers.json' with { type: 'json' };
import { seCover } from '../src/lib/books/covers';
import { builtInById } from '../src/lib/collections';
import {
  curated, curatedById, featured, findCollections, isPaper, matchesPick, relatedCollections,
  groveCredit, sources, topics, type ReadingPick,
} from '../src/lib/curated';
import { ebookDetails, ebookFor, ebooks, fadedPage } from '../src/lib/curated/ebooks';
import { publicListsCsv } from '../src/lib/curated/export';
import { accessFor, currentRef, externalAction, externalReading, goodreadsUrl, hasOpenFile, openFiles } from '../src/lib/curated/links';
import { ownedEditions } from '../src/lib/curated/owned';
import { volumesFor } from '../src/lib/curated/types';
import { paperById } from '../src/lib/papers/catalog';
import {
  _resetPapersDb, allLists, deleteList, getList, moveInList, saveCollectionCopy, setInList, updateList,
} from '../src/lib/papers/store';

function collection(id: string) {
  const result = curatedById(id);
  assert.ok(result, id);
  return result;
}

test('published lists have one public route per source, with every topic represented up front', () => {
  assert.equal(topics.length, 19);
  assert.equal(new Set(curated.map((c) => c.url)).size, curated.length);
  assert.equal(new Set(curated.map((c) => c.id)).size, curated.length);
  assert.equal(new Set(curated.slice(0, 19).map((c) => c.topic)).size, 19);
  assert.deepEqual(new Set(curated.map((c) => c.topic)), new Set(topics));
  for (const topic of topics) assert.ok(curated.filter((c) => c.topic === topic).length >= 2, topic);
  for (const book of starters) assert.ok(findCollections(book.title).length, book.title);
  for (const c of featured) assert.equal(collection(c.id), c);
  for (const c of curated) {
    assert.equal(collection(c.id), c);
    assert.ok(!builtInById(c.id), c.id);
    assert.match(c.id, /^[a-z0-9-]+$/);
    assert.ok(c.source && c.series && c.scope && c.title);
    // The Red Book's own site does not answer over https.
    if (c.id !== 'red-book-databases') assert.equal(new URL(c.url).protocol, 'https:', c.id);
    assert.ok(c.picks.length >= 3, c.title);
    assert.equal(new Set(c.picks.map((p) => p.ref)).size, c.picks.length, c.id);
    assert.ok(c.picks.every((p) => isPaper(p) === (c.format === 'Papers')), c.id);
    assert.equal(c.inGrove, c.picks.filter((p) => accessFor(p.ref) === 'In Grove').length);
    assert.equal(Object.values(c.access).reduce((n, count) => n + count, 0), c.picks.length);
    const related = relatedCollections(c);
    assert.ok(related.every((other) => other.id !== c.id));
    assert.equal(new Set(related.map((other) => other.topic)).size, 3);
    assert.equal(new Set(related.map((other) => other.source)).size, 3);
  }
  assert.equal(curatedById('list-personal'), undefined);
  assert.equal(curatedById('constructor'), undefined);
});

test('public lists do not repeat the same selection under multiple names', () => {
  const entries = curated.map((list) => new Set(list.picks.map((p) =>
    (p.startAt || p.title).split(':')[0].toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''))));
  for (const [i, left] of entries.entries()) {
    for (const [j, right] of entries.entries()) {
      if (i >= j) continue;
      const common = [...left].filter((title) => right.has(title)).length;
      const union = left.size + right.size - common;
      assert.ok(common / union < 0.5, curated[i].id + ' overlaps ' + curated[j].id);
    }
  }
});

test('short stories, open economics, and DRM-free lists expose direct links and open file filters', () => {
  const stories = collection('classic-short-fiction');
  assert.equal(stories.count, `${stories.picks.length} short stories`);
  assert.equal(stories.inGrove, stories.picks.length - 1);
  assert.ok(findCollections('', '', '', 'Short stories').includes(stories));
  assert.ok(!findCollections('', '', '', 'Books').includes(stories));
  const texts = collection('core-econ');
  assert.equal(texts.access['Free online'], 9);
  assert.equal(texts.picks.filter((p) => externalAction(p.ref) === 'Free EPUB').length, 6);
  assert.ok(findCollections('', 'Business & economics', '', 'All free').includes(texts));
  const drmFreeSciFi = collection('modern-drm-free-scifi');
  assert.equal(drmFreeSciFi.downloadable, drmFreeSciFi.picks.length);
  assert.ok(drmFreeSciFi.picks.every((p) => hasOpenFile(p.ref)));
  const drmFreeSoftware = collection('drm-free-software-classics');
  assert.equal(drmFreeSoftware.downloadable, drmFreeSoftware.picks.length);
  assert.ok(drmFreeSoftware.picks.every((p) => hasOpenFile(p.ref)));
});

test('uploaded files are offered for a matching title and author without changing the public link', () => {
  const book = { id: 'upload-1', title: 'TO KILL A MOCKINGBIRD', author: 'Harper Lee', status: 'reading' as const, ownerId: 'local', currentChapter: 4 };
  const ref = collection('penguin-classics').picks[1].ref;
  const pdf = { id: 'mine-1', title: book.title, authors: book.author };
  assert.equal(ownedEditions([book], [pdf])(ref)?.path, '/read/upload-1/4');
  assert.equal(ownedEditions([book], [], [book])(ref)?.add, undefined);
  assert.equal(ownedEditions([], [], [book])(ref)?.add, book.id);
  assert.equal(ownedEditions([], [pdf])(ref)?.path, '/paper/mine-1');
  assert.equal(ownedEditions([{ ...book, ownerId: null }], [])(ref), undefined);
  assert.equal(ownedEditions([{ ...book, author: 'Someone else' }], [])(ref), undefined);
  assert.equal(ownedEditions([{ ...book, title: book.title + ' Study Guide' }], [])(ref), undefined);
  assert.equal(ownedEditions([book], [])('ebook:constructor'), undefined);
  assert.equal(externalReading(ref), 'https://play.google.com/store/books/details?id=PGR2AwAAQBAJ');
});

test('every advertised 100 has all 100 entries, including books beyond the first page', () => {
  const endings = {
    'guardian-novels': 'True History of the Kelly Gang',
    'guardian-nonfiction': 'King James Bible: The Authorised Version',
    'penguin-classics': 'Hard Times',
    'modern-library-novels': 'The Magnificent Ambersons',
  };
  for (const c of curated.filter((c) => /\b100\b/.test(c.title))) {
    assert.equal(c.picks.length, 100, c.id);
    assert.equal(c.excerpt, undefined);
  }
  for (const [id, last] of Object.entries(endings)) assert.equal(collection(id).picks[99].title, last);
  assert.equal(collection('modern-library-novels').picks[49].title, 'Tropic of Cancer');
  assert.equal(collection('penguin-classics').picks[49].title, 'East of Eden');
  assert.equal(collection('guardian-novels').picks[55].title, 'Brave New World');
  assert.equal(collection('guardian-nonfiction').picks[45].startAt, 'The Waste Land');
});

test('the Guardian 2026 list keeps the corrected ranking', () => {
  const list = collection('guardian-novels-2026');
  assert.equal(list.picks.length, 100);
  assert.ok(!list.excerpt);
  const at = (n: number) => list.picks[n - 1].title;
  assert.equal(at(1), 'Middlemarch');
  assert.equal(at(7), 'War and Peace');
  assert.equal(at(71), 'The Stranger');
  assert.equal(at(78), 'My Ántonia');
  assert.equal(at(100), 'The Road');
});

test('every topic has at least two lists, and the public-domain shelves open in Grove', () => {
  for (const topic of topics) assert.ok(curated.filter((c) => c.topic === topic).length >= 2, topic);
  for (const { id } of shelves) {
    const list = collection(id);
    assert.equal(list.credit === groveCredit, !rolls.has(id), id);
    assert.ok(list.picks.every((p) => p.title && p.by), id);
    if (list.scope.includes('All open in Grove')) assert.equal(list.inGrove, list.picks.length, id);
  }
});

test('the St. John’s list holds only works on the college’s own reading list', () => {
  const titles = collection('st-johns-philosophy').picks.map((p) => p.title);
  for (const title of ['Meditations', 'Utilitarianism', 'Thus Spake Zarathustra', 'Pragmatism', 'An Essay Concerning Human Understanding']) assert.ok(!titles.includes(title), title);
  for (const title of ['Phaedo', 'The Republic', 'Leviathan', 'Ethics']) assert.ok(titles.includes(title), title);
});

test('philosophy covers its main periods and traditions', () => {
  const has = (id: string, ...authors: string[]) => {
    for (const by of authors) assert.ok(collection(id).picks.some((p) => p.by.includes(by)), `${id}: ${by}`);
  };
  assert.equal(collection('plato-dialogues').picks.length, 19);
  has('ancient-philosophy', 'Plato', 'Aristotle', 'Cicero', 'Seneca', 'Epictetus', 'Plotinus');
  has('medieval-philosophy', 'Augustine', 'Averroes', 'Maimonides', 'Aquinas');
  has('early-modern-philosophy', 'Descartes', 'Spinoza', 'Leibniz', 'Berkeley', 'Hume', 'Kant');
  has('modern-philosophy', 'Hegel', 'Schopenhauer', 'Kierkegaard', 'Nietzsche');
  has('twentieth-century-philosophy', 'Heidegger', 'Wittgenstein', 'Beauvoir', 'Rawls');
  has('eastern-philosophy', 'Confucius', 'Laozi', 'Nagarjuna', 'Shankara');
});

test('lists credit the people who chose them', () => {
  const venue = collection('ai-ml-foundations');
  assert.equal(venue.credit, groveCredit);
  assert.equal(collection('guardian-novels').credit, 'The Guardian');
  assert.equal(sources[0], groveCredit);
  assert.ok(!sources.includes(venue.source));
  const own = findCollections('', '', groveCredit);
  assert.ok(own.length > 30 && own.every((c) => c.credit === groveCredit));
  // Papers in the Hall of Fame list have to be on the award's roll. These four were listed by mistake.
  const roll = collection('sigops-hall-of-fame').picks.map((p) => p.ref);
  assert.equal(roll.length, 24);
  for (const name of ['exokernel', 'dryad', 'multikernel', 'arrakis']) assert.ok(!roll.some((ref) => ref.includes(name)), name);
});

test('systems, database, theory, and AI/ML paper shelves resolve cleanly to Grove or open PDFs', () => {
  const inGroveShelves = [
    'distributed-theory-consensus', 'red-book-databases', 'cmu-15721-advanced-db',
    'sigops-hall-of-fame', 'ml-systems-infrastructure', 'vector-search-retrieval',
    'networking-cloud-clusters', 'reliability-observability-verification', 'stream-batch-dataflow',
    'cloud-storage-distributed-sql', 'caching-indexing-structures', 'security-runtimes-p2p',
  ];
  for (const id of inGroveShelves) {
    const list = collection(id);
    assert.equal(list.format, 'Papers', id);
    assert.equal(list.downloadable, list.picks.length, id);
    assert.ok(list.inGrove >= list.picks.length - 1, id);
  }
  for (const id of [
    'ai-ml-foundations', 'deep-learning-architectures', 'reinforcement-learning-planning',
    'computer-vision-generative-ai', 'large-language-models',
  ]) {
    const list = collection(id);
    assert.equal(list.format, 'Papers', id);
    assert.equal(list.downloadable, list.picks.length, id);
    assert.equal(list.inGrove + (list.access['Free online'] ?? 0), list.picks.length, id);
  }
  assert.equal(findCollections('', 'AI & machine learning').length, 8);
  const foundations = collection('distributed-theory-consensus');
  assert.ok(foundations.picks.some((p) => p.ref === 'paper:brewer-s-conjecture-and-the-feasibility-of-cap-2002'));
  assert.ok(foundations.picks.some((p) => p.ref === 'paper:impossibility-of-distributed-consensus-with-one-1985'));
  const tycs = collection('teach-yourself-cs');
  assert.equal(tycs.picks.length, 9);
  assert.equal(tycs.inGrove + (tycs.access['Free online'] ?? 0) + (tycs.access['Buy ebook'] ?? 0), 9);
  assert.equal(tycs.downloadable, 5);
  assert.ok(tycs.picks.filter((p) => accessFor(p.ref) === 'Buy ebook').every((p) => hasOpenFile(p.ref)));
});

test('papers on every list are in the library, and links saved before they joined it still open them', () => {
  const outside = curated.flatMap((c) => c.picks).map((p) => p.ref).filter((ref) => ref.startsWith('source:'));
  // The extended Raft paper: the library holds the conference version.
  assert.deepEqual([...new Set(outside)], ['source:raftExtended']);
  assert.equal(currentRef('source:bert'), 'paper:bert-2019');
  assert.equal(externalReading('source:bert'), undefined);
  assert.equal(accessFor('source:bert'), 'In Grove');
  assert.ok(hasOpenFile('source:bert'));
  for (const ref of ['source:toString', 'source:raftExtended', 'pg:1342']) assert.equal(currentRef(ref), ref);
});

function checkEdition(p: ReadingPick) {
  const ref = p.ref;
  assert.ok(p.title && p.by, ref);
  const volumes = volumesFor(ref);
  const url = externalReading(ref);
  if (volumes) {
    assert.ok(volumes.length > 1);
    for (const part of volumes) checkEdition(part);
  } else if (url) {
    assert.match(url, /^https?:\/\//, ref);
    assert.ok(externalAction(ref));
    assert.notEqual(accessFor(ref), 'In Grove');
    if (ref.startsWith('ebook:')) {
      assert.equal(new URL(url).protocol, 'https:');
      assert.ok(ebookFor(ref)?.vendor);
      assert.doesNotMatch(url, /goodreads\.com|[/?]search[/?]/);
    }
  } else if (ref.startsWith('se:')) {
    const cover = seCover(ref.slice(3));
    assert.match(cover, /^\/covers\/[a-z0-9_-]+\.jpg$/);
    assert.ok(existsSync(new URL('../public' + cover, import.meta.url)), ref);
  } else if (ref.startsWith('pg:')) {
    assert.match(ref, /^pg:[1-9]\d*$/);
  } else {
    assert.match(ref, /^paper:/);
    assert.ok(paperById(ref.slice(6))?.pdfSource, ref);
  }
}

test('every published entry resolves to Grove, a real set of volumes, or a specific external edition', () => {
  for (const list of curated) list.picks.forEach(checkEdition);
  const refs = curated.flatMap((c) => c.picks.flatMap((p) => volumesFor(p.ref) ?? [p])).map((p) => p.ref);
  assert.deepEqual(new Set(refs.filter((ref) => ref.startsWith('ebook:'))), new Set(Object.keys(ebooks).map((key) => 'ebook:' + key)));
  for (const ref of ['ebook:constructor', 'ebook:__proto__', 'source:toString', 'ebook:https://example.org', 'set:unknown']) {
    assert.equal(externalReading(ref), undefined);
    assert.equal(volumesFor(ref), undefined);
  }
  assert.match(ebookDetails('ebook:codeComplete')!, /EPUB & PDF/);
  assert.match(ebookDetails('ebook:alienClay')!, /DRM-free/);
  assert.match(ebookDetails('ebook:ddia')!, /DRM-free/);
  assert.match(ebookDetails('ebook:pragmaticProgrammer')!, /DRM-free/);
  assert.equal(volumesFor(collection('guardian-nonfiction').picks[65].ref)?.length, 4);
  assert.equal(volumesFor('set:sherlockHolmes')?.length, 9);
  assert.equal(accessFor('set:artOfComputerProgramming'), 'Buy ebook');
  assert.equal(accessFor('set:sherlockHolmes'), 'In Grove');
});

test('Open EPUB/PDF includes complete downloadable sets and excludes protected, app-only and unverified editions', () => {
  for (const ref of [
    'ebook:endersGame', 'ebook:ddia', 'ebook:threeBodyProblem', 'ebook:pragmaticProgrammer', 'ebook:howLinuxWorks',
    'ebook:codeComplete', 'set:artOfComputerProgramming', 'set:sherlockHolmes', 'source:raftExtended',
    'pg:1342', 'ebook:algorithmDesignManual',
  ]) assert.ok(hasOpenFile(ref), ref);
  for (const ref of [
    'ebook:toKillAMockingbird', 'ebook:wideSargassoSea', 'ebook:newStoicism',
    'paper:go-2022', 'ebook:unknown',
  ]) assert.ok(!hasOpenFile(ref), ref);
  assert.equal(externalAction('ebook:wideSargassoSea'), 'Borrow ebook');
  assert.equal(externalAction('ebook:bookOfCommonPrayer'), 'Free PDF');
  for (const [id, count] of [['americanDictionaryOfTheEnglishLanguage', 2], ['dictionaryOfTheEnglishLanguage', 2], ['tourThroughTheWholeIslandOf', 4]] as const) {
    const parts = volumesFor('set:' + id)!;
    assert.equal(parts.length, count);
    assert.equal(new Set(parts.map((p) => externalReading(p.ref))).size, count);
    assert.ok(parts.every((p) => externalAction(p.ref) === 'Free PDF'));
    assert.ok(hasOpenFile('set:' + id));
  }
  assert.equal(externalAction('paper:recovery-oriented-computing-roc-motivation-defin-2002'), 'Free PDF');
  assert.equal(volumesFor('set:artOfComputerProgramming')?.length, 4);
  assert.equal(findCollections('To Kill a Mockingbird', '', '', openFiles).length, 0);
  assert.ok(findCollections('Ender’s Game', '', 'Tor Books', openFiles).includes(collection('modern-drm-free-scifi')));
  assert.deepEqual(findCollections('', '', '', openFiles), curated.filter((l) => l.picks.some((p) => hasOpenFile(p.ref))));
  for (const list of curated) {
    assert.equal(list.downloadable, list.picks.filter((p) => hasOpenFile(p.ref)).length);
    for (const p of list.picks) {
      const edition = ebookFor(p.ref);
      if (edition?.vendor === 'Google Play Books') assert.ok(edition.protection, p.ref);
    }
  }
});

test('regional downloads keep the store link and identify the Canadian edition separately', () => {
  const ref = 'ebook:book1984';
  const canada = 'https://www.fadedpage.com/showbook.php?pid=20120511';
  assert.equal(fadedPage(ref), canada);
  assert.equal(accessFor(ref), 'Buy ebook');
  assert.match(ebookDetails(ref)!, /DRM protected/);
  assert.ok(hasOpenFile(ref));
  assert.equal(fadedPage('ebook:toKillAMockingbird'), undefined);
  assert.equal(fadedPage('ebook:__proto__'), undefined);
  assert.equal(fadedPage('paper:book1984'), undefined);
  const sciFi = collection('early-science-fiction');
  assert.ok(findCollections('Faded Page 1984', '', '', openFiles).includes(sciFi));
  assert.ok(!findCollections('1984', '', '', 'All free').includes(sciFi));
  const row = publicListsCsv([sciFi]).split('\r\n').find((s) => s.includes(canada))!;
  assert.ok(row.includes('"Canada"') && row.includes(externalReading(ref)!));
  const regional = Object.keys(ebooks).map((key) => fadedPage('ebook:' + key)).filter(Boolean);
  assert.ok(regional.length >= 28);
  assert.equal(new Set(regional).size, regional.length);
});

test('the source index and CSV cover every public list and preserve one row per published entry', () => {
  const index = readFileSync(new URL('../docs/reading-lists.md', import.meta.url), 'utf8');
  for (const list of curated) {
    assert.ok(index.includes('](' + list.url + ')'), list.title);
    const rows = publicListsCsv([list]).trimEnd().split('\r\n').slice(1);
    assert.equal(rows.length, list.picks.length);
    for (const [i, row] of rows.entries()) {
      const item = list.picks[i];
      assert.ok(row.includes((item.startAt || item.title).replaceAll('"', '""')), item.ref);
      assert.ok(row.includes(list.url));
      if (item.goodreadsId) assert.ok(row.includes(goodreadsUrl(item.goodreadsId)));
      for (const part of volumesFor(item.ref) ?? [item]) {
        const url = externalReading(part.ref);
        if (url) assert.ok(row.includes(url), part.ref);
      }
      assert.doesNotMatch(row, /localhost|127\.0\.0\.1|undefined|\/c\/list-|\/paper\/mine-|\/read\/upload-/);
    }
  }
});

test('one Olano list preserves all original sections and MIT retains the assigned papers', () => {
  const papers = collection('papers-for-software-engineers').picks;
  assert.equal(papers.length, software.length);
  assert.equal(new Set(papers.map((p) => p.section)).size, 20);
  for (const row of software) {
    const ref = row.title === 'The Ubiquitous B-Tree' ? 'paper:the-ubiquitous-b-tree-1979' : 'paper:' + row.id;
    const pick = papers.find((p) => p.ref === ref);
    assert.ok(pick?.section?.startsWith(row.group + '. '), ref);
  }
  assert.equal(papers[2].ref, 'paper:recursive-programming-1960');
  const mit = collection('mit-65840-spring-2026');
  assert.equal(mit.picks.find((p) => p.label === 'Lecture 18')?.ref, 'paper:ownership-2021');
  assert.equal(mit.picks[4].ref, 'source:raftExtended');
  assert.match(externalReading(mit.picks[4].ref)!, /raft-extended\.pdf$/);
});

test('search supports sources, topics, accents, paper names and availability without mixing unrelated works', () => {
  assert.deepEqual(findCollections('MIT raft').map((c) => c.id), ['mit-65840-spring-2026']);
  assert.ok(findCollections('garcia marquez').includes(collection('penguin-classics')));
  assert.ok(findCollections('nineteen eighty-four').includes(collection('early-science-fiction')));
  assert.ok(findCollections('GFS', '', '', 'Papers').includes(collection('mit-65840-spring-2026')));
  assert.ok(findCollections('jane eyre', 'Mystery, thriller & horror', 'Standard Ebooks').includes(collection('gothic-weird-fiction')));
  assert.deepEqual(findCollections('Orwell Gatsby'), []);
  assert.ok(matchesPick(collection('guardian-nonfiction').picks[45], 'TS Eliot'));
  assert.deepEqual(findCollections('To Kill a Mockingbird', '', '', 'In Grove'), []);
  assert.ok(findCollections('Brave New World', '', '', 'Ebook stores').length);
  const free = findCollections('', '', '', 'All free');
  assert.ok(free.includes(collection('yale-plsc-114')));
  assert.ok(free.every((l) => !l.access['Buy ebook'] && !l.access['Borrow ebook']));
});

test('concurrent saves create one private, editable copy without changing or overwriting either list', async () => {
  await _resetPapersDb();
  const original = collection('guardian-nonfiction');
  const before = structuredClone(original);
  const [a, b] = await Promise.all([saveCollectionCopy(original), saveCollectionCopy(original)]);
  assert.equal(a.id, b.id);
  assert.equal((await allLists()).length, 1);
  assert.equal(a.sourceId, original.id);
  assert.equal(a.items.length, 100);
  assert.equal(a.items[45].startAt, 'The Waste Land');
  assert.equal(externalReading(a.items[0].ref), externalReading(original.picks[0].ref));
  assert.equal('url' in a.items[0], false);
  await updateList(a.id, { name: 'My notes' });
  await moveInList(a.id, a.items[0].ref, 1);
  await setInList(a.id, a.items[2], false);
  const saved = await saveCollectionCopy(original);
  assert.equal(saved.name, 'My notes');
  assert.equal(saved.items[0].ref, a.items[1].ref);
  assert.equal(saved.items.length, 99);
  assert.deepEqual(original, before);
  await deleteList(a.id);
  assert.equal(await getList(a.id), undefined);
  assert.notEqual((await saveCollectionCopy(original)).id, a.id);
  await _resetPapersDb();
});
