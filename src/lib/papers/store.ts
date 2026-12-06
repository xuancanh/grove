/**
 * Paper reading state, annotations and notes, kept on the device (IndexedDB, its own database so the book schema
 * is untouched). Works the same in offline and server builds: papers are personal reading, nothing is uploaded.
 *
 * Highlights are anchored to a page and stored as rectangles in page fractions (0..1), so they land in the same
 * place at any zoom level, plus the quoted text so they read well in lists and exports.
 */
import Dexie, { type Table } from 'dexie';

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

export interface PaperNote { paperId: string; text: string; updatedAt: string }

/**
 * A collection you make: any mix of catalog documents (papers, open books) and Gutenberg books. Items keep a small
 * snapshot (title, byline) so the collection shows without fetching anything.
 * Refs: `paper:<catalog id>` or `pg:<Gutenberg number>`.
 */
export interface ListItem { ref: string; title: string; by?: string; addedAt: string }
export interface ReadingList { id: string; name: string; note: string; items: ListItem[]; createdAt: string; updatedAt: string }
export interface PaperFile { paperId: string; name: string; blob: Blob; addedAt: string }

class PapersDb extends Dexie {
  states!: Table<PaperState, string>;
  annotations!: Table<Annotation, string>;
  notes!: Table<PaperNote, string>;
  files!: Table<PaperFile, string>;
  lists!: Table<ReadingList, string>;
  constructor() {
    super('grove-papers');
    this.version(1).stores({
      states: 'paperId, status, lastReadAt',
      annotations: 'id, paperId, [paperId+page]',
      notes: 'paperId',
      files: 'paperId',
    });
    this.version(2).stores({ lists: 'id, updatedAt' });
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
    .sort((a, b) => a.page - b.page || a.rects[0][1] - b.rects[0][1] || a.rects[0][0] - b.rects[0][0]);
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
  await db.files.put({ paperId, name: file.name, blob: file, addedAt: now() });
  changed();
}
export async function removeFile(paperId: string) {
  await db.files.delete(paperId);
  changed();
}

// ── export ───────────────────────────────────────────────────────────────────
/** A paper's notes and highlights as Markdown, for pasting into notes apps or Knowledge Loom. */
export function notesMarkdown(p: { title: string; authors: string; venue: string; year: number | null }, note: string, anns: Annotation[]) {
  const head = `# ${p.title}\n\n${[p.authors, [p.venue, p.year].filter(Boolean).join(' ')].filter(Boolean).join(', ')}\n`;
  const body = note.trim() ? `\n## My notes\n\n${note.trim()}\n` : '';
  const marks = anns.length
    ? `\n## Highlights\n\n${anns.map((a) => `- p. ${a.page} · ${PAPER_TAGS[a.tag].label}: "${a.text.replace(/\s+/g, ' ').trim()}"${a.note.trim() ? `\n  - ${a.note.trim().replace(/\n+/g, ' ')}` : ''}`).join('\n')}\n`
    : '';
  return head + body + marks;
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
  await Promise.all([db.states.clear(), db.annotations.clear(), db.notes.clear(), db.files.clear(), db.lists.clear()]);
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

export async function updateList(id: string, patch: Partial<Pick<ReadingList, 'name' | 'note'>>) {
  await db.lists.update(id, { ...patch, updatedAt: now() });
  changed();
}

export async function deleteList(id: string) {
  await db.lists.delete(id);
  changed();
}

/** Adds or removes one item; adding again keeps the original position. */
export async function setInList(id: string, item: Omit<ListItem, 'addedAt'>, on: boolean) {
  const list = await db.lists.get(id);
  if (!list) return;
  const has = list.items.some((i) => i.ref === item.ref);
  if (on === has) return;
  const items = on ? [...list.items, { ...item, addedAt: now() }] : list.items.filter((i) => i.ref !== item.ref);
  await db.lists.update(id, { items, updatedAt: now() });
  changed();
}

export async function moveInList(id: string, ref: string, by: -1 | 1) {
  const list = await db.lists.get(id);
  if (!list) return;
  const i = list.items.findIndex((x) => x.ref === ref);
  const j = i + by;
  if (i < 0 || j < 0 || j >= list.items.length) return;
  const items = [...list.items];
  [items[i], items[j]] = [items[j], items[i]];
  await db.lists.update(id, { items, updatedAt: now() });
  changed();
}
