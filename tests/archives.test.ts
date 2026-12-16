import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  archiveAction, archiveAuthor, archiveLinks, archiveMarkdown, archiveOf, archives, australianFile,
  loadArchive, savedArchives, searchArchive, type Archive,
} from '../src/lib/books/archives';
import { archiveText } from '../src/lib/books/epub';
import { builtInById } from '../src/lib/collections';
import { australianEdition, ebooks, fadedPage } from '../src/lib/curated/ebooks';
import { findCollections } from '../src/lib/curated/index';
import { publicListsCsv } from '../src/lib/curated/export';
import { hasOpenFile } from '../src/lib/curated/links';
import { ownedEditions } from '../src/lib/curated/owned';
import { createList, deleteList, getList, setInList } from '../src/lib/papers/store';

for (const source of Object.keys(archives) as Archive[]) {
  test(source + ' counts only indexed editions and links to the archive that supplies them', async () => {
    const index = await loadArchive(source);
    assert.equal(index, await loadArchive(source));
    assert.equal(archives[source].count, index.size);
    assert.ok(index.size >= (source === 'faded-page' ? 9000 : 5000));
    const card = builtInById(source)!;
    assert.equal(card.kind, source);
    assert.equal(card.count, index.size.toLocaleString('en-US') + ' books');
    assert.deepEqual(card.samples, [...index.values()].slice(0, 5).map((book) => book.title));
    const links = new Set<string>();
    for (const [ref, book] of index) {
      assert.equal(archiveOf(ref), source, ref);
      assert.ok(book.title.trim() && book.author.trim());
      const options = archiveLinks(book);
      assert.ok(options.length);
      assert.equal(options.length, book.files ? Object.keys(book.files).length : 1);
      for (const { url, format } of options) {
        assert.ok(!links.has(url), 'Repeated file ' + url);
        links.add(url);
        const target = new URL(url);
        if (source === 'faded-page') {
          assert.equal(url, 'https://www.fadedpage.com/showbook.php?pid=' + book.id);
          assert.equal(format, undefined);
        } else {
          assert.equal(target.origin, 'https://gutenberg.net.au');
          assert.match(target.pathname, /^\/(?:ebooks\d*|epub-ebooks|mobi-ebooks)\/.+\.(html|txt|pdf|epub|mobi)$/i);
          assert.ok(format);
          assert.equal(target.pathname, book.files?.[format]);
          assert.equal(target.search + target.hash, '');
        }
      }
    }
  });
}

test('search handles accents, punctuation, pen names, title variants and alphanumeric ID codes', async () => {
  const index = await loadArchive('faded-page');
  const [animal, ...others] = searchArchive(index, 'orwell animal FARM');
  assert.equal(others.length, 0);
  assert.equal(animal.ref, 'fp:201410E7');
  assert.match(archiveAuthor(animal, 'orwell'), /^George Orwell/);
  assert.deepEqual(searchArchive(index, 'animal blair'), [animal]);
  assert.deepEqual(searchArchive(index, '201410e7'), [animal]);
  assert.equal(searchArchive(index, 'Nineteen eighty-four Orwell')[0].id, '20120511');
  assert.equal(searchArchive(index, 'room of one’s own Woolf')[0].id, '201410N3');
  assert.equal(searchArchive(index, 'not_a_real_author_84fd28').length, 0);
  const au = await loadArchive('gutenberg-australia');
  assert.equal(searchArchive(au, '1984 orwell')[0].id, '0100021');
  assert.equal(searchArchive(au, 'anne bronte agnes grey')[0].ref, 'pga:z00001');
  const sorted = searchArchive(au, 'orwell', '', 'year');
  assert.ok(sorted.every((b, i) => i === 0 || (sorted[i - 1].year ?? 0) >= (b.year ?? 0)));
  assert.equal(searchArchive(au, '')[0].title, 'Animal Farm');
});

test('Australian formats belong to the right volume, dropping retired links without dropping working text', async () => {
  const index = await loadArchive('gutenberg-australia');
  const animal = index.get('pga:0100011')!;
  assert.deepEqual(archiveLinks(animal).map((v) => v.label), ['HTML', 'EPUB', 'Text', 'MOBI']);
  assert.equal(archiveAction(archiveLinks(animal)[0]), 'Read online');
  assert.equal(searchArchive(index, 'animal farm orwell', 'pdf').length, 0);
  assert.deepEqual(searchArchive(index, 'animal farm orwell', 'epub'), [animal]);
  assert.ok(searchArchive(index, '', 'pdf').every((b) => b.files?.pdf));
  assert.equal(index.get('pga:1305571')?.title, 'Short Stories Volume 4');
  assert.equal(index.get('pga:1304131')?.title, 'The Stalking-Horse');
  assert.match(index.get('pga:0300231')?.files?.epub ?? '', /Volume-2/);
  assert.match(index.get('pga:0300241')?.files?.epub ?? '', /Volume-3/);
  assert.equal(archiveLinks(index.get('pga:forsyte1')!)[0].format, 'epub');
  assert.deepEqual(index.get('pga:0609041')?.files, { txt: '/ebooks06/0609041.txt' });
  assert.equal(index.has('pga:1306621'), false);
  assert.equal(index.has('pga:2000661'), false);
});

