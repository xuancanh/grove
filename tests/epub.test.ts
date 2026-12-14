/**
 * EPUB import: hand-made EPUB 2 and EPUB 3 packages (Gutenberg-style and Standard Ebooks-style markup)
 * and a real Project Gutenberg EPUB, downloaded once into the system temp folder.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strToU8, zipSync } from 'fflate';
import { epubToBook, textFromEpubForImport, textFromStandardChapters } from '../src/lib/books/epub';
import { LINE_BREAK, importText, plainSentence, splitSentences } from '../src/lib/text-import';

const xhtml = (body: string, title = 'x') =>
  `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${title}</title></head><body>${body}</body></html>`;

function zip(files: Record<string, string>): Uint8Array {
  const entries: Record<string, Uint8Array> = { mimetype: strToU8('application/epub+zip') };
  for (const [k, v] of Object.entries(files)) entries[k] = strToU8(v);
  return zipSync(entries);
}

/** A paragraph's sentences as one string (a sentence that ends a verse line carries the break itself). */
const para = (p: string[]) => p.map((x, i) => (i > 0 && !p[i - 1].endsWith(LINE_BREAK) ? ` ${x}` : x)).join('');

const container = (opf: string) =>
  `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="${opf}" media-type="application/oebps-package+xml"/></rootfiles></container>`;

/** EPUB 2: NCX, a guide, Gutenberg-style poem markup, a drop cap image and page numbers. */
function epub2(): Uint8Array {
  const opf = `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf" version="2.0">
  <metadata>
    <dc:title>A Small Book; or, The Test</dc:title>
    <dc:creator opf:role="aut">Ada Writer</dc:creator>
    <dc:creator opf:role="ill">Ian Illustrator</dc:creator>
    <dc:language>en</dc:language>
    <dc:date opf:event="publication">1850</dc:date>
    <dc:description>&lt;p&gt;A &lt;i&gt;tiny&lt;/i&gt; book for tests.&lt;/p&gt;</dc:description>
  </metadata>
  <manifest>
    <item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
    <item id="cover" href="Text/cover.xhtml" media-type="application/xhtml+xml"/>
    <item id="title" href="Text/title.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch1" href="Text/chapter%201.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch2" href="Text/ch2.xhtml" media-type="application/xhtml+xml"/>
    <item id="ch3" href="Text/ch3.xhtml" media-type="application/xhtml+xml"/>
    <item id="notes" href="Text/notes.xhtml" media-type="application/xhtml+xml"/>
    <item id="copy" href="Text/copyright.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine toc="ncx">
    <itemref idref="cover"/><itemref idref="title"/><itemref idref="ch1"/><itemref idref="ch2"/><itemref idref="ch3"/>
    <itemref idref="notes" linear="no"/><itemref idref="copy"/>
  </spine>
  <guide>
    <reference type="cover" href="Text/cover.xhtml" title="Cover"/>
    <reference type="title-page" href="Text/title.xhtml" title="Title"/>
  </guide>
</package>`;
  const ncx = `<?xml version="1.0"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><navMap>
    <navPoint id="n1" playOrder="1"><navLabel><text>Chapter I.</text></navLabel><content src="Text/chapter%201.xhtml"/></navPoint>
    <navPoint id="n2" playOrder="2"><navLabel><text>The Poem</text></navLabel><content src="Text/ch2.xhtml#start"/></navPoint>
    <navPoint id="n3" playOrder="3"><navLabel><text>The Last Chapter</text></navLabel><content src="Text/ch3.xhtml"/></navPoint>
    <navPoint id="n4" playOrder="4"><navLabel><text>Copyright</text></navLabel><content src="Text/copyright.xhtml"/></navPoint>
  </navMap></ncx>`;
  return zip({
    'META-INF/container.xml': container('OEBPS/content.opf'),
    'OEBPS/content.opf': opf,
    'OEBPS/toc.ncx': ncx,
    'OEBPS/Text/cover.xhtml': xhtml('<div><img src="cover.jpg" alt="Cover"/></div><p>COVER TEXT</p>'),
    'OEBPS/Text/title.xhtml': xhtml('<h1>A Small Book</h1><p>TITLE PAGE TEXT by Ada Writer</p>'),
    'OEBPS/Text/chapter 1.xhtml': xhtml(`
      <h2><span class="pagenum">[Pg 1]</span>CHAPTER I.</h2>
      <p><span class="dropcap"><img src="m.png" alt="M"/></span>R. JONES&nbsp;was    a careful man. He kept&#8212;always&#x2014;a list.<a class="noteref" href="notes.xhtml#n1">1</a></p>
      <div class="figcenter"><img src="pic.jpg" alt="A picture"/><p class="caption">A CAPTION</p></div>
      <p>Chapter 3 was never written, he said.</p>
      <p>Yours truly,<br/>Ada.</p>`),
    'OEBPS/Text/ch2.xhtml': xhtml(`
      <h2 id="start">The Poem</h2>
      <p>Before the verse.</p>
      <div class="poem"><div class="stanza">
        <span class="i0">The first line of the poem,<br/></span>
        <span class="i2">the second line indented.<br/></span>
      </div><div class="stanza">
        <span class="i0">A second stanza starts.<br/></span>
        <span class="i0">And ends here.<br/></span>
      </div></div>
      <blockquote><p>A quoted passage in prose.</p></blockquote>`),
    'OEBPS/Text/ch3.xhtml': xhtml('<p>No heading in this one, so the contents label names it.</p><p>The end.</p>'),
    'OEBPS/Text/notes.xhtml': xhtml('<p id="n1">NOTE TEXT</p>'),
    'OEBPS/Text/copyright.xhtml': xhtml('<h2>Copyright</h2><p>COPYRIGHT TEXT</p>'),
  });
}

