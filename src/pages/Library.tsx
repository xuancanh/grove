/**
 * "Your reading", the home page: what to pick up next, the week, collections, and everything on the shelves (books and
 * papers together). A second tab holds the free libraries. `?c=` opens one collection.
 */
import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useStore } from '../lib/store';
import { api } from '../lib/data';
import type { Highlight, LibraryBook, Rhythm } from '../lib/types';
import { CoverImage, Glyph, I } from '../components/icons';
import { bookCoverUrl } from '../lib/books/covers';
import { UploadModal } from '../components/UploadModal';
import { MyPapers } from '../components/papers/MyPapers';
import { Libraries } from '../components/Libraries';
import { CollectionTiles, Shelf, isShelf } from '../components/reading/Collections';
import { EditionCover } from '../components/curated/CollectionArt';
import { useLists } from '../components/AddToList';
import { Empty, ScreenHead, SearchField, wrap, card, primaryBtn, secondaryBtn, linkBtn, chip, useIsPhone } from '../components/ui';
import { useStartedBooks } from '../lib/library/useBooks';
import { bookCover, bookRoute } from '../lib/library/books';
import { libRoute } from '../lib/library/routes';
import { useReadingPapers } from '../lib/papers/reading';
import '../styles/curated.css';

type Status = LibraryBook['status'];
/** Anything the reader can pick up: a book, an interview library book or a paper. */
interface Item {
  key: string; title: string; by: string; status: Status; pct: number; at: string;
  cover: ReactNode; line: string; left?: string; open: string; resume?: string;
}
const STATUSES: ['' | Status, string][] = [['', 'All'], ['reading', 'Reading'], ['unread', 'To read'], ['finished', 'Finished'], ['reference', 'Reference']];

export default function Library() {
  const { library } = useStore();
  const [params] = useSearchParams();
  const open = params.get('c') ?? '';
  // Keyed, so filters never carry over from one collection to the next. An unknown id shows the whole page.
  return isShelf(open, library.collections) ? <Shelf key={open} id={open} /> : <YourReading />;
}

function useItems(): Item[] | null {
  const { library } = useStore();
  // Interview library books the reader has started (on this device).
  const started = useStartedBooks();
  const papers = useReadingPapers();
  return useMemo(() => {
    if (!papers) return null;
    const items: Item[] = [
      ...library.books.map((b): Item => ({
        key: b.id, title: b.title, by: b.author, status: b.progress >= 1 ? 'finished' : b.status, pct: b.progress, at: b.lastReadAt ?? '', cover: <CoverFluid book={b} />,
        line: `${b.author} · Chapter ${b.currentChapter} of ${b.chapterCount}`, left: b.minutesLeft ? ` · ${formatLeft(b.minutesLeft)} left` : '',
        open: `/book/${b.id}`, resume: b.status === 'reading' ? `/read/${b.id}/${b.currentChapter}` : undefined,
      })),
      ...started.map(({ book, progress }): Item => ({
        key: book.group.id, title: book.group.title, by: 'Interview library', status: progress.read >= progress.total ? 'finished' : 'reading',
        pct: progress.read / progress.total, at: progress.updatedAt ?? '', cover: <CoverFluid book={bookCover(book)} />,
        line: `Interview library${progress.resume ? ` · Chapter ${progress.resume.label} of ${book.parts.length}` : ''}`,
        open: bookRoute(book.group.id), resume: progress.resume ? libRoute(progress.resume.article.path) : undefined,
      })),
      ...papers.map((p): Item => ({
        key: `paper:${p.id}`, title: p.short, by: p.by, status: p.status === 'want' ? 'unread' : p.status === 'read' ? 'finished' : 'reading',
        pct: p.status === 'read' ? 1 : p.pages > 1 ? (p.page - 1) / (p.pages - 1) : 0, at: p.lastReadAt ?? '',
        cover: <EditionCover item={{ ref: `paper:${p.id}`, title: p.title, by: p.by }} />,
        line: [p.by, p.pages ? `Page ${p.page} of ${p.pages}` : ''].filter(Boolean).join(' · '),
        open: `/paper/${p.id}`, resume: p.status === 'reading' ? `/paper/${p.id}` : undefined,
      })),
    ];
    // Last read first; what has never been opened keeps its order after that.
    return items.sort((a, b) => b.at.localeCompare(a.at));
  }, [library.books, started, papers]);
}

