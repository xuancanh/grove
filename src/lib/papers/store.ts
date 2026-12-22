/**
 * Paper reading state, annotations and notes, kept on the device (IndexedDB, its own database so the book schema
 * is untouched). Works the same in offline and server builds: papers are personal reading, nothing is uploaded.
 *
 * Highlights are anchored to a page and stored as rectangles in page fractions (0..1), so they land in the same
 * place at any zoom level, plus the quoted text so they read well in lists and exports.
 */
import Dexie, { type Table } from 'dexie';
import type { Guide } from './guide';
import { aliases } from './catalog';
import type { Sketch } from './ink';

export type PaperStatus = 'want' | 'reading' | 'read';
export type PaperTag = 'key' | 'question' | 'idea' | 'doubt';

export const PAPER_TAGS: Record<PaperTag, { label: string; color: string }> = {
  key: { label: 'Key point', color: 'var(--tag-important)' },
  question: { label: 'Question', color: 'var(--tag-question)' },
  idea: { label: 'Idea', color: 'var(--tag-idea)' },
  doubt: { label: 'Doubt', color: 'var(--tag-beautiful)' },
};
/** Raw colours for the highlight wash (the CSS variables above, as rgba). */
export const TAG_WASH: Record<PaperTag, string> = {
  key: 'rgba(62,124,139,0.30)',
  question: 'rgba(138,108,176,0.30)',
  idea: 'rgba(94,140,90,0.30)',
  doubt: 'rgba(201,118,74,0.32)',
};
export const STATUS_LABEL: Record<PaperStatus, string> = { want: 'Reading list', reading: 'Reading', read: 'Read' };

export interface PaperState {
  paperId: string;
  status: PaperStatus;
  page: number;
  pages: number;
  minutes: number;
  addedAt: string;
  lastReadAt: string | null;
}

/** [x, y, width, height] as fractions of the page box. */
export type Rect = [number, number, number, number];

export interface Annotation {
  id: string;
  paperId: string;
  page: number;
  rects: Rect[];
  text: string;
  tag: PaperTag;
  note: string;
  createdAt: string;
  updatedAt: string;
}

