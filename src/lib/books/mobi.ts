/**
 * MOBI, AZW and AZW3 to Grove's import format. foliate-js unpacks the container (Mobipocket and KF8, all three
 * compressions); the text then goes through the same block and chapter code as an EPUB (epub.ts).
 */
import { MOBI } from 'foliate-js/mobi.js';
import { unzlibSync } from 'fflate';
import { bookFromDocuments, type EpubBook, type TocEntry } from './epub';

const u16 = (b: Uint8Array, at: number) => (b[at] << 8) | b[at + 1];
const u32 = (b: Uint8Array, at: number) => u16(b, at) * 65536 + u16(b, at + 2);

/** Kindle store files are encrypted: say so instead of importing noise. */
function checkHeader(bytes: Uint8Array) {
  if (new TextDecoder('latin1').decode(bytes.subarray(60, 68)) !== 'BOOKMOBI') throw new Error('This is not a MOBI or AZW3 file.');
  if (u16(bytes, u32(bytes, 78) + 12) !== 0) throw new Error('This book is protected by DRM, so Grove cannot open it.');
}

const squash = (text?: string | null) => (text ?? '').replace(/\s+/g, ' ').trim();

/**
 * Mobipocket has no heading tags: a chapter title is a large paragraph after the spot its contents entry points to.
 * Where the two say the same, make it a heading, or the title would be read again as the chapter's first line.
 */
function markHeading(target: Element, label: string, depth: number): Element {
  const next = target.localName === 'a' && !squash(target.textContent) ? target.nextElementSibling : target;
  if (!label || next?.localName !== 'p' || squash(next.textContent).toLowerCase() !== label.toLowerCase()) return target;
  const heading = next.ownerDocument.createElement(`h${depth + 1}`);
  heading.textContent = label;
  next.replaceWith(heading);
  return heading;
}

export async function mobiToBook(buffer: ArrayBuffer): Promise<EpubBook> {
  // Let the caller's "Reading…" state paint before the parsing starts.
  await new Promise((r) => setTimeout(r, 0));
  checkHeader(new Uint8Array(buffer));
  try {
    const book = await new MOBI({ unzlib: unzlibSync }).open(new Blob([buffer]));
    // Many AZW3 files are not well-formed XHTML; a strict parser would drop the rest of the chapter.
    const parser = new DOMParser();
    book.parser = {
      parseFromString: (text, type) => {
        const doc = parser.parseFromString(text, type as DOMParserSupportedType);
        return doc.querySelector('parsererror') ? parser.parseFromString(text, 'text/html') : doc;
      },
    };
    const docs = new Map<number, Document>();
    for (const [i, section] of book.sections.entries()) {
      if (section.linear !== 'no' && section.createDocument) docs.set(i, await section.createDocument());
    }

    // Contents entries point into a document; give each target an id the block reader can find.
    const toc: TocEntry[] = [];
    const walk = async (items: NonNullable<typeof book.toc>, depth: number) => {
      for (const item of items) {
        // A contents link that leads nowhere costs its label, not the book.
        const target = await (async () => book.resolveHref(item.href))().catch(() => undefined);
        const doc = target && docs.get(target.index);
        if (target && doc) {
          let el: Element | null = null;
          try { el = target.anchor(doc); } catch { /* no element at that position: the document's start will do */ }
          const label = squash(item.label);
          if (el) el = markHeading(el, label, depth);
          if (el && !el.id) el.id = `grove-toc-${toc.length}`;
          toc.push({ file: String(target.index), fragment: el?.id ?? '', label, depth });
        }
        if (item.subitems && depth < 2) await walk(item.subitems, depth + 1);
      }
    };
    await walk(book.toc ?? [], 1);

    const documents = [...docs].map(([i, doc]) => {
      // Mobipocket links carry a byte position instead of an href; mark them so contents pages are recognised.
      for (const a of doc.querySelectorAll('a[filepos]')) a.setAttribute('href', '#');
      return { path: String(i), src: doc.body?.outerHTML ?? '' };
    });
    const { title, author, language, published, description } = book.metadata;
    const year = /^\d{4}\b/.exec(published ?? '')?.[0];
    return bookFromDocuments(documents, toc, {
      title: title?.trim() || 'Untitled',
      author: (author ?? []).slice(0, 2).join(' and '),
      language: (Array.isArray(language) ? language[0] : language) || undefined,
      year: year ? +year : undefined,
      summary: description?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim() || undefined,
    });
  } catch (err) {
    if (/readable text/.test((err as Error).message)) throw err;
    console.warn('MOBI import failed', err);
    throw new Error('This MOBI file could not be read. If the book is also offered as an EPUB, use that.', { cause: err });
  }
}