function YourReading() {
  const { library, settings, refreshLibrary } = useStore();
  const navigate = useNavigate();
  const phone = useIsPhone();
  const [params] = useSearchParams();
  const libraries = params.get('tab') === 'libraries';
  const lists = useLists();
  const items = useItems();
  const [rhythm, setRhythm] = useState<Rhythm | null>(null);
  const [note, setNote] = useState<Highlight | null>(null);
  const [query, setQuery] = useState('');
  const q = useDeferredValue(query.trim().toLowerCase());
  const [uploadOpen, setUploadOpen] = useState<false | 'any' | 'paper'>(false);

  useEffect(() => {
    api.fetchRhythm().then(setRhythm).catch(() => {});
    api.fetchHighlights().then((n) => setNote(n[Math.floor(Math.random() * n.length)] ?? null)).catch(() => {});
  }, []);

  const loading = !items || !lists;
  const empty = !loading && !items.length && !lists.length && !library.collections.length;
  const [hero, ...next] = (items ?? []).filter((i) => i.status === 'reading' && i.resume && i.at);
  // An empty chart says nothing: show the week once there is a minute in it.
  const active = !!rhythm?.week.some((d) => d.min > 0);
  const found = q ? (items ?? []).filter((i) => `${i.title} ${i.by}`.toLowerCase().includes(q)) : items ?? [];
  const listed = !!q && ((lists ?? []).some((l) => l.name.toLowerCase().includes(q)) || library.collections.some((c) => c.label.toLowerCase().includes(q)));

  return (
    <div className="grove-enter grove-page" style={wrap}>
      <ScreenHead bar title="Your reading"
        right={!libraries && !loading && !empty && (
          <div className="br-actions">
            <SearchField value={query} onChange={setQuery} placeholder="Search your reading" style={{ flex: phone ? 1 : undefined, width: phone ? undefined : 270, minWidth: 0 }} />
            <button type="button" className="press" style={{ ...primaryBtn, flex: 'none' }} onClick={() => setUploadOpen('any')}><I.plus size={16} /> Add</button>
          </div>
        )}
      />
      <nav className="cr-nav" aria-label="Your reading" style={{ marginTop: phone ? 0 : -14, justifyContent: 'flex-start', gap: phone ? 24 : undefined }}>
        <Link to={{ search: '' }} aria-current={libraries ? undefined : 'page'}>Your shelves</Link>
        <Link to={{ search: 'tab=libraries' }} aria-current={libraries ? 'page' : undefined}>Free libraries</Link>
      </nav>

      {libraries ? <Libraries /> : loading ? null : empty ? (
        <>
          <div style={{ ...card, display: 'flex', alignItems: 'center', gap: 20, padding: phone ? 18 : 24, marginBottom: 30, flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 240px', minWidth: 0 }}>
              <div style={{ fontFamily: 'var(--read)', fontSize: 21, lineHeight: 1.2 }}>Nothing on your shelves yet</div>
              <div style={{ fontSize: 13.5, color: 'var(--ink-2)', marginTop: 5, lineHeight: 1.5 }}>
                Pick a reading list in Discover, open a free library below, or add a PDF, EPUB or MOBI from a file or a link.
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10, ...(phone ? { flexBasis: '100%' } : {}) }}>
              <button style={{ ...secondaryBtn, ...(phone ? { flex: 1, justifyContent: 'center' } : {}) }} onClick={() => setUploadOpen('any')}>
                <I.upload size={16} /> File or link
              </button>
              <button style={{ ...primaryBtn, ...(phone ? { flex: 1, justifyContent: 'center' } : {}) }} onClick={() => navigate('/discover')}>
                Discover <I.arrowRight size={16} />
              </button>
            </div>
          </div>
          <Libraries />
        </>
      ) : (
        <>
          {!q && (hero || active) && (
            <div className="yr-top">
              {hero && <Hero item={hero} />}
              {/* The week takes the side once there is one; until then, what else is open does. */}
              {active ? <RhythmCard rhythm={rhythm} goal={settings.dailyGoalMinutes} /> : next.length > 0 && <AlsoReading items={next} />}
            </div>
          )}
          {!q && active && next.length > 0 && <AlsoReading items={next} />}
          {!q && note && (
            <div className="yr-quote">
              <I.quote size={18} style={{ color: 'var(--accent)', flex: 'none' }} />
              <p>{note.text} <span>{note.bookTitle}</span></p>
              <button onClick={() => navigate('/study')} style={{ ...linkBtn, flex: 'none', minHeight: 40 }}>All highlights</button>
            </div>
          )}
          <CollectionTiles query={q} lists={lists} />
          {found.length > 0 && <Shelves key={q ? 'found' : 'all'} items={found} organise={!q && library.books.length > 0} />}
          {!q && <div style={{ marginTop: 40 }}><MyPapers title="Papers you added" onUpload={() => setUploadOpen('paper')} /></div>}
          {q && !found.length && !listed && (
            <Empty icon={<I.search size={30} />} title="Nothing found" sub="Nothing on your shelves has that name. Discover searches every reading list."
              action={<button style={{ ...linkBtn, minHeight: 40 }} onClick={() => navigate(`/discover?q=${encodeURIComponent(query.trim())}`)}>Search in Discover <I.arrowRight size={15} /></button>} />
          )}
        </>
      )}
      {uploadOpen && <UploadModal start={uploadOpen} onClose={() => setUploadOpen(false)} onDone={(id) => { setUploadOpen(false); refreshLibrary(); navigate(`/book/${id}`); }}
        onPaper={(id) => { setUploadOpen(false); navigate(`/paper/${id}`); }} />}
    </div>
  );
}

