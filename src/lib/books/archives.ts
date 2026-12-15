import summaries from '../../assets/archives/summary.json';

export type Archive = keyof typeof summaries;

export const archives = {
  'faded-page': {
    title: 'Faded Page', country: 'Canada', accent: '#A45346',
    blurb: 'Canadian literature, mysteries and modern classics digitized by Distributed Proofreaders Canada.',
    source: { label: 'Faded Page catalog', url: 'https://www.fadedpage.com/allbooks.php' },
    rights: 'https://www.fadedpage.com/',
    ...summaries['faded-page'],
  },
  'gutenberg-australia': {
    title: 'Project Gutenberg Australia', country: 'Australia', accent: '#37786A',
    blurb: 'Australian writing, history and exploration alongside international novels and essays.',
    source: { label: 'Australian author index', url: 'https://gutenberg.net.au/plusfifty.html' },
    rights: 'https://gutenberg.net.au/licence.html',
    ...summaries['gutenberg-australia'],
  },
} as const;

export const formats = { html: 'HTML', epub: 'EPUB', pdf: 'PDF', txt: 'Text', mobi: 'MOBI' };
export type Format = keyof typeof formats;
const formatKeys = Object.keys(formats) as Format[];

type RecordData = {
  id: string;
  title: string;
  author: string;
  year?: number;
  files?: Partial<Record<Format, string>>;
};

export interface ArchiveBook extends RecordData {
  source: Archive;
  ref: string;
  aliases: string[];
  search: string;
}

export type ArchiveIndex = Map<string, ArchiveBook>;

export function archiveOf(ref: string): Archive | undefined {
  if (/^fp:\d{6}[A-Z0-9]{2}$/.test(ref)) return 'faded-page';
  if (/^pga:[a-z0-9]+$/.test(ref)) return 'gutenberg-australia';
}

export const fadedPageUrl = (id: string) => 'https://www.fadedpage.com/showbook.php?pid=' + encodeURIComponent(id);

export interface ArchiveLink {
  format?: Format;
  label: string;
  url: string;
}

export function australianFile(path: string) {
  const format = path.slice(path.lastIndexOf('.') + 1).toLowerCase() as Format;
  if (!Object.hasOwn(formats, format) || !/^\/(ebooks\d*|epub-ebooks|mobi-ebooks)\//.test(path)) return;
  return { format, label: formats[format], url: 'https://gutenberg.net.au' + path };
}

/** The Canadian archive serves downloads from its book page. Australian files come from its own index. */
export function archiveLinks(book: ArchiveBook): ArchiveLink[] {
  if (book.source === 'faded-page') return [{ label: 'Faded Page', url: fadedPageUrl(book.id) }];
  return formatKeys.flatMap((format) => {
    const path = book.files?.[format];
    return (path && australianFile(path)) || [];
  });
}

function normalize(text: string) {
  return text.normalize('NFKD').toLowerCase().replace(/\p{M}/gu, '').replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** A pen-name search should show the matching name even on a narrow phone. */
export function archiveAuthor(book: ArchiveBook, query: string) {
  const words = normalize(query).split(' ').filter((word) => word.length > 1);
  const main = normalize(book.title + ' ' + book.author);
  const alias = book.aliases.find((name) => words.some((word) =>
    !main.includes(word) && normalize(name).includes(word)));
  return alias ?? book.author;
}

const indexes = new Map<Archive, Promise<ArchiveIndex>>();

/** Keep the two full indexes out of Discover's initial bundle. Index each title and its pen names once. */
export function loadArchive(source: Archive): Promise<ArchiveIndex> {
  let promise = indexes.get(source);
  if (!promise) {
    promise = buildIndex(source).catch((error) => {
      indexes.delete(source);
      throw error;
    });
    indexes.set(source, promise);
  }
  return promise;
}

async function buildIndex(source: Archive) {
  const data: { books: RecordData[]; aliases: Record<string, string[]> } = source === 'faded-page'
    ? (await import('../../assets/archives/faded-page.json')).default
    : (await import('../../assets/archives/gutenberg-australia.json')).default;
  const index: ArchiveIndex = new Map();
  for (const book of data.books) {
    const ref = (source === 'faded-page' ? 'fp:' : 'pga:') + book.id;
    const aliases = data.aliases[book.author] ?? [];
    const search = normalize([book.title, book.author, ...aliases, book.year, book.id,
      /^nineteen eighty-four$/i.test(book.title) ? '1984' : ''].join(' '));
    index.set(ref, { ...book, ref, source, aliases, search });
  }
  return index;
}

export function searchArchive(index: ArchiveIndex, query: string, format = '', sort = '') {
  const words = normalize(query).split(' ').filter(Boolean);
  const results = Array.from(index.values()).filter((book) =>
    (!format || (book.files && Object.hasOwn(book.files, format))) && words.every((word) => book.search.includes(word)));
  const title = (a: ArchiveBook, b: ArchiveBook) => a.title.localeCompare(b.title);
  if (sort === 'title') results.sort(title);
  if (sort === 'author') results.sort((a, b) => a.author.localeCompare(b.author) || title(a, b));
  if (sort === 'year') results.sort((a, b) => (b.year ?? 0) - (a.year ?? 0) || title(a, b));
  return results;
}

export async function savedArchives(items: { ref: string }[]) {
  const sources = new Set(items.map(({ ref }) => archiveOf(ref)).filter((key) => key !== undefined));
  const books: ArchiveIndex = new Map();
  await Promise.all(Array.from(sources, async (source) => {
    // A missing offline chunk should never prevent opening the rest of a personal collection.
    const index = await loadArchive(source).catch(() => undefined);
    for (const { ref } of items) {
      const book = index?.get(ref);
      if (book) books.set(ref, book);
    }
  }));
  return books;
}

export function archiveMarkdown(book: ArchiveBook) {
  const links = archiveLinks(book).map(({ label, url }) => '[' + label + '](' + url + ')');
  const { title, country } = archives[book.source];
  return '- **' + book.title + '**, ' + book.author + ' · ' +
    (book.files ? title + ' · ' : '') + links.join(' · ') + ' (' + country + ')';
}

export function archiveAction(link: ArchiveLink) {
  if (!link.format) return 'Get book';
  return link.format === 'html' || link.format === 'txt' ? 'Read online' : link.label;
}
