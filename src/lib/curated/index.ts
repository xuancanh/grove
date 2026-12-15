import { paperById } from '../papers/catalog';
import { bookshelves } from './bookshelves';
import { australianEdition, ebookDetails, fadedPage } from './ebooks';
import { recommendations } from './recommendations';
import { goodreads } from './goodreads';
import { gutenberg } from './gutenberg';
import { accessFor, entryFilter, hasOpenFile, matchesAccess, openFiles, type Access } from './links';
import { published } from './published';
import { software } from './software';
import { volumesFor, type ReadingPick, type Selection } from './types';

export { topics, type Topic, type ReadingPick } from './types';

export interface PublicCollection extends Selection {
  count: string;
  format: NonNullable<Selection['format']>;
  inGrove: number;
  downloadable: number;
  access: Partial<Record<Access, number>>;
}

export function isPaper({ ref }: ReadingPick) {
  return ref.startsWith('source:') || (ref.startsWith('paper:') && paperById(ref.slice(6))?.kind !== 'book');
}

function collection(list: Selection): PublicCollection {
  const { picks } = list;
  const format = list.format ?? (isPaper(picks[0]) ? 'Papers' : 'Books');
  const access: PublicCollection['access'] = {};
  for (const pick of picks) {
    const key = accessFor(pick.ref);
    access[key] = (access[key] ?? 0) + 1;
  }
  return {
    ...list, access, format,
    count: `${picks.length} ${format.toLowerCase()}`,
    inGrove: access['In Grove'] ?? 0,
    downloadable: picks.filter((p) => hasOpenFile(p.ref)).length,
  };
}

// Interleave topics across the Discover grid. Never change the sequence within a source.
const all = [...goodreads, ...published, ...recommendations, ...bookshelves, gutenberg, software].map(collection);
const byId = new Map(all.map((list) => [list.id, list]));
if (byId.size !== all.length) throw new Error('Duplicate reading list ID');
export const curatedById = (id: string) => byId.get(id);
const front = [
  'goodreads-264', 'mit-65840-spring-2026', 'international-booker-2025',
  'gutenberg-shelf-101', 'goodreads-1411', 'james-beard-2024',
  'ft-business-2025', 'caine-2026', 'ala-graphic-2025',
  'wainwright-2025', 'gutenberg-shelf-75', 'five-books-stoicism',
  'penderyn-2025', 'national-book-awards-young-2025', 'core-econ',
  'goodreads-36', 'hugo-2025', 'royal-society-2025',
  'guardian-nonfiction', 'gutenberg-shelf-11', 'wellcome-2019',
  'five-books-behavioral-science', 'goodreads-7359', 'gutenberg-shelf-102',
  'modern-library-novels', 'goodreads-1230', 'yale-plsc-114',
  'goodreads-113', 'google-sre-books', 'penguin-classics',
  'womens-prize-2025', 'goodreads-98128', software.id,
  'goodreads-443', 'loc-america', 'goodreads-3',
  'guardian-novels', 'five-books-chinese-philosophy', 'goodreads-692', gutenberg.id,
];
function requireList(id: string) {
  const entry = byId.get(id);
  if (!entry) throw new Error(`Unknown reading list: ${id}`);
  return entry;
}
export const curated = [...new Set([...front, ...byId.keys()])].map(requireList);
export const featured = ['guardian-novels', 'caine-2026', 'goodreads-1230', software.id, 'royal-society-2025'].map(requireList);
export const sources = [...new Set(curated.map((c) => c.source))].sort();
export const formats = ['Books', 'Papers', 'Short stories'] as const;
export const availabilityFilters = ['In Grove', openFiles, 'All free', 'Ebook stores'] as const;
export const filters = [...formats, ...availabilityFilters];

export function availabilityLabel(c: PublicCollection) {
  if (c.inGrove === c.picks.length) return 'All in Grove';
  if (c.inGrove) return `${c.inGrove} in Grove`;
  if (c.access['Free online'] === c.picks.length) return 'All free online';
  if (c.access['Buy ebook'] === c.picks.length) return 'Ebook stores';
  return 'External editions';
}