test('personal lists and Markdown recover trusted public files without private paths or user-supplied URLs', async () => {
  const fp = (await loadArchive('faded-page')).get('fp:201410E7')!;
  const au = (await loadArchive('gutenberg-australia')).get('pga:0100021')!;
  const list = await createList('Two regions');
  try {
    await Promise.all([fp, au, fp].map(({ ref, title, author }) => setInList(list.id, { ref, title, by: author }, true)));
    const items = (await getList(list.id))!.items;
    assert.deepEqual(items.map((i) => i.ref), [fp.ref, au.ref]);
    const resolved = await savedArchives([...items, { ref: 'pga:notthere' }, { ref: 'fp:../../../' }, { ref: 'pg:42' }]);
    assert.equal(resolved.size, 2);
    assert.equal(resolved.get(fp.ref), fp);
    assert.equal(resolved.get(au.ref), au);
    const markdown = [...resolved.values()].map(archiveMarkdown).join('\n');
    assert.match(markdown, /fadedpage\.com\/showbook\.php\?pid=201410E7/);
    assert.match(markdown, /gutenberg\.net\.au\/epub-ebooks\/Nineteen/);
    assert.doesNotMatch(markdown, /undefined|NaN|\/read\/|\/c\/list-/);
    assert.equal(archiveOf('pga:https://example.org/x'), undefined);
    assert.equal(archiveOf('fp:201410E7&ref=something'), undefined);
    assert.equal(australianFile('//example.org/a.epub'), undefined);
    assert.equal(australianFile('/ebooks/unknown.exe'), undefined);
  } finally {
    await deleteList(list.id);
  }
});

test('published reading links and exports point to real catalog entries with correct formats', async () => {
  const fp = await loadArchive('faded-page');
  const au = await loadArchive('gutenberg-australia');
  const links = new Map([...au.values()].flatMap((b) => archiveLinks(b)).map((l) => [l.url, l.format]));
  const australian = new Set<string>();
  for (const key of Object.keys(ebooks)) {
    const ref = 'ebook:' + key;
    const ca = fadedPage(ref);
    if (ca) assert.ok(fp.has('fp:' + new URL(ca).searchParams.get('pid')), key);
    const edition = australianEdition(ref);
    if (!edition) continue;
    assert.equal(links.get(edition.url), edition.format, key);
    australian.add(edition.url);
  }
  assert.ok(australian.size >= 8);
  assert.equal(australianEdition('ebook:constructor'), undefined);
  assert.equal(australianEdition('paper:animalFarm'), undefined);
  assert.equal(hasOpenFile('ebook:larkRiseToCandleford'), false);
  const shelf = findCollections('Project Gutenberg Australia 1984').find((c) => c.id === 'early-science-fiction');
  assert.ok(shelf);
  const csv = publicListsCsv([shelf]);
  assert.ok(csv.includes(australianEdition('ebook:book1984')!.url));
  assert.ok(csv.includes(fadedPage('ebook:book1984')!));
});

test('saved HTML and legacy plain text import as text without active markup or boilerplate', () => {
  const bytes = (value: string) => new TextEncoder().encode(value);
  const html = '<html><head><title>Ignored</title></head><body><nav>Menu</nav><h2>Chapter One</h2>' +
    '<script>alert(1)</script><p>A test &amp; a <b>book</b>.<img src="https://example.org"/></p>' +
    '<h3>Chapter Two</h3><p>More words.</p></body></html>';
  assert.equal(archiveText(bytes(html), true), '# Chapter One\n\nA test & a book.\n\n# Chapter Two\n\nMore words.');
  assert.equal(archiveText(new Uint8Array([0x93, 65, 0x94]), false), '“A”');
  assert.throws(() => archiveText(bytes('<script>oops</script>'), true), /No readable paragraphs/);
});

test('archive rows resume an exact uploaded book, including a pen name, without matching starter excerpts', async () => {
  const book = (await loadArchive('faded-page')).get('fp:201410E7')!;
  const file = { id: 'upload-1', title: book.title, author: 'George Orwell', currentChapter: 4, status: 'reading' as const };
  const owned = ownedEditions([{ ...file, ownerId: 'local' }], []);
  assert.equal(owned(book.ref, book)?.path, '/read/upload-1/4');
  assert.equal(ownedEditions([{ ...file, ownerId: null }], [])(book.ref, book), undefined);
  assert.equal(ownedEditions([{ ...file, ownerId: 'local', title: 'Animal Farm Study Guide' }], [])(book.ref, book), undefined);
});