/** Blank space the reader opened between two lines of a printed page, to write in (see space.ts). */
export interface Gap {
  id: string;
  paperId: string;
  page: number;
  /** The row the page is cut at, for its left half and (when it differs) its right half, in page fractions. */
  y: number;
  y2?: number;
  /** How much space, in page heights. */
  h: number;
  /** Folded away: the page closes up and only a marker shows. */
  folded: boolean;
  /** Typed notes; handwriting in the space is a sketch that names it. */
  note: string;
  /** The words above it. */
  near: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaperNote { paperId: string; text: string; updatedAt: string }

/**
 * A collection you make: any mix of catalog documents (papers, open books) and Gutenberg books. Items keep a small
 * snapshot (title, byline) so the collection shows without fetching anything.
 * Refs hold IDs, never user-provided destinations. Papers, Gutenberg, Standard Ebooks and articles use
 * paper:, pg:, se: and lib:. Regional archive IDs use fp: and pga:. Curated ebook:, set: and source: IDs
 * resolve through the bundled public catalog.
 */
export interface ListItem {
  ref: string; title: string; by?: string; addedAt: string;
  /** An individual poem, story or essay in a larger volume. */
  startAt?: string;
}
export interface ReadingList {
  id: string; name: string; note: string; items: ListItem[]; createdAt: string; updatedAt: string;
  /** The original public collection, if the reader started with a copy. Edits never flow back. */
  sourceId?: string;
}
/**
 * A PDF the reader supplied. Kept as bytes (`data`): WebKit cannot store a Blob in IndexedDB in some sessions
 * (private browsing, some embedded views), while an ArrayBuffer always works. Older rows hold a `blob`.
 */
export interface PaperFile { paperId: string; name: string; blob?: Blob; data?: ArrayBuffer; addedAt: string }
export const fileBytes = async (f: PaperFile) => new Uint8Array(f.data ?? (await f.blob!.arrayBuffer()));

/** A paper the reader uploaded: its PDF is in `files` under the same id (`mine-…`). */
export interface MinePaper {
  id: string;
  title: string;
  authors: string;
  year: number | null;
  venue: string;
  abstract: string;
  pages: number;
  fileName: string;
  size: number;
  addedAt: string;
}

/** What a generated guide cost and how it was made, shown under the guide. */
export interface GuideMeta {
  model: string;
  /** The model that actually answered, when a fallback served the request. */
  servedBy?: string;
  createdAt: string;
  usage: { input: number; cacheWrite: number; cacheRead: number; output: number };
  /** In US dollars, at the list price of `model`. */
  cost: number;
  repaired: boolean;
  dropped: number;
  words: number;
  warnings: string[];
}
/** A reading guide Claude wrote for this reader, kept on the device; it wins over a shipped guide for the same id. */
export interface OwnGuide { paperId: string; guide: Guide; meta: GuideMeta }

class PapersDb extends Dexie {
  states!: Table<PaperState, string>;
  annotations!: Table<Annotation, string>;
  notes!: Table<PaperNote, string>;
  files!: Table<PaperFile, string>;
  lists!: Table<ReadingList, string>;
  mine!: Table<MinePaper, string>;
  guides!: Table<OwnGuide, string>;
  ink!: Table<Sketch, string>;
  gaps!: Table<Gap, string>;
  constructor() {
    super('grove-papers');
    this.version(1).stores({
      states: 'paperId, status, lastReadAt',
      annotations: 'id, paperId, [paperId+page]',
      notes: 'paperId',
      files: 'paperId',
    });
    this.version(2).stores({ lists: 'id, updatedAt' });
    this.version(3).stores({ mine: 'id, addedAt', guides: 'paperId' });
    this.version(4).stores({ ink: 'id, paperId', gaps: 'id, paperId' });
  }
}

const db = new PapersDb();
const now = () => new Date().toISOString();

const blank = (paperId: string): PaperState => ({
  paperId, status: 'want', page: 1, pages: 0, minutes: 0, addedAt: now(), lastReadAt: null,
});

// ── listeners: pages re-read when anything changes ───────────────────────────
type Listener = () => void;
const listeners = new Set<Listener>();
export const onPapersChange = (fn: Listener) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const changed = () => listeners.forEach((fn) => fn());

// ── reading state ────────────────────────────────────────────────────────────
export const allStates = () => db.states.toArray();
export const getState = (paperId: string) => db.states.get(paperId);

export async function setStatus(paperId: string, status: PaperStatus | null) {
  if (status === null) await db.states.delete(paperId);
  else await db.states.put({ ...(await db.states.get(paperId) ?? blank(paperId)), status });
  changed();
}

/** Called by the reader: marks the paper as reading the first time and remembers the page. */
export async function recordProgress(paperId: string, page: number, pages: number) {
  const cur = await db.states.get(paperId) ?? blank(paperId);
  const status: PaperStatus = cur.status === 'want' ? 'reading' : cur.status;
  await db.states.put({ ...cur, status, page, pages, lastReadAt: now() });
  changed();
}

export async function addMinutes(paperId: string, minutes: number) {
  const cur = await db.states.get(paperId);
  if (!cur) return;
  await db.states.put({ ...cur, minutes: cur.minutes + minutes, lastReadAt: now() });
}

// ── annotations ──────────────────────────────────────────────────────────────
export const annotationsFor = async (paperId: string) =>
  (await db.annotations.where('paperId').equals(paperId).toArray())
    // Highlights made in the text view have no rectangles.
    .sort((a, b) => a.page - b.page || (a.rects[0]?.[1] ?? 0) - (b.rects[0]?.[1] ?? 0) || (a.rects[0]?.[0] ?? 0) - (b.rects[0]?.[0] ?? 0));
export const allAnnotations = () => db.annotations.toArray();

export async function addAnnotation(a: Pick<Annotation, 'paperId' | 'page' | 'rects' | 'text' | 'tag'> & { note?: string }) {
  const row: Annotation = { id: crypto.randomUUID(), note: '', createdAt: now(), updatedAt: now(), ...a };
  await db.annotations.put(row);
  if (!(await db.states.get(a.paperId))) await db.states.put({ ...blank(a.paperId), status: 'reading', lastReadAt: now() });
  changed();
  return row;
}

export async function updateAnnotation(id: string, patch: Partial<Pick<Annotation, 'tag' | 'note'>>) {
  const cur = await db.annotations.get(id);
  if (!cur) return;
  await db.annotations.put({ ...cur, ...patch, updatedAt: now() });
  changed();
}

export async function deleteAnnotation(id: string) {
  await db.annotations.delete(id);
  changed();
}

// ── ink and opened space ─────────────────────────────────────────────────────
export const inkFor = async (paperId: string) => (await db.ink.where('paperId').equals(paperId).toArray()).sort((a, b) => a.page - b.page || a.createdAt.localeCompare(b.createdAt));
export const gapsFor = async (paperId: string) => (await db.gaps.where('paperId').equals(paperId).toArray()).sort((a, b) => a.page - b.page || a.y - b.y);

/** Writes sketches and spaces as they now are (null removes one), in one step so an undo is all or nothing. */
export async function saveMargin(rows: { ink?: Record<string, Sketch | null>; gaps?: Record<string, Gap | null> }) {
  const ink = Object.entries(rows.ink ?? {}), gaps = Object.entries(rows.gaps ?? {});
  await db.transaction('rw', [db.ink, db.gaps, db.states], async () => {
    for (const [id, row] of ink) if (row) await db.ink.put(row); else await db.ink.delete(id);
    for (const [id, row] of gaps) if (row) await db.gaps.put(row); else await db.gaps.delete(id);
    const paperId = [...ink, ...gaps].find(([, row]) => row)?.[1]?.paperId;
    if (paperId && !(await db.states.get(paperId))) await db.states.put({ ...blank(paperId), status: 'reading', lastReadAt: now() });
  });
  changed();
}

// ── paper-level notes ────────────────────────────────────────────────────────
export const getNote = async (paperId: string) => (await db.notes.get(paperId))?.text ?? '';
export async function saveNote(paperId: string, text: string) {
  if (text.trim()) await db.notes.put({ paperId, text, updatedAt: now() });
  else await db.notes.delete(paperId);
  changed();
}
export const allNotes = () => db.notes.toArray();

// ── a PDF the reader supplied from their device ──────────────────────────────
export const getFile = (paperId: string) => db.files.get(paperId);
export async function saveFile(paperId: string, file: File) {
  await db.files.put({ paperId, name: file.name, data: await file.arrayBuffer(), addedAt: now() });
  changed();
}
export async function removeFile(paperId: string) {
  await db.files.delete(paperId);
  changed();
}

// ── export ───────────────────────────────────────────────────────────────────
/** A paper's notes and highlights as Markdown, for pasting into notes apps or Knowledge Loom. */
export function notesMarkdown(p: { title: string; authors: string; venue: string; year: number | null }, note: string, anns: Annotation[], margin: { gaps: Gap[]; ink: Sketch[] } = { gaps: [], ink: [] }) {
  const head = `# ${p.title}\n\n${[p.authors, [p.venue, p.year].filter(Boolean).join(' ')].filter(Boolean).join(', ')}\n`;
  const body = note.trim() ? `\n## My notes\n\n${note.trim()}\n` : '';
  const marks = anns.length
    ? `\n## Highlights\n\n${anns.map((a) => `- p. ${a.page} · ${PAPER_TAGS[a.tag].label}: "${a.text.replace(/\s+/g, ' ').trim()}"${a.note.trim() ? `\n  - ${a.note.trim().replace(/\n+/g, ' ')}` : ''}`).join('\n')}\n`
    : '';
  const quote = (t: string) => (t ? `beside "${t.replace(/\s+/g, ' ').trim()}"` : '');
  const written = margin.gaps.filter((g) => g.note.trim()).map((g) => `- p. ${g.page} ${quote(g.near)}\n  - ${g.note.trim().replace(/\n+/g, '\n    ')}`);
  // Drawings cannot be pasted as text; the ones with a name are listed so they can be found again.
  const drawn = margin.ink.filter((s) => s.label.trim()).map((s) => `- p. ${s.page} · Drawing: ${s.label.trim()} ${quote(s.near)}`.trimEnd());
  const inMargin = written.length + drawn.length ? `\n## In the margin\n\n${[...written, ...drawn].join('\n')}\n` : '';
  return head + body + marks + inMargin;
}

/** Merge the client rectangles of a selection into line boxes, as page fractions. Exported for tests. */
export function toPageRects(
  clientRects: { left: number; top: number; width: number; height: number }[],
  page: { left: number; top: number; width: number; height: number },
): Rect[] {
  const inside = clientRects
    .filter((r) => r.width > 0.5 && r.height > 0.5)
    .map((r) => {
      const left = Math.max(r.left, page.left), top = Math.max(r.top, page.top);
      const right = Math.min(r.left + r.width, page.left + page.width), bottom = Math.min(r.top + r.height, page.top + page.height);
      return { left, top, right, bottom };
    })
    .filter((r) => r.right - r.left > 0.5 && r.bottom - r.top > 0.5)
    .sort((a, b) => a.top - b.top || a.left - b.left);
  const lines: { left: number; top: number; right: number; bottom: number }[] = [];
  for (const r of inside) {
    const line = lines.find((l) => {
      const overlap = Math.min(l.bottom, r.bottom) - Math.max(l.top, r.top);
      return overlap > 0.5 * Math.min(l.bottom - l.top, r.bottom - r.top) && r.left - l.right < 14 && l.left - r.right < 14;
    });
    if (line) {
      line.left = Math.min(line.left, r.left); line.right = Math.max(line.right, r.right);
      line.top = Math.min(line.top, r.top); line.bottom = Math.max(line.bottom, r.bottom);
    } else lines.push({ ...r });
  }
  const f = (n: number) => Math.round(n * 10000) / 10000;
  return lines.map((l) => [
    f((l.left - page.left) / page.width), f((l.top - page.top) / page.height),
    f((l.right - l.left) / page.width), f((l.bottom - l.top) / page.height),
  ]);
}

/** Reset everything (tests only). */
export async function _resetPapersDb() {
  await Promise.all([db.states.clear(), db.annotations.clear(), db.notes.clear(), db.files.clear(), db.lists.clear(), db.mine.clear(), db.guides.clear(), db.ink.clear(), db.gaps.clear()]);
}

// ── your collections ──

export const allLists = () => db.lists.orderBy('updatedAt').reverse().toArray();
export const getList = (id: string) => db.lists.get(id);

export async function createList(name: string, note = '') {
  const row: ReadingList = { id: `list-${crypto.randomUUID().slice(0, 8)}`, name: name.trim() || 'Untitled collection', note, items: [], createdAt: now(), updatedAt: now() };
  await db.lists.put(row);
  changed();
  return row;
}

/** One editable copy per public list on this device. Saving again must never overwrite the reader's edits. */
export async function saveCollectionCopy(source: {
  id: string; title: string; credit: string; series: string; picks: Omit<ListItem, 'addedAt'>[];
}): Promise<ReadingList> {
  const list = await db.transaction('rw', db.lists, async () => {
    const saved = await db.lists.filter((row) => row.sourceId === source.id).first();
    if (saved) return saved;
    const stamp = now();
    const row: ReadingList = {
      id: `list-${crypto.randomUUID()}`, sourceId: source.id, name: source.title, note: `${source.credit} · ${source.series}`,
      items: source.picks.map(({ ref, title, by, startAt }) => ({ ref, title, by, startAt, addedAt: stamp })),
      createdAt: stamp, updatedAt: stamp,
    };
    await db.lists.add(row);
    return row;
  });
  changed();
  return list;
}

export async function updateList(id: string, patch: Partial<Pick<ReadingList, 'name' | 'note'>>) {
  await db.lists.update(id, { ...patch, updatedAt: now() });
  changed();
}

export async function deleteList(id: string) {
  await db.lists.delete(id);
  changed();
}

/** Read and change the list in one IndexedDB transaction so rapid saves do not overwrite each other. */
export async function setInList(id: string, item: Omit<ListItem, 'addedAt'>, on: boolean) {
  const updated = await db.lists.update(id, (list) => {
    const index = list.items.findIndex((i) => i.ref === item.ref);
    if (on === (index !== -1)) return false;
    list.updatedAt = now();
    if (on) list.items.push({ ...item, addedAt: list.updatedAt });
    else list.items.splice(index, 1);
  });
  if (updated) changed();
}

export async function moveInList(id: string, ref: string, by: -1 | 1) {
  const updated = await db.lists.update(id, (list) => {
    const { items } = list;
    const i = items.findIndex((x) => x.ref === ref);
    const j = i + by;
    if (i < 0 || j < 0 || j >= items.length) return false;
    [items[i], items[j]] = [items[j], items[i]];
    list.updatedAt = now();
  });
  if (updated) changed();
}

// ── merged catalog entries ──

const STATUS_RANK: Record<PaperStatus, number> = { want: 0, reading: 1, read: 2 };

/**
 * When the catalog merges two entries, the old id becomes an alias. What this device kept under the old id (reading
 * state, highlights, notes, an attached PDF, collection items) moves to the id it now points at, merged with anything
 * already kept there. Runs at start-up; with nothing under an old id it only looks.
 */
export async function moveAliasedPapers(map: Record<string, string> = aliases) {
  const pairs = Object.entries(map);
  if (!pairs.length) return;
  let moved = false;
  await db.transaction('rw', [db.states, db.annotations, db.notes, db.files, db.lists, db.ink, db.gaps], async () => {
    for (const [from, to] of pairs) {
      const state = await db.states.get(from);
      if (state) {
        const cur = await db.states.get(to);
        await db.states.put(cur ? {
          ...cur,
          status: STATUS_RANK[state.status] > STATUS_RANK[cur.status] ? state.status : cur.status,
          minutes: cur.minutes + state.minutes,
          addedAt: state.addedAt < cur.addedAt ? state.addedAt : cur.addedAt,
        } : { ...state, paperId: to });
        await db.states.delete(from);
        moved = true;
      }
      if (await db.annotations.where('paperId').equals(from).modify({ paperId: to })) moved = true;
      if (await db.ink.where('paperId').equals(from).modify({ paperId: to })) moved = true;
      if (await db.gaps.where('paperId').equals(from).modify({ paperId: to })) moved = true;
      const note = await db.notes.get(from);
      if (note) {
        const cur = await db.notes.get(to);
        await db.notes.put(cur?.text.trim() ? { ...cur, text: `${cur.text}\n\n${note.text}`, updatedAt: now() } : { ...note, paperId: to });
        await db.notes.delete(from);
        moved = true;
      }
      const file = await db.files.get(from);
      if (file) {
        if (!(await db.files.get(to))) await db.files.put({ ...file, paperId: to });
        await db.files.delete(from);
        moved = true;
      }
      for (const l of await db.lists.toArray()) {
        if (!l.items.some((i) => i.ref === `paper:${from}`)) continue;
        const seen = new Set<string>();
        const items = l.items.map((i) => (i.ref === `paper:${from}` ? { ...i, ref: `paper:${to}` } : i)).filter((i) => !seen.has(i.ref) && !!seen.add(i.ref));
        await db.lists.update(l.id, { items, updatedAt: now() });
        moved = true;
      }
    }
  });
  if (moved) changed();
}
if (typeof indexedDB !== 'undefined') void moveAliasedPapers().catch(() => undefined);

// ── your own papers ──

export const isMineId = (id: string) => id.startsWith('mine-');
export const allMine = () => db.mine.orderBy('addedAt').reverse().toArray();
export const getMine = (id: string) => db.mine.get(id);

/** Keeps an uploaded PDF and what is known about it; returns the new paper's id. */
export async function addMine(meta: Omit<MinePaper, 'id' | 'addedAt' | 'fileName' | 'size'>, file: Blob & { name?: string }) {
  const id = `mine-${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const name = file.name ?? 'paper.pdf';
  const data = await file.arrayBuffer();
  await db.transaction('rw', db.mine, db.files, async () => {
    await db.files.put({ paperId: id, name, data, addedAt: now() });
    await db.mine.put({ ...meta, id, fileName: name, size: file.size, addedAt: now() });
  });
  changed();
  return id;
}

export async function updateMine(id: string, patch: Partial<Pick<MinePaper, 'title' | 'authors' | 'year' | 'venue'>>) {
  await db.mine.update(id, patch);
  changed();
}

/** Removes an uploaded paper and everything kept for it: the PDF, the guide, highlights, notes and its place in collections. */
export async function deleteMine(id: string) {
  await db.transaction('rw', [db.mine, db.files, db.guides, db.states, db.annotations, db.notes, db.lists, db.ink, db.gaps], async () => {
    await db.mine.delete(id);
    await db.ink.where('paperId').equals(id).delete();
    await db.gaps.where('paperId').equals(id).delete();
    await db.files.delete(id);
    await db.guides.delete(id);
    await db.states.delete(id);
    await db.notes.delete(id);
    await db.annotations.where('paperId').equals(id).delete();
    for (const l of await db.lists.toArray()) {
      if (l.items.some((i) => i.ref === `paper:${id}`)) await db.lists.update(l.id, { items: l.items.filter((i) => i.ref !== `paper:${id}`), updatedAt: now() });
    }
  });
  changed();
}

// ── reading guides Claude wrote for you ──

export const getOwnGuide = (paperId: string) => db.guides.get(paperId);
export const allOwnGuides = () => db.guides.toArray();
export const allOwnGuideIds = async () => new Set(await db.guides.toCollection().primaryKeys());
export async function saveOwnGuide(row: OwnGuide) {
  await db.guides.put(row);
  changed();
}
export async function deleteOwnGuide(paperId: string) {
  await db.guides.delete(paperId);
  changed();
}
