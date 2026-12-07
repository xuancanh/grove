/**
 * LocalProvider — offline mode: reading and note-taking only.
 *
 * IndexedDB (Dexie) replaces Postgres; the bundled catalog.json (generated
 * from grove-server's seed) replaces the seeded database; the same
 * text-import splitter handles uploads. AI and the learning system (recall
 * cards, FSRS review) are ACCOUNT FEATURES: their logic lives only in the
 * backend and these methods throw — the UI hides those surfaces offline.
 *
 * The reading/notes logic mirrors grove-server's services so local and
 * remote modes behave identically.
 */
import Dexie, { type Table } from 'dexie';
import catalogJson from '../../assets/catalog.json';
import { importText, estimateMinutes } from '../text-import';
import type {
  AiStatus, Book, Collection, Highlight, LibraryState, Rhythm, Settings,
} from '../types';
import type { DataProvider } from './provider';

// ── storage rows ─────────────────────────────────────────────────────────────

interface ChapterRow { id: string; bookId: string; no: number; title: string; estMinutes: number }
interface ParagraphRow { id: string; chapterId: string; idx: number; sentences: string[] }
interface UserBookRow {
  bookId: string; status: string; progress: number; currentChapter: number;
  addedAt: string; lastReadAt: string | null;
}
interface CollectionBookRow { id: string; collectionId: string; bookId: string }
interface SessionRow { key: string; day: string; bookId: string; minutes: number }
interface SettingsRow extends Omit<Settings, 'hasAiApiKey' | 'serverAiProvider'> { aiApiKey: string }

class GroveDb extends Dexie {
  books!: Table<Book, string>;
  chapters!: Table<ChapterRow, string>;
  paragraphs!: Table<ParagraphRow, string>;
  userBooks!: Table<UserBookRow, string>;
  collections!: Table<Collection, string>;
  collectionBooks!: Table<CollectionBookRow, string>;
  highlights!: Table<Omit<Highlight, 'bookTitle' | 'bookAuthor' | 'chapterTitle' | 'chapterNo'>, string>;
  sessions!: Table<SessionRow, string>;
  settings!: Table<SettingsRow, string>;

  constructor() {
    super('grove');
    this.version(1).stores({
      books: 'id',
      chapters: 'id, bookId, [bookId+no]',
      paragraphs: 'id, chapterId',
      userBooks: 'bookId',
      collections: 'id',
      collectionBooks: 'id, collectionId, bookId',
      highlights: 'id, bookId, chapterId',
      sessions: 'key, day',
      settings: 'userId',
    });
  }
}

const NEEDS_ACCOUNT = 'AI features and study cards need an account. Sign in to use them.';

const db = new GroveDb();
const uid = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();
const dayKey = (d: Date) => d.toISOString().slice(0, 10);

const DEFAULT_SETTINGS_ROW: SettingsRow = {
  userId: 'local', displayName: 'Reader', theme: 'paper', accent: '#B5552F',
  readFont: 'newsreader', uiFont: 'inter', density: 'comfortable', aiSurface: 'panel',
  readerSize: 1.0, dailyGoalMinutes: 30, aiProvider: 'none', aiModel: '', aiBaseUrl: '', aiApiKey: '',
};

// ── seed (bundled catalog, mirrors grove-server/src/database/seed.ts) ────────

interface SeedChapter { title: string; estMinutes?: number; paragraphs?: string[][] }
interface SeedBook {
  slug: string; title: string; subtitle?: string; author: string; year: number;
  genre: string; cover: [string, string, string]; topics: string[]; summary: string;
  chapters: SeedChapter[];
}

