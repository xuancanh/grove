import { paperById } from '../papers/catalog';
import { ai } from './ai';
import { canons } from './canons';
import { australianEdition, ebookDetails, fadedPage } from './ebooks';
import { accessFor, entryFilter, hasOpenFile, matchesAccess, openFiles, type Access } from './links';
import { published } from './published';
import { recommendations } from './recommendations';
import { rolls, shelves } from './shelves';
import { software } from './software';
import { systems } from './systems';
import { topics, volumesFor, type ReadingPick, type Selection } from './types';

export { topics, type Topic, type ReadingPick } from './types';

export interface PublicCollection extends Selection {
  count: string;
  format: NonNullable<Selection['format']>;
  /** Who chose the works: the publisher of the original list, or Grove. */
  credit: string;
  inGrove: number;
  downloadable: number;
  access: Partial<Record<Access, number>>;
}

export function isPaper({ ref }: ReadingPick) {
  return ref.startsWith('source:') || (ref.startsWith('paper:') && paperById(ref.slice(6))?.kind !== 'book');
}

/**
 * Lists Grove put together itself. Their `source` is where the subject lives (a venue, a library, a course), not a
 * list anyone there published, so the pages credit Grove and link to the source only as further reading.
 */
const groveMade = new Set([
  'ai-ml-foundations', 'distributed-theory-consensus', 'open-math-cs', 'modern-drm-free-scifi',
  'gothic-weird-fiction', 'classic-autobiographies', 'western-epic-poetry', 'political-economy-classics',
  'classics-of-psychology', 'deep-learning-architectures', 'early-science-fiction', 'classic-detective-mystery',
  'ancient-historians', 'landmarks-of-science', 'essential-poetry', 'classic-essays-criticism',
  'classic-biographies', 'reinforcement-learning-planning', 'computer-vision-generative-ai', 'reliability-observability-verification',
  'natural-history-exploration', 'large-language-models', 'networking-cloud-clusters', 'classic-drama',
  'ml-systems-infrastructure', 'cloud-storage-distributed-sql', 'drm-free-software-classics', 'vector-search-retrieval',
  'stream-batch-dataflow', 'classic-short-fiction', 'open-ai-ml-textbooks', 'caching-indexing-structures',
  'classic-fantasy-folklore', 'hardboiled-noir-espionage', 'security-runtimes-p2p', 'cmu-15721-advanced-db',
  'revolutions-modern-history', 'american-civic-thought', 'open-systems-engineering-books',
  ...shelves.filter((l) => !rolls.has(l.id)).map((l) => l.id),
]);
export const groveCredit = 'Selected by Grove';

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
    credit: groveMade.has(list.id) ? groveCredit : list.source,
    count: `${picks.length} ${format.toLowerCase()}`,
    inGrove: access['In Grove'] ?? 0,
    downloadable: picks.filter((p) => hasOpenFile(p.ref)).length,
  };
}

// Interleave the topics across the Discover grid. Never change the sequence within a source.
const all = [...published, ...canons, ...systems, ...ai, ...recommendations, software, ...shelves].map(collection);
const byId = new Map(all.map((list) => [list.id, list]));
if (byId.size !== all.length) throw new Error('Duplicate reading list ID');
for (const id of groveMade) if (!byId.has(id)) throw new Error(`Unknown reading list: ${id}`);
export const curatedById = (id: string) => byId.get(id);
const front = [
  // The first cards show every topic once
  'ai-ml-foundations', 'distributed-theory-consensus', 'columbia-lit-hum',
  'st-johns-philosophy', 'loc-america', 'open-math-cs',
  'modern-drm-free-scifi', 'gothic-weird-fiction', 'classic-autobiographies',
  'western-epic-poetry', 'political-economy-classics', 'guardian-nonfiction',
  'classics-of-psychology', 'childrens-classics', 'sacred-texts', 'voyages-of-exploration',
  'writings-on-art', 'classic-cookery', 'writing-and-language',
  // A second wave across the topics
  'deep-learning-architectures', 'red-book-databases', 'guardian-novels',
  'early-science-fiction', 'classic-detective-mystery', 'ancient-historians',
  'landmarks-of-science', 'yale-plsc-114', 'core-econ',
  'essential-poetry', 'classic-essays-criticism', 'five-books-behavioral-science',
  'classic-biographies', 'newbery-medal-1920s', 'pulitzer-novels-1920s', 'myths-legends', 'classic-travel-writing',
  'design-and-architecture', 'history-of-medicine', 'education-classics',
  // Remaining collections
  'guardian-novels-2026', 'reinforcement-learning-planning', 'mit-65840-spring-2026', 'penguin-classics',
  'computer-vision-generative-ai', 'reliability-observability-verification', 'natural-history-exploration',
  'large-language-models', 'networking-cloud-clusters', 'classic-drama',
  'ml-systems-infrastructure', 'cloud-storage-distributed-sql', 'drm-free-software-classics',
  'vector-search-retrieval', 'stream-batch-dataflow', 'classic-short-fiction',
  'open-ai-ml-textbooks', 'five-books-stoicism', 'caching-indexing-structures',
  'classic-fantasy-folklore', 'sigops-hall-of-fame', 'hardboiled-noir-espionage',
  'security-runtimes-p2p', 'modern-library-novels', 'cmu-15721-advanced-db',
  'revolutions-modern-history', 'teach-yourself-cs', 'american-civic-thought',
  'papers-for-software-engineers', 'five-books-chinese-philosophy', 'open-systems-engineering-books',
];
function requireList(id: string) {
  const entry = byId.get(id);
  if (!entry) throw new Error(`Unknown reading list: ${id}`);
  return entry;
}
/** One list per topic at a time, so the rest of the grid keeps its variety. */
function interleave(lists: PublicCollection[]) {
  const groups = topics.map((topic) => lists.filter((l) => l.topic === topic));
  return lists.flatMap((_, i) => groups.flatMap((g) => g[i] ?? []));
}
export const curated = [...front.map(requireList), ...interleave(all.filter((l) => !front.includes(l.id)))];
export const featured = [
  'guardian-novels-2026', 'distributed-theory-consensus', 'myths-legends', 'ai-ml-foundations', 'voyages-of-exploration',
].map(requireList);
/** Who made the lists: Grove first, then every publisher. */
export const sources = [groveCredit, ...[...new Set(curated.map((c) => c.credit))].filter((c) => c !== groveCredit).sort()];
export const formats = ['Books', 'Papers', 'Short stories'] as const;
export const availabilityFilters = ['In Grove', openFiles, 'All free', 'Ebook stores'] as const;
export const filters = [...formats, ...availabilityFilters];

export function availabilityLabel(c: PublicCollection) {
  if (c.inGrove === c.picks.length) return 'All in Grove';
  if (c.inGrove) return `${c.inGrove} in Grove`;
  if (c.access['Free online'] === c.picks.length) return 'All free online';
  if (c.access['Buy ebook'] === c.picks.length && c.downloadable === c.picks.length) return 'All DRM-free';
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
    if (source && c.source !== source && c.credit !== source) return false;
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
