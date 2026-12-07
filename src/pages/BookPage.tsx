/** Book landing page: cover + meta, reading actions, chapter map, and the
 *  book's memory (tag distribution + saved passages). */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, serverMode } from '../lib/data';
import { loomConnected, sendNoteToLoom, buildReadingDigest } from '../lib/loom';
import type { BookDetail, Highlight } from '../lib/types';
import { useStore } from '../lib/store';
import { Cover, I, TagDot, tagLabel } from '../components/icons';
import { AppBar, BackLink, Empty, Skeleton, Toast, linkBtn, primaryBtn, secondaryBtn, sectionH, useIsPhone, wrap } from '../components/ui';
import { goBack } from '../lib/nav';
import type { AiInit } from '../components/AICompanion';

const STATUSES: [string, string][] = [
  ['reading', 'Reading'],
  ['unread', 'To read'],
  ['finished', 'Finished'],
  ['reference', 'Reference'],
];

export default function BookPage({ openAI }: { openAI: (init?: AiInit) => void }) {
  const { bookId = '' } = useParams();
  const navigate = useNavigate();
  const { library, refreshLibrary } = useStore();
  const [book, setBook] = useState<BookDetail | null>(null);
  const [loomOn, setLoomOn] = useState(false);
  const [sendingLoom, setSendingLoom] = useState(false);
  const [notes, setNotes] = useState<Highlight[]>([]);
  const [toast, setToast] = useState('');
  const [busyCards, setBusyCards] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [allChapters, setAllChapters] = useState(false);
  const phone = useIsPhone();

  const membership = library.books.find((b) => b.id === bookId);

  useEffect(() => {
    api.fetchBook(bookId).then(setBook).catch((e) => setError(e.message || 'This book could not be loaded.'));
    api.fetchHighlights(bookId).then(setNotes).catch(() => {});
    loomConnected().then(setLoomOn);
  }, [bookId, attempt]);

  const back = () => goBack(navigate, '/library');

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2200);
  };

  const tagCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const n of notes) counts[n.tag] = (counts[n.tag] ?? 0) + 1;
    return counts;
  }, [notes]);

  const addBook = async () => {
    await api.addToLibrary(bookId);
    await refreshLibrary();
    flash('Added to your library');
  };

  /** Reading a book adds it to the library, so the place and highlights are kept. */
  const startReading = async () => {
    await api.addToLibrary(bookId);
    await refreshLibrary();
    navigate(`/read/${bookId}/1`);
  };

  const setStatus = async (status: string) => {
    await api.updateLibraryBook(bookId, { status });
    await refreshLibrary();
  };

  const sendToLoom = async () => {
    if (!book) return;
    setSendingLoom(true);
    try {
      const digest = buildReadingDigest(book, notes);
      await sendNoteToLoom(digest.title, digest.body);
      flash('Reading digest sent to your Loom vault');
    } catch (err) {
      flash((err as Error).message);
    } finally {
      setSendingLoom(false);
    }
  };

  const generateCards = async () => {
    setBusyCards(true);
    try {
      const res = await api.aiGenerateCards(bookId);
      flash(res.message ?? `${res.cards.length} cards generated from your highlights`);
    } catch (err) {
      flash((err as Error).message);
    } finally {
      setBusyCards(false);
    }
  };

  if (error) {
    return (
      <div className="grove-page" style={wrap}>
        <AppBar title="Book" back={{ label: 'Back', onClick: back }} />
        <BackLink label="Back" onClick={back} style={{ marginBottom: 22 }} />
        <Empty
          icon={<I.book size={30} />}
          title="Couldn't open this book"
          sub={error}
          action={<span style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            <button style={primaryBtn} onClick={() => { setError(''); setAttempt((n) => n + 1); }}><I.refresh size={15} /> Try again</button>
            <button style={secondaryBtn} onClick={() => navigate('/library')}>Your library</button>
          </span>}
        />
      </div>
    );
  }
  if (!book) {
    return (
      <div className="grove-page" style={wrap} role="status" aria-label="Loading the book">
        <AppBar title="" back={{ label: 'Back', onClick: back }} />
        <BackLink label="Back" onClick={back} style={{ marginBottom: 22 }} />
        <div style={{ display: 'flex', gap: phone ? 16 : 26, alignItems: 'flex-end', marginBottom: 30 }}>
          <Skeleton w={phone ? 96 : 128} h={phone ? 144 : 192} r={6} style={{ flex: 'none' }} />
          <div style={{ flex: 1, display: 'grid', gap: 12 }}>
            <Skeleton w={80} h={11} /><Skeleton w="70%" h={phone ? 26 : 38} /><Skeleton w="40%" h={14} />
          </div>
        </div>
        <Skeleton w={180} h={44} r={12} style={{ marginBottom: 30 }} />
        <Skeleton h={phone ? 300 : 360} r={18} />
      </div>
    );
  }

  const resumeChapter = membership?.currentChapter ?? 1;
  const noteCount = notes.filter((n) => n.note).length;
  // Long books: a window of chapters around the current one, the rest one tap away.
  const CHAPTER_WINDOW = 12;
  const at = Math.max(0, book.chapters.findIndex((c) => c.no === resumeChapter));
  const from = Math.max(0, Math.min(at - 2, book.chapters.length - CHAPTER_WINDOW));
  const shownChapters = allChapters || book.chapters.length <= CHAPTER_WINDOW + 3 ? book.chapters : book.chapters.slice(from, from + CHAPTER_WINDOW);

  return (
    <div className="grove-enter grove-page" style={wrap}>
      <AppBar title={book.title} back={{ label: 'Back', onClick: back }} />
      <span className="grove-hide-phone"><BackLink label="Back" onClick={back} style={{ marginBottom: 22 }} /></span>

      <div style={{ display: 'flex', gap: phone ? 16 : 26, alignItems: 'flex-end', marginBottom: phone ? 20 : 28 }}>
        <Cover book={book} w={phone ? 96 : 128} h={phone ? 144 : 192} radius={6} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <h1 style={{ fontFamily: 'var(--read)', fontWeight: 400, fontSize: phone ? 26 : 'clamp(28px, 7vw, 42px)', margin: 0, lineHeight: 1.08, overflowWrap: 'anywhere' }}>{book.title}</h1>
          {book.subtitle && <div style={{ fontFamily: 'var(--read)', fontSize: phone ? 15.5 : 18, color: 'var(--ink-2)', marginTop: 6 }}>{book.subtitle}</div>}
          <div style={{ fontSize: phone ? 14 : 15, color: 'var(--ink-2)', marginTop: phone ? 6 : 10 }}>{book.author}</div>
          <div style={{ fontSize: 13, color: 'var(--ink-3)', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
            {[book.genre, book.year ? (book.year < 0 ? `${-book.year} BC` : String(book.year)) : '',
              (membership?.progress ?? 0) > 0 ? `${Math.round((membership?.progress ?? 0) * 100)}% read` : '',
              notes.length ? `${notes.length} ${notes.length === 1 ? 'highlight' : 'highlights'}` : '',
              noteCount ? `${noteCount} ${noteCount === 1 ? 'note' : 'notes'}` : ''].filter(Boolean).join(' · ')}
          </div>
        </div>
      </div>

      {/* actions */}
      <div style={{ display: 'flex', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
        {membership ? (
          <>
            <button onClick={() => navigate(`/read/${bookId}/${resumeChapter}`)} className="press" style={{ ...primaryBtn, ...(phone ? { flex: '1 1 100%', justifyContent: 'center' } : {}) }}>
              {membership.progress > 0 || resumeChapter > 1 ? `Resume at chapter ${resumeChapter}` : 'Start reading'}
            </button>
            {loomOn && notes.length > 0 && (
              <button onClick={sendToLoom} disabled={sendingLoom} style={{ ...secondaryBtn, opacity: sendingLoom ? 0.6 : 1 }}>
                <I.notes size={16} /> {sendingLoom ? 'Sending…' : 'Send notes to Loom'}
              </button>
            )}
            {serverMode && <button onClick={generateCards} disabled={busyCards} style={{ ...secondaryBtn, opacity: busyCards ? 0.6 : 1 }}>
              <I.cards size={16} /> {busyCards ? 'Making cards…' : 'Make recall cards'}
            </button>}
            {serverMode && <button onClick={() => openAI({ bookId })} style={secondaryBtn}>
              <I.ask size={16} /> Ask about this book
            </button>}
          </>
        ) : (
          <>
            <button onClick={startReading} className="press" style={{ ...primaryBtn, ...(phone ? { flex: 1, justifyContent: 'center' } : {}) }}>
              Start reading
            </button>
            <button onClick={addBook} style={{ ...secondaryBtn, ...(phone ? { flex: 1, justifyContent: 'center' } : {}) }}>
              <I.plus size={16} /> Add to library
            </button>
          </>
        )}
      </div>

      {/* status control */}
      {membership && (
        <div role="radiogroup" aria-label="Status" style={{ display: phone ? 'flex' : 'inline-flex', gap: 4, padding: 4, borderRadius: 12, background: 'var(--surface-2)', border: '1px solid var(--line)', marginBottom: phone ? 24 : 30 }}>
          {STATUSES.map(([value, label]) => {
            const on = membership.status === value;
            return (
              <button
                key={value}
                role="radio"
                aria-checked={on}
                onClick={() => setStatus(value)}
                style={{
                  flex: phone ? 1 : 'none', minHeight: 36, padding: phone ? '8px 4px' : '8px 15px', borderRadius: 9, border: 'none', fontSize: 13, fontWeight: on ? 600 : 500, whiteSpace: 'nowrap',
                  background: on ? 'var(--surface)' : 'transparent', color: on ? 'var(--ink)' : 'var(--ink-2)',
                  boxShadow: on ? '0 1px 3px rgba(0,0,0,0.1)' : 'none',
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      )}

      {book.summary && (
        <p style={{ fontFamily: 'var(--read)', fontSize: 16.5, lineHeight: 1.6, margin: '0 0 30px', color: 'var(--ink-2)', maxWidth: 720 }}>{book.summary}</p>
      )}

      {/* chapter map */}
      <section aria-labelledby="book-contents" style={{ marginBottom: 32, maxWidth: 760 }}>
        <h2 id="book-contents" style={sectionH}>Contents <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--ink-3)' }}>{book.chapters.length} {book.chapters.length === 1 ? 'chapter' : 'chapters'}</span></h2>
        <div style={{ marginTop: 8 }}>
          {shownChapters.map((ch, i) => {
            const active = membership && ch.no === membership.currentChapter && membership.status === 'reading';
            const done = membership && ch.no < membership.currentChapter;
            // The number only when the title does not already carry one ("Chapter 3", "Book II", "1. …").
            const numbered = /^(chapter|book|part|letter|verses?|canto|act)\b|^[\divxlc]+[.:)\s]/i.test(ch.title.trim());
            return (
              <button
                key={ch.no}
                className="row-hover"
                onClick={() => navigate(`/read/${bookId}/${ch.no}`)}
                aria-current={active ? 'true' : undefined}
                style={{
                  display: 'flex', alignItems: 'center', gap: 14, padding: '10px 8px', minHeight: 52,
                  textAlign: 'left', width: '100%', border: 'none', borderTop: i ? '1px solid var(--line)' : 'none',
                  background: active ? 'var(--surface-2)' : 'transparent',
                  color: 'inherit',
                }}
              >
                {!numbered && (
                  <span className="grove-chrome" style={{ fontSize: 13, width: 22, flex: 'none', color: 'var(--ink-3)', fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>
                    {ch.no}
                  </span>
                )}
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontFamily: 'var(--read)', fontSize: 15.5, lineHeight: 1.25, fontWeight: active ? 600 : 400, opacity: done ? 0.65 : 1 }}>
                    {ch.title}
                  </span>
                  <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>
                    {ch.estMinutes} min{(ch.marked ?? 0) > 0 ? ` · ${ch.marked} marked` : ''}
                  </span>
                </span>
                {active ? (
                  <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--ink-2)' }}>Reading</span>
                ) : done ? (
                  <I.check size={15} style={{ color: 'var(--ink-3)' }} />
                ) : (
                  <I.chevron size={15} style={{ color: 'var(--ink-3)' }} />
                )}
              </button>
            );
          })}
        </div>
        {shownChapters.length < book.chapters.length && (
          <button onClick={() => setAllChapters(true)} style={{ ...linkBtn, width: '100%', justifyContent: 'center', minHeight: 44, marginTop: 4, borderTop: '1px solid var(--line)' }}>
            Show all {book.chapters.length} chapters <I.chevronDown size={15} />
          </button>
        )}
      </section>

      {/* your highlights */}
      {notes.length > 0 && (
        <section aria-labelledby="book-highlights" style={{ marginBottom: 30, maxWidth: 760 }}>
          <h2 id="book-highlights" style={sectionH}>Your highlights</h2>
          <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', margin: '8px 0 6px' }}>
            {Object.entries(tagCounts).map(([t, c]) => (
              <span key={t} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: 'var(--ink-2)', fontVariantNumeric: 'tabular-nums' }}>
                <TagDot tag={t} /> {tagLabel(t)} {c}
              </span>
            ))}
          </div>
          <div>
            {notes.map((n) => (
              <div key={n.id} style={{ padding: '16px 0 8px', borderTop: '1px solid var(--line)' }}>
                <div style={{ fontFamily: 'var(--read)', fontSize: 17, lineHeight: 1.45 }}>“{n.text}”</div>
                {n.note && (
                  <div style={{ fontSize: 13.5, color: 'var(--ink-2)', marginTop: 10, paddingLeft: 12, borderLeft: '2px solid var(--line-2)', lineHeight: 1.5 }}>{n.note}</div>
                )}
                <div className="grove-chrome" style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, fontSize: 12, color: 'var(--ink-3)', flexWrap: 'wrap' }}>
                  <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                    <TagDot tag={n.tag} size={7} /> {tagLabel(n.tag)}
                  </span>
                  · <span>{n.chapterTitle}</span> ·{' '}
                  <button onClick={() => navigate(`/read/${bookId}/${n.chapterNo}`)} style={{ ...linkBtn, fontSize: 12, minHeight: 40 }}>
                    Go to chapter <I.arrowRight size={12} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {toast && <Toast message={toast} />}
    </div>
  );
}