/** EPUB 3: nav document with landmarks, Standard Ebooks markup, and Gutenberg boilerplate around the book. */
function epub3(): Uint8Array {
  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">https://standardebooks.org/ebooks/test/book</dc:identifier>
    <dc:title id="title">Odes</dc:title>
    <dc:title id="subtitle">And Other Things</dc:title>
    <meta property="title-type" refines="#title">main</meta>
    <meta property="title-type" refines="#subtitle">subtitle</meta>
    <dc:creator id="author">Poet One</dc:creator>
    <meta property="role" refines="#author" scheme="marc:relators">aut</meta>
    <dc:creator id="translator">Tran Slator</dc:creator>
    <meta property="role" refines="#translator" scheme="marc:relators">trl</meta>
    <dc:date>2020-01-01T00:00:00Z</dc:date>
    <dc:language>en-GB</dc:language>
  </metadata>
  <manifest>
    <item id="nav" href="toc.xhtml" media-type="application/xhtml+xml" properties="nav"/>
    <item id="titlepage" href="text/titlepage.xhtml" media-type="application/xhtml+xml"/>
    <item id="imprint" href="text/imprint.xhtml" media-type="application/xhtml+xml"/>
    <item id="part1" href="text/part-1.xhtml" media-type="application/xhtml+xml"/>
    <item id="c1" href="text/chapter-1.xhtml" media-type="application/xhtml+xml"/>
    <item id="c2" href="text/chapter-2.xhtml" media-type="application/xhtml+xml"/>
    <item id="footer" href="text/footer.xhtml" media-type="application/xhtml+xml"/>
  </manifest>
  <spine>
    <itemref idref="titlepage"/><itemref idref="imprint"/><itemref idref="part1"/><itemref idref="c1"/><itemref idref="c2"/><itemref idref="footer"/><itemref idref="nav"/>
  </spine>
</package>`;
  const nav = xhtml(`
    <nav epub:type="toc"><h2>Contents</h2><ol>
      <li><a href="text/titlepage.xhtml">Titlepage</a></li>
      <li><a href="text/part-1.xhtml">Part I</a><ol>
        <li><a href="text/chapter-1.xhtml">I</a></li>
        <li><a href="text/chapter-2.xhtml">II: The Ode</a></li>
      </ol></li>
    </ol></nav>
    <nav epub:type="landmarks"><ol><li><a href="text/imprint.xhtml" epub:type="imprint">Imprint</a></li></ol></nav>`);
  return zip({
    'META-INF/container.xml': container('epub/content.opf'),
    'epub/content.opf': opf,
    'epub/toc.xhtml': nav,
    'epub/text/titlepage.xhtml': xhtml('<section epub:type="titlepage"><h1>Odes</h1><p>TITLEPAGE TEXT</p></section>'),
    'epub/text/imprint.xhtml': xhtml('<section><h2>Imprint</h2><p>IMPRINT TEXT</p></section>'),
    'epub/text/part-1.xhtml': xhtml(`
      <header class="pg-boilerplate"><p>The Project Gutenberg eBook of Odes</p><p>*** START OF THE PROJECT GUTENBERG EBOOK ODES ***</p></header>
      <section id="part-1" epub:type="part"><h2 epub:type="title">Part I</h2></section>`),
    'epub/text/chapter-1.xhtml': xhtml(`
      <section id="chapter-1" epub:type="chapter"><h3 epub:type="ordinal z3998:roman">I</h3>
      <p>It began on a <abbr>Tues.</abbr> morning. Nobody came.</p>
      <p>A paragraph with a page break<span epub:type="pagebreak" id="page-2" title="2"></span> inside it.</p></section>`),
    'epub/text/chapter-2.xhtml': xhtml(`
      <section id="chapter-2" epub:type="chapter">
        <hgroup><h3 epub:type="ordinal z3998:roman">II</h3><p epub:type="title">The Ode</p></hgroup>
        <blockquote epub:type="z3998:poem">
          <p><span>O lovely morning,</span><br/><span class="i1">how you shine!</span></p>
          <p><span>Second stanza here.</span><br/><span>Last line.</span></p>
        </blockquote>
        <p>THE END</p>
      </section>`),
    'epub/text/footer.xhtml': xhtml(`
      <section class="pg-boilerplate"><p>*** END OF THE PROJECT GUTENBERG EBOOK ODES ***</p>
      <p>THE FULL PROJECT GUTENBERG LICENSE TEXT</p></section>
      <p>*** END OF THE PROJECT GUTENBERG EBOOK ODES ***</p><p>LICENCE TAIL</p>`),
  });
}

test('epub 2: metadata, chapters from NCX and headings, front matter and notes skipped', async () => {
  const book = await epubToBook(epub2());
  assert.equal(book.title, 'A Small Book: The Test');
  assert.equal(book.author, 'Ada Writer');
  assert.equal(book.language, 'en');
  assert.equal(book.year, 1850);
  assert.equal(book.summary, 'A tiny book for tests.');
  assert.deepEqual(book.chapters.map((c) => c.title), ['Chapter I', 'The Poem', 'The Last Chapter']);
  for (const absent of ['COVER TEXT', 'TITLE PAGE TEXT', 'COPYRIGHT TEXT', 'NOTE TEXT', 'A CAPTION', 'A picture', 'Pg 1']) {
    assert.ok(!book.text.includes(absent), `"${absent}" should not be imported`);
  }
  assert.match(book.text, /MR\. JONES was a careful man\. He kept—always—a list\.\n/, 'drop cap, entities, footnote marker');
});

test('epub 2: verse keeps its lines, stanzas are paragraphs, heading-like prose stays prose', async () => {
  const book = await epubToBook(epub2());
  const chapters = importText(book.text);
  assert.equal(chapters.length, 3);
  const [ch1, poem] = chapters;
  assert.ok(ch1.paragraphs.some((p) => p.join(' ').startsWith('Chapter 3 was never written')), 'escaped body line');
  assert.ok(ch1.paragraphs.some((p) => para(p) === `Yours truly,${LINE_BREAK}Ada.`), 'line break in a letter');
  const stanzas = poem.paragraphs.map(para);
  assert.deepEqual(stanzas, [
    'Before the verse.',
    `The first line of the poem,${LINE_BREAK}the second line indented.`,
    `A second stanza starts.${LINE_BREAK}And ends here.`,
    'A quoted passage in prose.',
  ]);
});

test('epub 3: nav and landmarks, hgroup titles, Standard Ebooks verse, Gutenberg licence dropped', async () => {
  const book = await epubToBook(epub3());
  assert.equal(book.title, 'Odes');
  assert.equal(book.author, 'Poet One');
  assert.equal(book.language, 'en-GB');
  assert.equal(book.year, undefined, 'a Standard Ebooks date is the edition, not the work');
  assert.deepEqual(book.chapters.map((c) => c.title), ['Part I · Chapter I', 'II: The Ode']);
  for (const absent of ['TITLEPAGE TEXT', 'IMPRINT TEXT', 'START OF', 'END OF', 'LICENSE', 'LICENCE TAIL', 'Project Gutenberg']) {
    assert.ok(!book.text.includes(absent), `"${absent}" should not be imported`);
  }
  const chapters = importText(book.text);
  assert.deepEqual(chapters[0].paragraphs[0], ['It began on a Tues. morning.', 'Nobody came.']);
  assert.equal(chapters[0].paragraphs[1].join(' '), 'A paragraph with a page break inside it.');
  assert.deepEqual(chapters[1].paragraphs.map(para), [
    `O lovely morning,${LINE_BREAK}how you shine!`,
    `Second stanza here.${LINE_BREAK}Last line.`,
    'THE END',
  ]);
});

test('sentences keep line breaks; plain text shows them as slashes', () => {
  const s = splitSentences(`Shall I compare thee to a summer’s day?${LINE_BREAK}Thou art more lovely and more temperate.`);
  assert.deepEqual(s, [`Shall I compare thee to a summer’s day?${LINE_BREAK}`, 'Thou art more lovely and more temperate.']);
  assert.equal(plainSentence(`one${LINE_BREAK}two${LINE_BREAK}`), 'one / two');
  // Ordinary prose is split exactly as before.
  assert.deepEqual(splitSentences('It was late.  “Go home,” she said.\nHe went.'), ['It was late.', '“Go home,” she said.', 'He went.']);
});

test('not an EPUB: a clear error', async () => {
  await assert.rejects(epubToBook(strToU8('just some text')), /not an EPUB/);
  await assert.rejects(epubToBook(zipSync({ 'a.txt': strToU8('x') })), /no package file/);
});

/** Pride and Prejudice from Grove's server (cached in R2 from gutenberg.org), kept in the temp folder between runs. */
async function prideAndPrejudice(): Promise<Uint8Array | null> {
  const dir = join(tmpdir(), 'grove-epub-test');
  const file = join(dir, 'pg1342.epub');
  if (existsSync(file)) return new Uint8Array(readFileSync(file));
  try {
    const r = await fetch('https://papers.xuancanh.dev/api/books/1342/epub', { signal: AbortSignal.timeout(90_000) });
    if (!r.ok) return null;
    const bytes = new Uint8Array(await r.arrayBuffer());
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, bytes);
    return bytes;
  } catch {
    return null;
  }
}

test('real Gutenberg EPUB: Pride and Prejudice', async (t) => {
  const bytes = await prideAndPrejudice();
  if (!bytes) { t.skip('offline: could not download the EPUB'); return; }
  const book = await epubToBook(bytes);
  assert.equal(book.title, 'Pride and Prejudice');
  assert.equal(book.author, 'Jane Austen');
  assert.equal(book.language, 'en');
  assert.equal(book.year, undefined, "Gutenberg's date is the ebook's release");
  const titles = book.chapters.map((c) => c.title);
  assert.equal(titles.filter((x) => /^Chapter [IVXLC]+$/.test(x)).length, 61, titles.join(', '));
  assert.equal(titles[titles.length - 1], 'Chapter LXI');
  assert.ok(!titles.some((x) => /contents|illustrations|gutenberg/i.test(x)), titles.join(', '));
  assert.ok(!/Project Gutenberg|PROJECT GUTENBERG|\*\*\*/.test(book.text), 'licence and markers removed');
  const chapters = importText(book.text);
  assert.equal(chapters.length, book.chapters.length);
  const chapterOne = chapters.find((c) => c.title === 'Chapter I')!;
  assert.equal(chapterOne.paragraphs[0][0], 'IT is a truth universally acknowledged, that a single man in possession of a good fortune must be in want of a wife.');
  assert.ok(chapters.every((c) => c.paragraphs.length > 3), 'no stray near-empty chapters');
  assert.equal(await textFromEpubForImport(bytes), book.text);
});

test('Standard Ebooks keeps individual poems addressable, preserves line breaks and skips footnote markers', () => {
  const output = textFromStandardChapters([
    { xhtml: xhtml(`<article epub:type="z3998:poem" id="one">
      <header><h2>First Song</h2></header><p><span>One line</span><br/><span>Another</span><a epub:type="noteref" href="notes.xhtml#n1">1</a></p>
      </article><article epub:type="z3998:poem" id="two"><h2>Second Song</h2><p>A new stanza.</p></article>`, 'Songs') },
    { xhtml: xhtml('<table><tr><td><b>Jon</b></td><td><p>Where?</p></td></tr></table><p><i>Exit.</i></p>', 'Scene I') },
  ]);
  assert.equal(output, ['# First Song', 'One line' + LINE_BREAK + 'Another', '# Second Song', 'A new stanza.', '# Scene I', 'Jon', 'Where?', 'Exit.'].join('\n\n'));
});
