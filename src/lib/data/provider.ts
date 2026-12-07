/**
 * DataProvider — the full data surface the UI consumes. Two implementations:
 *
 *   LocalProvider  (local.ts)  — IndexedDB, no login, no server. The default,
 *                                and the only mode in the Capacitor app.
 *   RemoteProvider (remote.ts) — the /api/grove HTTP client, used when the
 *                                app is built for the hosted backend
 *                                (VITE_GROVE_SERVER=1).
 *
 * Matches src/lib/api.ts one-to-one so pages don't care which mode they run in.
 */
import type {
  AiStatus,
  Book,
  BookDetail,
  Card,
  ChapterContent,
  ChatMessage,
  Collection,
  Highlight,
  LibraryState,
  Rhythm,
  SearchResult,
  Settings,
} from '../types';

/** Loom's rating scale: again=Forgot, hard=Tricky, good=Easy (FSRS 1/2/3). */
export type Rating = 'again' | 'hard' | 'good';

export interface DataProvider {
  fetchStatus(): Promise<{ ok: boolean; authRequired: boolean }>;

  fetchCatalog(): Promise<Book[]>;
  fetchBook(id: string): Promise<BookDetail>;
  fetchChapter(id: string, no: number): Promise<ChapterContent>;
  /** `id` (e.g. `pg-1342` for a Gutenberg book) makes re-imports land on the same book. */
  importBook(payload: { title: string; author?: string; genre?: string; text: string; id?: string; year?: number | null; summary?: string; coverUrl?: string; language?: string }): Promise<BookDetail>;
  deleteBook(id: string): Promise<{ deleted: string }>;

  fetchLibrary(): Promise<LibraryState>;
  addToLibrary(bookId: string): Promise<LibraryState>;
  updateLibraryBook(bookId: string, patch: { status?: string; progress?: number; currentChapter?: number }): Promise<unknown>;
  removeFromLibrary(bookId: string): Promise<unknown>;

  createCollection(label: string, color: string): Promise<Collection>;
  deleteCollection(id: string): Promise<unknown>;
  setCollectionMembership(collectionId: string, bookId: string, on: boolean): Promise<unknown>;

  fetchHighlights(bookId?: string): Promise<Highlight[]>;
  createHighlight(payload: {
    bookId: string; chapterId: string; paragraphIdx: number; sentenceIdx: number;
    /** Offsets into the sentence for a partial highlight; leave both out for the whole sentence. */
    start?: number; end?: number;
    tag: string; text: string; note?: string;
  }): Promise<Highlight>;
  patchHighlight(id: string, patch: { tag?: string; note?: string }): Promise<Highlight>;
  deleteHighlight(id: string): Promise<unknown>;

  fetchCards(): Promise<Card[]>;
  createCard(payload: {
    bookId: string; highlightId?: string; front: string; back: string;
    source?: string; chapterTitle?: string;
  }): Promise<Card>;
  reviewCard(id: string, rating: Rating): Promise<unknown>;
  deleteCard(id: string): Promise<unknown>;

  logSession(bookId: string, minutes: number): Promise<unknown>;
  fetchRhythm(): Promise<Rhythm>;

  fetchSettings(): Promise<Settings>;
  patchSettings(patch: Partial<Settings> & { aiApiKey?: string }): Promise<Settings>;

  fetchAiStatus(): Promise<AiStatus>;
  aiThread(bookId: string, chapterNo: number): Promise<{ beats: string[]; summary: string }>;
  aiGenerateCards(bookId: string): Promise<{ cards: Card[]; message?: string }>;
  aiSearch(query: string): Promise<SearchResult>;
  aiChatStream(
    payload: { bookId?: string; chapterNo?: number; messages: ChatMessage[] },
    onChunk: (text: string) => void,
    signal?: AbortSignal,
  ): Promise<void>;
}