let seeded: Promise<void> | null = null;
function ensureSeeded(): Promise<void> {
  seeded ??= (async () => {
    if (await db.books.count() > 0) return;
    const catalog = catalogJson as unknown as SeedBook[];
    for (const b of catalog) {
      await db.books.add({
        id: b.slug, ownerId: null, title: b.title, subtitle: b.subtitle ?? '',
        author: b.author, year: b.year, genre: b.genre,
        coverBg: b.cover[0], coverFg: b.cover[1], coverAccent: b.cover[2],
        summary: b.summary, topics: b.topics, createdAt: nowIso(),
      });
      for (let i = 0; i < b.chapters.length; i++) {
        const ch = b.chapters[i];
        const chapterId = `${b.slug}-ch${i + 1}`;
        await db.chapters.add({
          id: chapterId, bookId: b.slug, no: i + 1, title: ch.title,
          estMinutes: ch.estMinutes ?? (ch.paragraphs ? estimateMinutes(ch.paragraphs) : 10),
        });
        for (let p = 0; p < (ch.paragraphs?.length ?? 0); p++) {
          await db.paragraphs.add({ id: `${chapterId}-p${p}`, chapterId, idx: p, sentences: ch.paragraphs![p] });
        }
      }
    }
  })();
  return seeded;
}

async function settingsRow(): Promise<SettingsRow> {
  await ensureSeeded();
  return (await db.settings.get('local')) ?? DEFAULT_SETTINGS_ROW;
}

function toSettings(row: SettingsRow): Settings {
  const { aiApiKey, ...rest } = row;
  return { ...rest, hasAiApiKey: !!aiApiKey, serverAiProvider: 'none' };
}

// ── highlight enrichment ─────────────────────────────────────────────────────

type HighlightRow = Omit<Highlight, 'bookTitle' | 'bookAuthor' | 'chapterTitle' | 'chapterNo'>;

