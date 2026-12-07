/** Library home: continue-reading hero, rhythm + resurfaced cards, shelf grid. */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { useStore } from '../lib/store';
import { api } from '../lib/data';
import type { Book, Highlight, LibraryBook, Rhythm } from '../lib/types';
import { Cover, CoverImage, Glyph, I } from '../components/icons';
import { bookCoverUrl } from '../lib/books/covers';
import { UploadModal } from '../components/UploadModal';
import { MyPapers } from '../components/papers/MyPapers';
import { ScreenHead, wrap, card, sectionH, shelfGrid, primaryBtn, secondaryBtn, linkBtn, Empty, Skeleton, useIsPhone } from '../components/ui';
import { useStartedBooks } from '../lib/library/useBooks';
import { bookCover, bookRoute } from '../lib/library/books';
import { libRoute } from '../lib/library/routes';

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
  // Interview library books the reader has started (on this device): on the shelves, and in "Continue reading".
  const started = useStartedBooks();
  const empty = library.books.length === 0 && started.length === 0;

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

  // "Continue reading" shows whichever was read last: a book in the library or an interview library book.
  const hero = useMemo(() => {
    const lib = started.find((b) => b.progress.resume && b.progress.read < b.progress.total);
    if (lib && (!cont || (lib.progress.updatedAt ?? '') > (cont.lastReadAt ?? ''))) {
      const { book, progress } = lib;
      return {
        cover: bookCover(book), title: book.group.title, pct: progress.read / progress.total,
        line: `Interview library · Chapter ${progress.resume!.label} of ${book.parts.length}`,
        resume: libRoute(progress.resume!.article.path), details: bookRoute(book.group.id), left: '',
      };
    }
    if (!cont) return null;
    return {
      cover: cont, title: cont.title, pct: cont.progress, line: `${cont.author} · Chapter ${cont.currentChapter} of ${cont.chapterCount}`,
      resume: `/read/${cont.id}/${cont.currentChapter}`, details: `/book/${cont.id}`, left: cont.minutesLeft ? ` · ${formatLeft(cont.minutesLeft)} left` : '',
    };
  }, [cont, started]);

  const resurfaced = useMemo(() => {
    if (notes.length === 0) return null;
    return notes[Math.floor(pick * notes.length)];
  }, [notes, pick]);

  const addStarter = async (id: string) => {
    setAdding(id);
    try { await api.addToLibrary(id); await refreshLibrary(); } finally { setAdding(''); }
  };

  const heroActions = hero && (
              <div style={{ display: 'flex', gap: 10, ...(phone ? { flexBasis: '100%' } : {}) }}>
                <button
                  onClick={(e) => { e.stopPropagation(); navigate(hero.resume); }}
                  className="press"
                  style={{ ...primaryBtn, ...(phone ? { flex: 1, justifyContent: 'center' } : {}) }}
                >
                  <I.book size={16} /> Resume{hero.left}
                </button>
                <button onClick={(e) => { e.stopPropagation(); navigate(hero.details); }} style={secondaryBtn}>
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
          <button onClick={() => navigate('/browse')} aria-label="Organise your library" style={{ width: 44, height: 44, border: 'none', background: 'none', color: 'var(--accent)', display: 'grid', placeItems: 'center' }}><I.rows size={20} /></button>
        )}
      />

      {empty ? (
        <>
          <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 20, padding: phone ? 18 : 24, marginBottom: 30, flexWrap: 'wrap' }}>
            <span className="grove-hide-phone" style={{ width: 52, height: 52, borderRadius: 14, flex: 'none', display: 'grid', placeItems: 'center', background: 'color-mix(in srgb, var(--accent) 12%, transparent)', color: 'var(--accent)' }}>
              <I.library size={26} />
            </span>
            <div style={{ flex: '1 1 240px', minWidth: 0 }}>
              <div style={{ fontFamily: 'var(--read)', fontSize: 21, lineHeight: 1.2 }}>Nothing on your shelves yet</div>
              <div style={{ fontSize: 13.5, color: 'var(--ink-2)', marginTop: 5, lineHeight: 1.5 }}>
                Start with a book below, find papers and classics in Discover, or upload a PDF or an EPUB.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, ...(phone ? { flexBasis: '100%' } : {}) }}>
              <button style={{ ...secondaryBtn, ...(phone ? { flex: 1, justifyContent: 'center' } : {}) }} onClick={() => setUploadOpen('any')}>
                <I.upload size={16} /> Upload
              </button>
              <button style={{ ...primaryBtn, ...(phone ? { flex: 1, justifyContent: 'center' } : {}) }} onClick={() => navigate('/discover')}>
                Discover <I.arrowRight size={16} />
              </button>
            </div>
          </div>
          <MyPapers onUpload={() => setUploadOpen('paper')} />
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginBottom: 14 }}>
            <h2 style={{ ...sectionH, fontSize: 21 }}>Classics with chapter summaries</h2>
          </div>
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
                <div key={b.id} style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0 }}>
                  <button onClick={() => navigate(`/book/${b.id}`)} aria-label={`${b.title}, ${b.author}`} className="press" style={{ border: 'none', background: 'none', padding: 0, textAlign: 'left', color: 'inherit', display: 'grid', gap: 8 }}>
                    <CoverFluid book={b as unknown as LibraryBook} />
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: 'block', fontFamily: 'var(--read)', fontSize: 15, lineHeight: 1.2, ...clamp2 }}>{b.title}</span>
                      <span style={{ display: 'block', fontSize: 12, color: 'var(--ink-3)', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.author}</span>
                    </span>
                  </button>
                  <button onClick={() => addStarter(b.id)} disabled={adding !== ''} aria-label={`Add ${b.title}`} style={{ ...secondaryBtn, marginTop: 'auto', padding: '0 10px', height: 36, fontSize: 12.5, justifyContent: 'center', opacity: adding && adding !== b.id ? 0.5 : 1 }}>
                    {adding === b.id ? 'Adding…' : <><I.plus size={13} /> Add</>}
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          {hero && (
            <div
              onClick={() => navigate(hero.details)}
              className="hover-lift"
              style={{
                display: 'flex', gap: phone ? 16 : 26, padding: phone ? 16 : 26, borderRadius: 20, cursor: 'pointer', marginBottom: 18,
                background: 'var(--surface)', border: '1px solid var(--line)', alignItems: phone ? 'flex-start' : 'center',
                position: 'relative', overflow: 'hidden', flexWrap: 'wrap',
              }}
            >
              <Cover book={hero.cover} w={phone ? 76 : 120} h={phone ? 114 : 180} radius={phone ? 4 : 6} />
              <div style={{ flex: '1 1 160px', minWidth: 0 }}>
                <div className="eyebrow" style={{ color: 'var(--accent)', marginBottom: phone ? 6 : 10 }}>Continue reading</div>
                <div style={{ fontFamily: 'var(--read)', fontSize: phone ? 21 : 27, lineHeight: 1.12, marginBottom: 4, ...clamp2 }}>{hero.title}</div>
                <div style={{ fontSize: phone ? 13 : 14, color: 'var(--ink-2)', marginBottom: phone ? 12 : 18 }}>
                  {hero.line}
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: phone ? 0 : 18 }}>
                  <div style={{ flex: 1, maxWidth: 320, height: 5, borderRadius: 4, background: 'var(--surface-2)', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${hero.pct * 100}%`, background: 'var(--accent)' }} />
                  </div>
                  <span style={{ fontFamily: 'var(--mono)', fontSize: 12, color: 'var(--ink-3)' }}>{Math.round(hero.pct * 100)}%</span>
                </div>
                {!phone && heroActions}
              </div>
              {phone && heroActions}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gap: 18, marginBottom: phone ? 30 : 40 }} className="grove-cols">
            <RhythmCard rhythm={rhythm} goal={settings.dailyGoalMinutes} />
            <ResurfacedCard note={resurfaced} onGoto={() => navigate('/study')} />
          </div>

          <MyPapers onUpload={() => setUploadOpen('paper')} />

          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: 16, gap: 16 }}>
            <h2 style={{ ...sectionH, fontSize: 21, marginRight: 'auto' }}>On your shelves <span style={{ fontFamily: 'var(--ui)', fontSize: 13, color: 'var(--ink-3)' }}>{library.books.length + started.length}</span></h2>
            <button onClick={() => setUploadOpen('any')} style={{ ...linkBtn, minHeight: 40 }}><I.upload size={15} /> Upload</button>
            <button onClick={() => navigate('/browse')} style={{ ...linkBtn, minHeight: 40 }}>Organise <I.arrowRight size={15} /></button>
          </div>
          <div style={{ ...shelfGrid, gridTemplateColumns: `repeat(auto-fill, minmax(${phone ? 100 : 140}px, 1fr))`, gap: phone ? '20px 14px' : 28 }}>
            {library.books.map((b) => (
              <ShelfBook key={b.id} book={b} onOpen={() => navigate(`/book/${b.id}`)} />
            ))}
            {started.map(({ book, progress }) => (
              <ShelfBook key={book.group.id} onOpen={() => navigate(bookRoute(book.group.id))}
                book={{ ...bookCover(book), status: progress.read >= progress.total ? 'finished' : 'reading', progress: progress.read / progress.total }} />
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

function RhythmCard({ rhythm, goal }: { rhythm: Rhythm | null; goal: number }) {
  const data = rhythm?.week ?? Array.from({ length: 7 }, (_, i) => ({ day: 'MTWTFSS'[i], min: 0 }));
  const max = Math.max(...data.map((d) => d.min), 1);
  const total = data.reduce((a, d) => a + d.min, 0);
  const todayMin = rhythm?.todayMinutes ?? 0;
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
    <div style={card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 22 }}>
        <div>
          <div className="eyebrow" style={{ marginBottom: 8 }}>This week</div>
          <div style={{ fontFamily: 'var(--read)', fontSize: 28 }}>{Math.floor(total / 60)} h {total % 60} min</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 5, color: 'var(--accent)', fontSize: 12.5, fontWeight: 600, marginTop: 6 }}>
            <I.flame size={14} /> {streak}-day streak
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ textAlign: 'right' }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: pct >= 1 ? 'var(--tag-idea)' : 'var(--ink-2)' }}>
              {pct >= 1 ? 'Goal met' : "Today's goal"}
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--ink-3)', marginTop: 2 }}>{todayMin} of {goal} min</div>
          </div>
          <div style={{ position: 'relative', width: 54, height: 54 }}>
            <svg width="54" height="54" viewBox="0 0 54 54" role="img" aria-label={`${todayMin} of ${goal} minutes today`}>
              <circle cx="27" cy="27" r={R} fill="none" stroke="var(--surface-2)" strokeWidth="5" />
              <circle
                cx="27" cy="27" r={R} fill="none"
                stroke={pct >= 1 ? 'var(--tag-idea)' : 'var(--accent)'} strokeWidth="5" strokeLinecap="round"
                strokeDasharray={C} strokeDashoffset={C * (1 - pct)} transform="rotate(-90 27 27)"
              />
            </svg>
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent)' }}>
              {pct >= 1 ? <Glyph name="check" size={20} style={{ color: 'var(--tag-idea)' }} /> : <I.flame size={18} />}
            </div>
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, height: 80 }}>
        {data.map((d, i) => (
          <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <div
              style={{
                width: '100%', maxWidth: 30, height: `${Math.max(4, (d.min / max) * 64)}px`, borderRadius: 5,
                background: d.min === 0 ? 'var(--surface-2)' : i === data.length - 1 ? 'var(--accent)' : 'color-mix(in srgb, var(--accent) 42%, var(--surface-2))',
              }}
            />
            <span style={{ fontSize: 11, color: 'var(--ink-3)', fontFamily: 'var(--mono)' }}>{d.day}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function ResurfacedCard({ note, onGoto }: { note: Highlight | null; onGoto: () => void }) {
  return (
    <div style={{ ...card, display: 'flex', flexDirection: 'column' }}>
      <div className="eyebrow" style={{ marginBottom: 16 }}>From your highlights</div>
      <I.quote size={26} style={{ color: 'var(--accent)', opacity: 0.5, marginBottom: 8 }} />
      <div style={{ fontFamily: 'var(--read)', fontSize: note ? 19 : 16.5, lineHeight: 1.42, flex: 1, color: note ? 'var(--ink)' : 'var(--ink-2)', display: '-webkit-box', WebkitLineClamp: 6, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
        {note ? `“${note.text}”` : 'Tap a sentence while reading to highlight it. Your highlights come back here.'}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 18, paddingTop: 16, borderTop: '1px solid var(--line)' }}>
        <span style={{ fontSize: 12.5, color: 'var(--ink-3)', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{note ? `${note.bookTitle} · ${note.bookAuthor}` : 'Nothing marked yet'}</span>
        <button onClick={onGoto} style={linkBtn}>All highlights <I.arrowRight size={14} /></button>
      </div>
    </div>
  );
}

/** What a shelf cover needs: a library book, or an interview library book the reader has started. */
type ShelfItem = Pick<LibraryBook, 'id' | 'title' | 'author' | 'coverBg' | 'coverFg' | 'coverAccent' | 'coverUrl' | 'status' | 'progress'>;

function ShelfBook({ book, onOpen }: { book: ShelfItem; onOpen: () => void }) {
  const done = book.status === 'finished' || book.progress >= 1;
  return (
    <button onClick={onOpen} className="hover-lift" aria-label={`${book.title}, ${book.author}`} style={{ background: 'none', border: 'none', padding: 0, textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 10, color: 'inherit', minWidth: 0 }}>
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
          <span style={{ position: 'absolute', top: 8, right: 8, background: 'var(--accent)', color: 'var(--accent-ink)', borderRadius: 20, padding: '3px 9px', fontSize: 10.5, fontWeight: 600 }}>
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
function CoverFluid({ book }: { book: Omit<ShelfItem, 'status' | 'progress'> }) {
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