function AlsoReading({ items }: { items: Item[] }) {
  return (
    <nav className="yr-next" aria-label="Also reading">
      {items.slice(0, 3).map((i) => (
        <Link key={i.key} to={i.resume!}>
          <span className="yr-cover" aria-hidden>{i.cover}</span>
          <span className="yr-text"><b>{i.title}</b><small>{i.pct > 0 ? `${Math.max(1, Math.round(i.pct * 100))}% read` : 'Just started'}</small></span>
        </Link>
      ))}
    </nav>
  );
}

function Hero({ item }: { item: Item }) {
  const paper = item.key.startsWith('paper:');
  return (
    <section className="yr-hero" aria-label="Continue reading">
      <span className="yr-cover" aria-hidden>{item.cover}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div className="eyebrow" style={{ color: 'var(--accent)', marginBottom: 8 }}>Continue reading</div>
        <h2>{item.title}</h2>
        <div className="yr-line">{item.line}{item.left}</div>
        <div className="yr-bar">
          <span aria-hidden><span style={{ width: `${item.pct * 100}%` }} /></span>
          <span>{Math.round(item.pct * 100)}%</span>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Link to={item.resume!} className="press" style={{ ...primaryBtn, textDecoration: 'none' }}><I.book size={16} /> Resume</Link>
          {!paper && <Link to={item.open} style={{ ...secondaryBtn, textDecoration: 'none' }}>Details</Link>}
        </div>
      </div>
    </section>
  );
}

/** Books and papers as one wall of covers, narrowed by how far the reader is with them. */
function Shelves({ items, organise }: { items: Item[]; organise: boolean }) {
  const phone = useIsPhone();
  const [status, setStatus] = useState<'' | Status>('');
  const [all, setAll] = useState(false);
  const counts = STATUSES.map(([value, label]) => ({ value, label, n: value ? items.filter((i) => i.status === value).length : items.length }));
  const shown = status ? items.filter((i) => i.status === status) : items;
  const limit = all ? shown.length : phone ? 12 : 18;
  return (
    <section aria-labelledby="yr-shelves">
      <div className="br-section">
        <h2 id="yr-shelves">On your shelves</h2>
        <span>{items.length}</span>
        {organise && <Link to="/library?c=all">Organise books <I.arrowRight size={15} /></Link>}
      </div>
      {counts.filter((c) => c.value && c.n).length > 1 && (
        <div className="grove-chiprow" role="group" aria-label="Filter by status" style={{ display: 'flex', gap: 8, marginBottom: 20, flexWrap: 'wrap' }}>
          {counts.map(({ value, label, n }) => (n > 0 || status === value) && (
            <button key={value} type="button" style={chip(status === value)} aria-pressed={status === value} onClick={() => { setStatus(value); setAll(false); }}>{label} · {n}</button>
          ))}
        </div>
      )}
      <ul className="yr-shelf">
        {shown.slice(0, limit).map((i) => (
          <li key={i.key} style={{ minWidth: 0 }}>
            <Link to={i.open} className="yr-item hover-lift" style={{ textDecoration: 'none' }} aria-label={`${i.title}, ${i.by}${i.status === 'finished' ? ', finished' : i.pct > 0 ? `, ${Math.round(i.pct * 100)}% read` : ''}`}>
              <span style={{ display: 'block', position: 'relative' }}>
                {i.cover}
                {i.pct > 0 && i.pct < 1 && i.status !== 'finished' && (
                  <span aria-hidden style={{ position: 'absolute', zIndex: 1, left: 8, right: 8, bottom: 8, height: 4, borderRadius: 3, background: 'rgba(0,0,0,0.3)', overflow: 'hidden' }}>
                    <span style={{ display: 'block', height: '100%', width: `${i.pct * 100}%`, background: 'var(--accent)' }} />
                  </span>
                )}
                {i.status === 'finished' && (
                  <span aria-hidden style={{ position: 'absolute', zIndex: 1, top: 8, right: 8, width: 24, height: 24, borderRadius: 12, display: 'grid', placeItems: 'center', background: 'var(--accent)', color: 'var(--accent-ink)' }}><I.check size={14} /></span>
                )}
              </span>
              <b>{i.title}</b>
              <small>{i.by}</small>
            </Link>
          </li>
        ))}
      </ul>
      {shown.length > limit && <div className="yr-more"><button type="button" className="press" style={secondaryBtn} onClick={() => setAll(true)}>Show all {shown.length}</button></div>}
    </section>
  );
}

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

/** Full-width cover for the shelf grid. */
function CoverFluid({ book }: { book: Pick<LibraryBook, 'id' | 'title' | 'author' | 'coverBg' | 'coverFg' | 'coverAccent' | 'coverUrl'> }) {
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