async function enrichHighlights(rows: HighlightRow[]): Promise<Highlight[]> {
  const out: Highlight[] = [];
  for (const h of rows) {
    const book = await db.books.get(h.bookId);
    const chapter = await db.chapters.get(h.chapterId);
    out.push({
      ...h, bookTitle: book?.title, bookAuthor: book?.author,
      chapterTitle: chapter?.title, chapterNo: chapter?.no,
    });
  }
  return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ── the provider ─────────────────────────────────────────────────────────────

export const localProvider: DataProvider = {
  async fetchStatus() {
    await ensureSeeded();
    return { ok: true, authRequired: false };
  },

  // Catalog & books
  async fetchCatalog() {
    await ensureSeeded();
    return db.books.toArray();
  },

  async fetchBook(id) {
    await ensureSeeded();
    const book = await db.books.get(id);
    if (!book) throw new Error('Book not found');
    const chapters = (await db.chapters.where('bookId').equals(id).toArray()).sort((a, b) => a.no - b.no);
    const marks = await db.highlights.where('bookId').equals(id).toArray();
    const perChapter = new Map<string, number>();
    for (const m of marks) perChapter.set(m.chapterId, (perChapter.get(m.chapterId) ?? 0) + 1);
    return { ...book, chapters: chapters.map((c) => ({ ...c, marked: perChapter.get(c.id) ?? 0 })) };
  },

  async fetchChapter(id, no) {
    await ensureSeeded();
    const chapter = await db.chapters.where('[bookId+no]').equals([id, no]).first();
    if (!chapter) throw new Error('Chapter not found');
    const paragraphs = (await db.paragraphs.where('chapterId').equals(chapter.id).toArray()).sort((a, b) => a.idx - b.idx);
    const highlights = await enrichHighlights(await db.highlights.where('chapterId').equals(chapter.id).toArray());
    return { chapter, paragraphs, highlights };
  },

  async importBook({ title, author, genre, text, id: wanted, year, summary, coverUrl, language }) {
    await ensureSeeded();
    if (wanted && (await db.books.get(wanted))) return this.fetchBook(wanted);
    const parsed = importText(text);
    if (parsed.length === 0) throw new Error('No readable text found');
    const id = wanted ?? `upload-${uid().slice(0, 8)}`;
    await db.books.add({
      id, ownerId: 'local', title, subtitle: '', author: author || 'Unknown', year: year ?? null,
      genre: genre || 'Upload', coverBg: '#2E3B30', coverFg: '#E9E0CC', coverAccent: '#C9764A',
      summary: summary ?? '', topics: [], createdAt: nowIso(), ...(coverUrl ? { coverUrl } : {}), ...(language ? { language } : {}),
    });
    for (let i = 0; i < parsed.length; i++) {
      const chapterId = `${id}-ch${i + 1}`;
      await db.chapters.add({
        id: chapterId, bookId: id, no: i + 1, title: parsed[i].title,
        estMinutes: estimateMinutes(parsed[i].paragraphs),
      });
      for (let p = 0; p < parsed[i].paragraphs.length; p++) {
        await db.paragraphs.add({ id: `${chapterId}-p${p}`, chapterId, idx: p, sentences: parsed[i].paragraphs[p] });
      }
    }
    return this.fetchBook(id);
  },

  async deleteBook(id) {
    const book = await db.books.get(id);
    if (!book || book.ownerId !== 'local') throw new Error('Only uploaded books can be deleted');
    const chapterIds = (await db.chapters.where('bookId').equals(id).toArray()).map((c) => c.id);
    await db.transaction('rw', [db.books, db.chapters, db.paragraphs, db.userBooks, db.highlights, db.collectionBooks], async () => {
      await db.paragraphs.where('chapterId').anyOf(chapterIds).delete();
      await db.chapters.where('bookId').equals(id).delete();
      await db.highlights.where('bookId').equals(id).delete();
      await db.collectionBooks.where('bookId').equals(id).delete();
      await db.userBooks.delete(id);
      await db.books.delete(id);
    });
    return { deleted: id };
  },

  // Library (mirrors grove-server LibraryService.state)
  async fetchLibrary(): Promise<LibraryState> {
    await ensureSeeded();
    const memberships = (await db.userBooks.toArray()).sort((a, b) => b.addedAt.localeCompare(a.addedAt));
    const colls = await db.collections.toArray();
    const links = await db.collectionBooks.toArray();

    const items = [] as LibraryState['books'];
    for (const m of memberships) {
      const book = await db.books.get(m.bookId);
      if (!book) continue;
      const chapters = await db.chapters.where('bookId').equals(m.bookId).toArray();
      const totalMinutes = chapters.reduce((s, c) => s + c.estMinutes, 0);
      const notes = await db.highlights.where('bookId').equals(m.bookId).count();
      items.push({
        ...book,
        status: m.status as LibraryState['books'][number]['status'],
        progress: m.progress, currentChapter: m.currentChapter,
        addedAt: m.addedAt, lastReadAt: m.lastReadAt, notes,
        chapterCount: chapters.length,
        minutesLeft: Math.max(0, Math.round(totalMinutes * (1 - m.progress))),
        coll: links.filter((l) => l.bookId === m.bookId).map((l) => l.collectionId),
      });
    }
    return { books: items, collections: colls };
  },

  async addToLibrary(bookId) {
    await ensureSeeded();
    if (!(await db.userBooks.get(bookId))) {
      await db.userBooks.add({ bookId, status: 'unread', progress: 0, currentChapter: 1, addedAt: nowIso(), lastReadAt: null });
    }
    return this.fetchLibrary();
  },

  async updateLibraryBook(bookId, patch) {
    const row = await db.userBooks.get(bookId);
    if (!row) throw new Error('Not in library');
    await db.userBooks.put({
      ...row,
      ...(patch.status !== undefined ? { status: patch.status } : {}),
      ...(patch.progress !== undefined ? { progress: patch.progress } : {}),
      ...(patch.currentChapter !== undefined ? { currentChapter: patch.currentChapter } : {}),
      lastReadAt: nowIso(),
    });
    return { ok: true };
  },

  async removeFromLibrary(bookId) {
    await db.userBooks.delete(bookId);
    await db.collectionBooks.where('bookId').equals(bookId).delete();
    return { ok: true };
  },

  // Collections
  async createCollection(label, color) {
    const coll: Collection = { id: uid(), userId: 'local', label, color };
    await db.collections.add(coll);
    return coll;
  },
  async deleteCollection(id) {
    await db.collections.delete(id);
    await db.collectionBooks.where('collectionId').equals(id).delete();
    return { ok: true };
  },
  async setCollectionMembership(collectionId, bookId, on) {
    const existing = await db.collectionBooks.where('collectionId').equals(collectionId).and((l) => l.bookId === bookId).first();
    if (on && !existing) await db.collectionBooks.add({ id: uid(), collectionId, bookId });
    if (!on && existing) await db.collectionBooks.delete(existing.id);
    return { ok: true };
  },

  // Highlights
  async fetchHighlights(bookId) {
    await ensureSeeded();
    const rows = bookId
      ? await db.highlights.where('bookId').equals(bookId).toArray()
      : await db.highlights.toArray();
    return enrichHighlights(rows);
  },
  async createHighlight(payload) {
    const row = {
      id: uid(), userId: 'local', bookId: payload.bookId, chapterId: payload.chapterId,
      paragraphIdx: payload.paragraphIdx, sentenceIdx: payload.sentenceIdx,
      // Partial highlights keep their offsets; the fields are not indexed, so no schema change is needed.
      ...(payload.start != null && payload.end != null ? { start: payload.start, end: payload.end } : {}),
      tag: payload.tag, text: payload.text, note: payload.note ?? '', createdAt: nowIso(),
    };
    await db.highlights.add(row);
    return (await enrichHighlights([row]))[0];
  },
  async patchHighlight(id, patch) {
    const row = await db.highlights.get(id);
    if (!row) throw new Error('Highlight not found');
    const next = { ...row, ...(patch.tag !== undefined ? { tag: patch.tag } : {}), ...(patch.note !== undefined ? { note: patch.note } : {}) };
    await db.highlights.put(next);
    return (await enrichHighlights([next]))[0];
  },
  async deleteHighlight(id) {
    await db.highlights.delete(id);
    return { ok: true };
  },

  // Cards / learning — account features; logic lives in the backend only.
  async fetchCards() {
    return [];
  },
  async createCard(): Promise<never> {
    throw new Error(NEEDS_ACCOUNT);
  },
  async reviewCard(): Promise<never> {
    throw new Error(NEEDS_ACCOUNT);
  },
  async deleteCard(): Promise<never> {
    throw new Error(NEEDS_ACCOUNT);
  },

  // Sessions
  async logSession(bookId, minutes) {
    const day = dayKey(new Date());
    const key = `${day}:${bookId}`;
    const row = await db.sessions.get(key);
    await db.sessions.put({ key, day, bookId, minutes: (row?.minutes ?? 0) + minutes });
    return { ok: true };
  },
  async fetchRhythm(): Promise<Rhythm> {
    await ensureSeeded();
    const rows = await db.sessions.toArray();
    const byDay = new Map<string, number>();
    for (const r of rows) byDay.set(r.day, (byDay.get(r.day) ?? 0) + r.minutes);

    const week: Rhythm['week'] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      week.push({ day: ['S', 'M', 'T', 'W', 'T', 'F', 'S'][d.getDay()], min: byDay.get(dayKey(d)) ?? 0 });
    }
    const history: number[] = [];
    for (let w = 11; w >= 0; w--) {
      let total = 0;
      for (let i = 0; i < 7; i++) {
        const d = new Date();
        d.setDate(d.getDate() - (w * 7 + i));
        total += byDay.get(dayKey(d)) ?? 0;
      }
      history.unshift(total);
    }
    history.reverse();
    return { week, history, todayMinutes: byDay.get(dayKey(new Date())) ?? 0 };
  },

  // Settings
  async fetchSettings() {
    return toSettings(await settingsRow());
  },
  async patchSettings(patch) {
    const row = await settingsRow();
    const { hasAiApiKey: _h, serverAiProvider: _s, ...rest } = patch;
    const next: SettingsRow = { ...row, ...rest, userId: 'local' } as SettingsRow;
    await db.settings.put(next);
    return toSettings(next);
  },

  // AI — account feature; runs on the backend only.
  async fetchAiStatus(): Promise<AiStatus> {
    return { provider: 'none', model: '', configured: false };
  },
  async aiThread(): Promise<never> {
    throw new Error(NEEDS_ACCOUNT);
  },
  async aiGenerateCards(): Promise<never> {
    throw new Error(NEEDS_ACCOUNT);
  },
  async aiSearch(): Promise<never> {
    throw new Error(NEEDS_ACCOUNT);
  },
  async aiChatStream(): Promise<never> {
    throw new Error(NEEDS_ACCOUNT);
  },
};
