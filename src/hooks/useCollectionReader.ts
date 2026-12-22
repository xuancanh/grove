import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/data';
import { currentRef, externalReading } from '../lib/curated/links';
import { editions } from '../lib/curated/editions';
import { ownedEditions } from '../lib/curated/owned';
import { volumesFor, type ReadingPick } from '../lib/curated/types';
import { groveId, openInGrove, type PgBook } from '../lib/books/gutenberg';
import { openSeInGrove, seGroveId } from '../lib/books/standard';
import { archiveLinks, archiveOf, type ArchiveBook } from '../lib/books/archives';
import { isArticlePath } from '../lib/library/contract';
import { libRoute } from '../lib/library/routes';
import { allMine, type ListItem, type MinePaper } from '../lib/papers/store';
import { useStore } from '../lib/store';
import type { Book } from '../lib/types';

type Item = Omit<ListItem, 'addedAt'>;

/** Public lists and personal copies open the same edition and resume at the reader's current chapter. */
export function useCollectionReader() {
  const navigate = useNavigate();
  const { library, refreshLibrary } = useStore();
  const [pdfs, setPdfs] = useState<MinePaper[]>([]);
  const [catalog, setCatalog] = useState<Book[]>([]);
  const owned = useMemo(() => ownedEditions(library.books, pdfs, catalog), [library.books, pdfs, catalog]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [failedRef, setFailedRef] = useState('');
  const [volumePicker, setVolumePicker] = useState<{ title: string; items: ReadingPick[] } | null>(null);
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    allMine().then((items) => { if (active.current) setPdfs(items); }).catch(() => {});
    api.fetchCatalog().then((items) => { if (active.current) setCatalog(items); }).catch(() => {});
    return () => { active.current = false; };
  }, []);

  function membership(ref: string) {
    const id = ref.startsWith('se:') ? seGroveId(ref.slice(3)) : ref.startsWith('pg:') ? groveId(+ref.slice(3)) : null;
    return id ? library.books.find((b) => b.id === id) : undefined;
  }

  async function open({ ref: saved, title, by, startAt }: Item, archive?: ArchiveBook) {
    if (busy) return;
    const ref = currentRef(saved);
    setError('');
    setFailedRef('');
    const volumes = volumesFor(ref);
    if (volumes) {
      setVolumePicker({ title, items: volumes });
      return;
    }
    const uploaded = owned(ref, archive);
    if (uploaded) {
      if (uploaded.add) {
        setBusy(ref);
        try {
          await api.addToLibrary(uploaded.add);
          await refreshLibrary();
        } catch {
          setError('Could not open your copy. Try again from your library.');
          setFailedRef(ref);
          setBusy(null);
          return;
        }
      }
      if (active.current) navigate(uploaded.path);
      return;
    }
    const external = archive ? archiveLinks(archive)[0]?.url : externalReading(ref);
    if (external) {
      window.open(external, '_blank', 'noopener,noreferrer');
      return;
    }
    const source = archiveOf(ref);
    if (source) {
      navigate('/c/' + source + '?q=' + encodeURIComponent(title));
      return;
    }
    if (ref.startsWith('lib:')) {
      if (isArticlePath(ref.slice(4))) navigate(libRoute(ref.slice(4)));
      return;
    }
    if (ref.startsWith('paper:')) {
      navigate(`/paper/${ref.slice(6)}`);
      return;
    }
    if (!/^(se:|pg:\d+$)/.test(ref)) { setError('This reading is unavailable.'); return; }
    const own = membership(ref);
    if (own && !startAt) {
      navigate(`/read/${own.id}/${own.currentChapter || 1}`);
      return;
    }
    setBusy(ref);
    try {
      let bookId: string;
      if (own) {
        bookId = own.id;
      } else if (ref.startsWith('se:')) {
        const edition = Object.values(editions).find((b) => b.ref === ref);
        bookId = await openSeInGrove({ slug: ref.slice(3), title: edition?.title ?? title, authors: edition?.by ?? by ?? null, words: null, subjects: null });
      } else {
        const id = +ref.slice(3);
        // An already imported book or a cached book file can still open without the online index.
        const row: PgBook = await fetch(`/api/books/${id}`).then((r) => r.ok ? r.json() : null).catch(() => null);
        bookId = await openInGrove(row ?? { id, title, authors: by ?? null, language: null, subjects: null, shelves: null, issued: null, rank: null });
      }
      if (!own) await refreshLibrary();
      // Chapter numbers change between editions. Older imports may have the whole anthology in one chapter.
      const section = startAt && (await api.fetchBook(bookId)).chapters.find((c) =>
        c.title === startAt || c.title.startsWith(`${startAt}:`));
      const chapter = section ? section.no : own?.currentChapter || 1;
      if (active.current) navigate(`/read/${bookId}/${chapter}`);
    } catch (e) {
      setFailedRef(ref);
      setError(navigator.onLine ? (e as Error).message : 'Connect to the internet to open this book for the first time.');
      setBusy(null);
    }
  }

  return { busy, error, failedRef, open, membership, owned, volumePicker, closePicker: () => setVolumePicker(null) };
}