export function previewTitle(pick: ReadingPick) {
  const title = pick.startAt || pick.title;
  if (isPaper(pick) && pick.ref.startsWith('paper:')) return paperById(pick.ref.slice(6))?.short ?? title;
  return title.length > 42 ? title.split(': ')[0] : title;
}

const normalize = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/(?:\b[a-z]\.\s*){2,}/g, (v) => v.replace(/[.\s]/g, '') + ' ')
  .replace(/\bnineteen eighty[ -]four\b/g, '1984')
  .replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

function pickText(p: ReadingPick) {
  const paper = p.ref.startsWith('paper:') ? paperById(p.ref.slice(6)) : undefined;
  const australian = australianEdition(p.ref);
  const meta = paper ? [paper.short, paper.venue, paper.year] : [
    p.ref.startsWith('se:') ? 'Standard Ebooks' : p.ref.startsWith('pg:') ? 'Project Gutenberg' : '',
    p.ref.startsWith('source:') ? p.ref.slice(7).replace(/([a-z])([A-Z])/g, '$1 $2') : '',
    ebookDetails(p.ref), fadedPage(p.ref) && 'Faded Page Canada EPUB PDF',
    australian && 'Project Gutenberg Australia ' + australian.label,
    volumesFor(p.ref)?.map((v) => v.title).join(' '),
  ];
  return normalize([p.title, p.by, p.startAt, p.label, p.section, ...meta].join(' '));
}

function matches(text: string, terms: string[]) {
  const words = ` ${text} `;
  return terms.every((term) => words.includes(` ${term}${term.length <= 2 ? ' ' : ''}`));
}
const titles = new Map(curated.map((c) => [c, normalize([c.title, c.topic, c.source, c.series, c.format].join(' '))]));
const index = new Map(curated.flatMap((c) => c.picks.map((p) => [p, pickText(p)] as const)));

/** A query may also name the list or its source, but the remaining words must match a single entry. */
export function entryQuery(c: PublicCollection, query: string) {
  const title = titles.get(c) ?? '';
  return normalize(query).split(' ').filter((term) => term && !matches(title, [term])).join(' ');
}

export function matchesPick(p: ReadingPick, query: string) {
  return !query.trim() || matches(index.get(p) ?? pickText(p), normalize(query).split(' ').filter(Boolean));
}

export function findCollections(query: string, topic = '', source = '', filter = '') {
  const availability = entryFilter(filter);
  return curated.filter((c) => {
    if (topic && c.topic !== topic) return false;
    if (source && c.source !== source) return false;
    if (filter === 'In Grove' && !c.inGrove) return false;
    if (filter === openFiles && !c.downloadable) return false;
    if (filter === 'All free' && c.inGrove + (c.access['Free online'] ?? 0) !== c.picks.length) return false;
    if (filter === 'Ebook stores' && !c.access['Buy ebook']) return false;
    if (formats.some((f) => f === filter) && c.format !== filter) return false;
    const remaining = entryQuery(c, query);
    if (!remaining) return true;
    const terms = remaining.split(' ');
    return c.picks.some((p) => matches(index.get(p)!, terms) && matchesAccess(p.ref, availability));
  });
}

export function relatedCollections(current: PublicCollection) {
  const refs = new Set(current.picks.map((p) => p.ref));
  const rank = (other: PublicCollection) =>
    Number(other.topic === current.topic) * 5 + Number(other.source === current.source) +
    Math.min(4, other.picks.filter((p) => refs.has(p.ref)).length);
  // Break ties in browsing order, starting at the next card. A strip never repeats a source or topic.
  const at = curated.findIndex((list) => list.id === current.id);
  const candidates = [...curated.slice(at + 1), ...curated.slice(0, at)]
    .map((list) => ({ list, score: rank(list) })).sort((a, b) => b.score - a.score);
  const next: PublicCollection[] = [];
  for (const { list } of candidates) {
    if (next.some((c) => c.topic === list.topic || c.source === list.source)) continue;
    next.push(list);
    if (next.length === 3) break;
  }
  return next;
}
