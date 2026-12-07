/**
 * /c/interview/<group id>: one group of the interview library as a book, in the book page's look
 * (src/pages/BookPage.tsx): a made-up cover, title and blurb, chapters and reading time, how far the reader is, and
 * the contents. Its articles are the chapters (src/lib/library/books.ts); each opens in the article reader at /lib/….
 * Free chapters open for everyone; the rest need a connected interview account, which the card here connects.
 */
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { Cover, I } from '../components/icons';
import { AppBar, BackLink, Empty, Skeleton, Stat, Toast, card, primaryBtn, secondaryBtn, useIsPhone, wrap } from '../components/ui';
import { BookContents } from '../components/BookContents';
import { goBack } from '../lib/nav';
import { LibraryError, loadCatalog } from '../lib/library/client';
import type { LibraryCatalog } from '../lib/library/contract';
import { libRoute } from '../lib/library/routes';
import { bookCover, bookProgress, findBook, firstReadable, formatMinutes, type BookChapter } from '../lib/library/books';
import { isConnected, useLibraryStatus } from '../lib/library/status';
import { useProgress } from '../lib/library/useBooks';
import { ConnectCard } from './LibraryCollection';

const HOME = '/c/interview';

export default function LibraryBook() {
  const { groupId = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const phone = useIsPhone();
  const [catalog, setCatalog] = useState<LibraryCatalog | null>(null);
  const [error, setError] = useState<LibraryError | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [status, recheck] = useLibraryStatus();
  const [toast, setToast] = useState('');

  useEffect(() => {
    let live = true;
    loadCatalog(attempt > 0).then((c) => { if (live) setCatalog(c); }).catch((e: LibraryError) => { if (live) setError(e); });
    return () => { live = false; };
  }, [attempt]);

  // Back from connecting: say so once, and take the flag out of the address.
  const justConnected = new URLSearchParams(location.search).has('connected');
  useEffect(() => {
    if (!justConnected || typeof status !== 'object') return;
    if (status.connected) window.setTimeout(() => setToast(`Connected as ${status.name ?? 'your account'}`), 0);
    window.setTimeout(() => setToast(''), 2600);
    navigate({ pathname: location.pathname }, { replace: true });
  }, [justConnected, status, navigate, location.pathname]);

  const book = useMemo(() => (catalog ? findBook(catalog, groupId) : null), [catalog, groupId]);
  const paths = useMemo(() => book?.order.map((c) => c.article.path) ?? null, [book]);
  const progress = useProgress(paths);
  const back = () => goBack(navigate, HOME);

  if (error || (catalog && !book)) {
    return (
      <div className="grove-page" style={wrap}>
        <AppBar title="Interview library" back={{ label: 'Back', onClick: back }} />
        <BackLink label="Interview library" onClick={() => navigate(HOME)} style={{ marginBottom: 22 }} />
        <Empty
          icon={<I.book size={30} />}
          title={error ? 'Couldn\'t open this book' : 'This book is not in the library'}
          sub={error ? (error.status === 503 ? 'Grove could not reach the interview library. Try again in a moment.' : error.status === 0 ? 'Check your connection and try again.' : error.message) : 'The link may be out of date. Find it again in the interview library.'}
          action={<span style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            {error && <button style={primaryBtn} onClick={() => { setError(null); setAttempt((n) => n + 1); }}><I.refresh size={15} /> Try again</button>}
            <button style={error ? secondaryBtn : primaryBtn} onClick={() => navigate(HOME)}>Interview library</button>
          </span>}
        />
      </div>
    );
  }
  if (!book) {
    return (
      <div className="grove-page" style={wrap} role="status" aria-label="Loading the book">
        <AppBar title="" back={{ label: 'Back', onClick: back }} />
        <BackLink label="Interview library" onClick={() => navigate(HOME)} style={{ marginBottom: 22 }} />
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

  const connected = isConnected(status);
  // Free or for subscribers matters only to a reader who is not connected; nothing is marked while that is unknown.
  const locked = status !== 'loading' && !connected;
  const p = progress ? bookProgress(book, progress) : null;
  const begun = !!p?.resume;
  const resume = p?.resume && p.read < p.total ? p.resume : undefined;
  const start = firstReadable(book, connected);
  const go = (c: BookChapter) => navigate(libRoute(c.article.path));
  const dives = book.order.length - book.parts.length;
  const paid = book.order.some((c) => c.article.access === 'paid');
  const stats: [string | number, string][] = [
    [book.parts.length, book.parts.length === 1 ? 'Chapter' : 'Chapters'],
    [book.minutes ? formatMinutes(book.minutes) : '–', 'Reading time'],
    [p ? `${p.read}/${p.total}` : '–', 'Read'],
  ];

  return (
    <div className="grove-enter grove-page" style={wrap}>
      <AppBar title={book.group.title} back={{ label: 'Back', onClick: back }} />
      <span className="grove-hide-phone"><BackLink label="Interview library" onClick={() => navigate(HOME)} style={{ marginBottom: 22 }} /></span>

      <div style={{ display: 'flex', gap: phone ? 16 : 26, alignItems: 'flex-end', marginBottom: phone ? 22 : 30 }}>
        <Cover book={bookCover(book)} w={phone ? 96 : 128} h={phone ? 144 : 192} radius={6} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div className="eyebrow" style={{ marginBottom: phone ? 6 : 10 }}>{book.shelf?.title ?? 'Interview library'}</div>
          <h1 style={{ fontFamily: 'var(--read)', fontWeight: 400, fontSize: phone ? 26 : 'clamp(28px, 7vw, 46px)', margin: 0, lineHeight: 1.08, overflowWrap: 'anywhere' }}>{book.group.title}</h1>
          <div style={{ fontSize: phone ? 14 : 15, color: 'var(--ink-2)', marginTop: phone ? 6 : 10 }}>Interview library</div>
          <div className="grove-mem-stats grove-hide-phone" style={{ display: 'flex', gap: 28, marginTop: 22, flexWrap: 'wrap' }}>
            {stats.map(([n, l]) => <Stat key={l} n={n} l={l} />)}
          </div>
        </div>
      </div>
      {phone && (
        <div className="grove-chrome" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: 20, padding: '12px 0', borderTop: '1px solid var(--line)', borderBottom: '1px solid var(--line)' }}>
          {stats.map(([n, l], i) => (
            <div key={l} style={{ textAlign: 'center', borderLeft: i ? '1px solid var(--line)' : 'none' }}>
              <div style={{ fontFamily: 'var(--read)', fontSize: 21, lineHeight: 1 }}>{n}</div>
              <div style={{ fontSize: 11, color: 'var(--ink-3)', marginTop: 5, textTransform: 'uppercase', letterSpacing: '0.06em', fontFamily: 'var(--mono)' }}>{l}</div>
            </div>
          ))}
        </div>
      )}

      {/* actions */}
      <div style={{ display: 'flex', gap: 10, marginBottom: phone ? 22 : 30, flexWrap: 'wrap', alignItems: 'center' }}>
        {resume ? (
          <button onClick={() => go(resume)} className="press" style={{ ...primaryBtn, ...(phone ? { flex: '1 1 100%', justifyContent: 'center' } : {}) }}>
            <I.book size={16} /> Resume at chapter {resume.label}
          </button>
        ) : start && (
          <button onClick={() => go(start)} className="press" style={{ ...primaryBtn, ...(phone ? { flex: '1 1 100%', justifyContent: 'center' } : {}) }}>
            <I.book size={16} /> {begun ? 'Read again' : 'Start reading'}
          </button>
        )}
        {p && begun && (
          <span style={{ fontSize: 13, color: 'var(--ink-3)', ...(phone ? { flex: '1 1 100%', textAlign: 'center' } : {}) }}>
            {p.read >= p.total ? 'Finished' : `${p.read} of ${p.total} read${p.started ? ` · ${p.started} started` : ''}`}
          </span>
        )}
      </div>

      {paid && locked && status !== 'unavailable' && (
        <ConnectCard status={status} onRetry={recheck} error="" onDismissError={() => {}} returnTo={location.pathname} />
      )}

      {book.group.blurb && (
        <div style={{ ...card, marginBottom: 26 }}>
          <div className="eyebrow" style={{ marginBottom: 12 }}>About</div>
          <p style={{ fontFamily: 'var(--read)', fontSize: 16.5, lineHeight: 1.6, margin: 0, color: 'var(--ink-2)' }}>{book.group.blurb}</p>
        </div>
      )}

      {/* chapter map */}
      <div style={{ ...card, marginBottom: 26, padding: 12 }}>
        <div className="eyebrow" style={{ margin: '10px 12px 12px' }}>
          Contents · {book.parts.length} {book.parts.length === 1 ? 'chapter' : 'chapters'}{dives ? `, ${dives} ${dives === 1 ? 'deep dive' : 'deep dives'}` : ''}
        </div>
        <BookContents key={`${book.group.id}:${resume?.article.path ?? ''}`} book={book} progress={progress} current={resume?.article.path} hereLabel="Reading"
          locked={locked} showFree onOpen={go} windowed />
      </div>

      {toast && <Toast message={toast} />}
    </div>
  );
}
