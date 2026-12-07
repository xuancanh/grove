/** Library home: the book you are reading, this week's reading time and one highlight once there are any, then the shelf. */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../lib/store';
import { api } from '../lib/data';
import type { Book, Highlight, LibraryBook, Rhythm } from '../lib/types';
import { Cover, CoverImage, I } from '../components/icons';
import { bookCoverUrl } from '../lib/books/covers';
import { UploadModal } from '../components/UploadModal';
import { MyPapers } from '../components/papers/MyPapers';
import { ScreenHead, wrap, sectionH, shelfGrid, primaryBtn, secondaryBtn, linkBtn, Empty, Skeleton, useIsPhone } from '../components/ui';

export default function Library() {
  const { library, settings, refreshLibrary } = useStore();
  const navigate = useNavigate();
  const phone = useIsPhone();
  const [rhythm, setRhythm] = useState<Rhythm | null>(null);
  const [notes, setNotes] = useState<Highlight[]>([]);
  const [pick, setPick] = useState(0);
  // Ready-to-read books, offered when the library is empty.
  const [starters, setStarters] = useState<Book[] | null>(null);
  const [adding, setAdding] = useState('');
  const [uploadOpen, setUploadOpen] = useState<false | 'any' | 'paper'>(false);
  const empty = library.books.length === 0;

  useEffect(() => {
    api.fetchRhythm().then(setRhythm).catch(() => {});
    api.fetchHighlights().then((n) => { setNotes(n); setPick(Math.random()); }).catch(() => {});
  }, []);
  useEffect(() => {
    if (!empty || starters) return;
    api.fetchCatalog()
      .then((all) => setStarters(all.filter((b) => !b.id.startsWith('pg-') && !b.id.startsWith('upload-')).slice(0, 6)))
      .catch(() => setStarters([]));
  }, [empty, starters]);

  const cont = useMemo(() => {
    const reading = library.books.filter((b) => b.status === 'reading');
    reading.sort((a, b) => (b.lastReadAt ?? '').localeCompare(a.lastReadAt ?? ''));
    return reading[0] ?? null;
  }, [library.books]);

  const resurfaced = useMemo(() => {
    if (notes.length === 0) return null;
    return notes[Math.floor(pick * notes.length)];
  }, [notes, pick]);

  const addStarter = async (id: string) => {
    setAdding(id);
    try { await api.addToLibrary(id); await refreshLibrary(); } finally { setAdding(''); }
  };

  const heroActions = cont && (
    <div style={{ display: 'flex', gap: 10, ...(phone ? { flexBasis: '100%' } : {}) }}>
      <button
        onClick={(e) => { e.stopPropagation(); navigate(`/read/${cont.id}/${cont.currentChapter}`); }}
        className="press"
        style={{ ...primaryBtn, ...(phone ? { flex: 1, justifyContent: 'center' } : {}) }}
      >
        Resume{cont.minutesLeft ? ` · ${formatLeft(cont.minutesLeft)} left` : ''}
      </button>
      <button onClick={(e) => { e.stopPropagation(); navigate(`/book/${cont.id}`); }} style={secondaryBtn}>
        Details
      </button>
    </div>
  );

  return (
    <div className="grove-enter grove-page" style={wrap}>
      <ScreenHead
        bar
        title="Library"
        barAction={empty ? undefined : (
          <button onClick={() => navigate('/browse')} aria-label="Organise your library" style={{ width: 44, height: 44, border: 'none', background: 'none', color: 'var(--ink-2)', display: 'grid', placeItems: 'center' }}><I.rows size={20} /></button>
        )}
      />

      {empty ? (
        <>
          <div style={{ marginBottom: 36, maxWidth: 560 }}>
            <h2 style={{ ...sectionH, marginBottom: 6 }}>Nothing on your shelves yet</h2>
            <p style={{ fontSize: 14, color: 'var(--ink-2)', margin: '0 0 16px', lineHeight: 1.5 }}>
              Start with a book below, find papers and classics in Discover, or upload a PDF or an EPUB.
            </p>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="press" style={{ ...primaryBtn, ...(phone ? { flex: 1, justifyContent: 'center' } : {}) }} onClick={() => navigate('/discover')}>
                Discover
              </button>
              <button className="press" style={{ ...secondaryBtn, ...(phone ? { flex: 1, justifyContent: 'center' } : {}) }} onClick={() => setUploadOpen('any')}>
                <I.upload size={16} /> Upload
              </button>
            </div>
          </div>
          <MyPapers onUpload={() => setUploadOpen('paper')} />
          <h2 style={{ ...sectionH, marginBottom: 14 }}>Classics with chapter summaries</h2>
          {starters === null ? (
            <div style={starterGrid}>
              {Array.from({ length: 6 }, (_, i) => (
                <div key={i} style={{ display: 'grid', gap: 8 }}><Skeleton h={phone ? 150 : 180} r={6} /><Skeleton w="80%" h={13} /><Skeleton w="50%" h={11} /></div>
              ))}
            </div>
          ) : starters.length === 0 ? (
            <Empty title="Couldn't load the starter books" sub="Check your connection, or find books in Discover." action={<button style={secondaryBtn} onClick={() => setStarters(null)}><I.refresh size={15} /> Try again</button>} />
          ) : (
            <div style={starterGrid}>
              {starters.map((b) => (
                <div key={b.id} style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
                  <button onClick={() => navigate(`/book/${b.id}`)} aria-label={`${b.title}, ${b.author}`} className="press" style={{ border: 'none', background: 'none', padding: 0, textAlign: 'left', color: 'inherit', display: 'grid', gap: 8 }}>
                    <CoverFluid book={b as unknown as LibraryBook} />
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: 'block', fontFamily: 'var(--read)', fontSize: 15, lineHeight: 1.2, ...clamp2 }}>{b.title}</span>
                      <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-3)', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.author}</span>
                    </span>
                  </button>
                  <button onClick={() => addStarter(b.id)} disabled={adding !== ''} aria-label={`Add ${b.title}`}
                    style={{ ...linkBtn, marginTop: 'auto', minHeight: 40, fontSize: 12.5, opacity: adding && adding !== b.id ? 0.5 : 1 }}>
                    {adding === b.id ? 'Adding…' : <><I.plus size={13} /> Add</>}
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          {cont && (
            <section aria-label="Continue reading" style={{ marginBottom: 28 }}>
              <div
                onClick={() => navigate(`/book/${cont.id}`)}
                style={{ display: 'flex', gap: phone ? 16 : 24, cursor: 'pointer', alignItems: phone ? 'flex-start' : 'center', flexWrap: 'wrap' }}
              >
                <Cover book={cont} w={phone ? 76 : 104} h={phone ? 114 : 156} radius={phone ? 4 : 5} />
                <div style={{ flex: '1 1 160px', minWidth: 0 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--ink-2)', marginBottom: 6 }}>Continue reading</div>
                  <div style={{ fontFamily: 'var(--read)', fontSize: phone ? 21 : 25, lineHeight: 1.15, marginBottom: 4, ...clamp2 }}>{cont.title}</div>
                  <div style={{ fontSize: phone ? 13 : 14, color: 'var(--ink-2)', marginBottom: phone ? 12 : 16 }}>
                    {cont.author} · Chapter {cont.currentChapter} of {cont.chapterCount}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: phone ? 0 : 16 }}>
                    <div style={{ flex: 1, maxWidth: 320, height: 4, borderRadius: 4, background: 'var(--surface-2)', overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${cont.progress * 100}%`, background: 'var(--accent)' }} />
                    </div>
                    <span style={{ fontSize: 12.5, color: 'var(--ink-3)', fontVariantNumeric: 'tabular-nums' }}>{Math.round(cont.progress * 100)}%</span>
                  </div>
                  {!phone && heroActions}
                </div>
                {phone && heroActions}
              </div>
            </section>
          )}

          <ReadingTime rhythm={rhythm} goal={settings.dailyGoalMinutes} />
          {resurfaced && <FromHighlights note={resurfaced} onGoto={() => navigate('/study')} />}

          <MyPapers onUpload={() => setUploadOpen('paper')} />

          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 14, gap: 16 }}>
            <h2 style={{ ...sectionH, marginRight: 'auto' }}>On your shelves <span style={{ fontSize: 13, fontWeight: 400, color: 'var(--ink-3)', fontVariantNumeric: 'tabular-nums' }}>{library.books.length}</span></h2>
            <button onClick={() => setUploadOpen('any')} style={{ ...linkBtn, minHeight: 40 }}><I.upload size={15} /> Upload</button>
            <button onClick={() => navigate('/browse')} style={{ ...linkBtn, minHeight: 40 }}>Organise <I.arrowRight size={15} /></button>
          </div>
          <div style={{ ...shelfGrid, gridTemplateColumns: `repeat(auto-fill, minmax(${phone ? 100 : 140}px, 1fr))`, gap: phone ? '20px 14px' : 28 }}>
            {library.books.map((b) => (
              <ShelfBook key={b.id} book={b} onOpen={() => navigate(`/book/${b.id}`)} />
            ))}
          </div>
        </>
      )}
      {uploadOpen && <UploadModal start={uploadOpen} onClose={() => setUploadOpen(false)} onDone={(id) => { setUploadOpen(false); refreshLibrary(); navigate(`/book/${id}`); }}
        onPaper={(id) => { setUploadOpen(false); navigate(`/paper/${id}`); }} />}
    </div>
  );
}

const starterGrid: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(30%, 132px), 1fr))', gap: '22px 14px' };
const clamp2: CSSProperties = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' };

/** 627 min reads as 10 h 27 min. */
function formatLeft(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  return m ? `${h} h ${m} min` : `${h} h`;
}

/**
 * This week's reading: total time, the streak, today against the daily goal, and a bar per day. Shown once there is
 * any reading time; before that it would only be a row of zeros.
 */
function ReadingTime({ rhythm, goal }: { rhythm: Rhythm | null; goal: number }) {
  const data = rhythm?.week ?? [];
  const total = data.reduce((a, d) => a + d.min, 0);
  const todayMin = rhythm?.todayMinutes ?? 0;
  if (!total && !todayMin) return null;
  const max = Math.max(...data.map((d) => d.min), 1);
  const streak = (() => {
    let s = 0;
    for (let i = data.length - 1; i >= 0; i--) {
      if (data[i].min > 0) s++;
      else if (i < data.length - 1) break;
    }
    return s;
  })();
  const pct = Math.min(1, todayMin / Math.max(1, goal));
  const R = 22;
  const C = 2 * Math.PI * R;
  return (
    <section aria-labelledby="lib-week" style={{ marginBottom: 32, maxWidth: 680 }}>
      <h2 id="lib-week" style={{ ...sectionH, marginBottom: 12 }}>This week</h2>
      <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap', marginBottom: 16 }}>
        <div>
          <div style={{ fontSize: 26, fontWeight: 600, fontVariantNumeric: 'tabular-nums', lineHeight: 1.1 }}>{Math.floor(total / 60)} h {total % 60} min</div>
          <div style={{ fontSize: 13, color: 'var(--ink-2)', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>{streak}-day streak</div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginLeft: 'auto' }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--ink-2)' }}>{pct >= 1 ? 'Goal met' : "Today's goal"}</div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2, fontVariantNumeric: 'tabular-nums' }}>{todayMin} of {goal} min</div>
          </div>
          <svg width="54" height="54" viewBox="0 0 54 54" role="img" aria-label={`${todayMin} of ${goal} minutes today`}>
            <circle cx="27" cy="27" r={R} fill="none" stroke="var(--surface-2)" strokeWidth="5" />
            <circle cx="27" cy="27" r={R} fill="none" stroke="var(--accent)" strokeWidth="5" strokeLinecap="round"
              strokeDasharray={C} strokeDashoffset={C * (1 - pct)} transform="rotate(-90 27 27)" />
          </svg>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 76 }}>
        {data.map((d, i) => (
          <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
            <div style={{ width: '100%', maxWidth: 30, height: `${Math.max(3, (d.min / max) * 56)}px`, borderRadius: 4,
              background: d.min === 0 ? 'var(--surface-2)' : i === data.length - 1 ? 'var(--accent)' : 'color-mix(in srgb, var(--accent) 42%, var(--surface-2))' }} />
            <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>{d.day}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/** One of your highlights, brought back: the quote and the book it is from. */
function FromHighlights({ note, onGoto }: { note: Highlight; onGoto: () => void }) {
  return (
    <section aria-labelledby="lib-highlight" style={{ marginBottom: 32, maxWidth: 680 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 8 }}>
        <h2 id="lib-highlight" style={{ ...sectionH, marginRight: 'auto' }}>From your highlights</h2>
        <button onClick={onGoto} style={{ ...linkBtn, minHeight: 40 }}>All highlights <I.arrowRight size={14} /></button>
      </div>
      <blockquote style={{ margin: 0, fontFamily: 'var(--read)', fontSize: 18, lineHeight: 1.45, color: 'var(--ink)', display: '-webkit-box', WebkitLineClamp: 5, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
        “{note.text}”
      </blockquote>
      <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 8 }}>{note.bookTitle} · {note.bookAuthor}</div>
    </section>
  );
}

function ShelfBook({ book, onOpen }: { book: LibraryBook; onOpen: () => void }) {
  const done = book.status === 'finished' || book.progress >= 1;
  return (
    <button onClick={onOpen} className="press" aria-label={`${book.title}, ${book.author}`} style={{ background: 'none', border: 'none', padding: 0, textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 10, color: 'inherit', minWidth: 0 }}>
      <div style={{ position: 'relative', width: '100%' }}>
        <div style={{ width: '100%' }}>
          <CoverFluid book={book} />
        </div>
        {book.progress > 0 && !done && (
          <div style={{ position: 'absolute', left: 8, right: 8, bottom: 8, height: 4, borderRadius: 3, background: 'rgba(0,0,0,0.35)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${book.progress * 100}%`, background: book.coverAccent }} />
          </div>
        )}
        {done && (
          <span style={{ position: 'absolute', top: 8, right: 8, background: 'var(--ink)', color: 'var(--page)', borderRadius: 20, padding: '3px 9px', fontSize: 11, fontWeight: 600 }}>
            Finished
          </span>
        )}
      </div>
      <div style={{ minWidth: 0, width: '100%' }}>
        <div style={{ fontFamily: 'var(--read)', fontSize: 15, lineHeight: 1.2, ...clamp2 }}>{book.title}</div>
        <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{book.author}</div>
      </div>
    </button>
  );
}

/** Full-width cover for the shelf grid. */
function CoverFluid({ book }: { book: LibraryBook }) {
  return (
    <div
      style={{
        width: '100%', aspectRatio: '2 / 3', borderRadius: 6, background: book.coverBg, color: book.coverFg,
        position: 'relative', overflow: 'hidden',
        boxShadow: '0 1px 0 rgba(0,0,0,0.04), 0 8px 22px -10px rgba(0,0,0,0.45)',
      }}
    >
      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, background: 'rgba(255,255,255,0.12)' }} />
      <div style={{ position: 'absolute', left: 5, top: 0, bottom: 0, width: 1, background: 'rgba(0,0,0,0.18)' }} />
      <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '14% 12% 12% 14%' }}>
        <div style={{ fontFamily: "'Newsreader', serif", fontWeight: 500, lineHeight: 1.08, fontSize: 'clamp(13px, 3.6vw, 18px)', overflow: 'hidden' }}>{book.title}</div>
        <div>
          <div style={{ width: 44, height: 2, background: book.coverAccent, marginBottom: 7, opacity: 0.9 }} />
          <div style={{ fontFamily: "'Hanken Grotesk', sans-serif", fontSize: 10, opacity: 0.78, letterSpacing: '0.02em', textTransform: 'uppercase' }}>{book.author}</div>
        </div>
      </div>
      <CoverImage src={bookCoverUrl(book)} />
    </div>
  );
}
