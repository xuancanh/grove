/**
 * Discover: every collection in one place. The curated ones (systems papers, papers every developer should read,
 * free and open books, Project Gutenberg's classics), the collections you make, and Grove's starter shelf.
 */
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/data';
import { useStore } from '../lib/store';
import type { Book } from '../lib/types';
import { Cover, I } from '../components/icons';
import { Overlay, ScreenHead, Toast, card, fieldStyle, primaryBtn, secondaryBtn, wrap } from '../components/ui';
import { BUILT_IN, type BuiltIn } from '../lib/collections';
import { papers } from '../lib/papers/catalog';
import { createList } from '../lib/papers/store';
import { useLists } from '../components/AddToList';
import type { EpubBook } from '../lib/books/epub';

/** A few well-known titles per collection, as a taste of what is inside. */
const SAMPLES: Record<string, string[]> = {
  'systems-papers': ['gfs-2003', 'dynamo-2007', 'spanner-2012', 'raft-2014', 'vllm-pagedattention-2023'],
  'software-papers': [],
  'open-books': [],
  classics: [],
};
const CLASSIC_SAMPLES = ['Pride and Prejudice', 'Moby Dick', 'Frankenstein', 'The Odyssey', 'Meditations'];
const OTHER_SAMPLES: Record<string, string[]> = {
  standard: ['Middlemarch', 'The Brothers Karamazov', 'Meditations', 'Dracula', 'The Art of War'],
  open: ['Introduction to Statistics', 'OpenStax Calculus', 'Linear Algebra', 'Open-access monographs'],
};

export default function Discover() {
  const { library, refreshLibrary } = useStore();
  const navigate = useNavigate();
  const lists = useLists();
  const [catalog, setCatalog] = useState<Book[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [newName, setNewName] = useState('');

  useEffect(() => {
    api.fetchCatalog().then(setCatalog).catch(() => {});
  }, []);
  const inLibrary = useMemo(() => new Set(library.books.map((b) => b.id)), [library.books]);
  const starter = catalog.filter((b) => !b.id.startsWith('pg-') && !b.id.startsWith('upload-'));

  const add = async (id: string) => {
    await api.addToLibrary(id);
    await refreshLibrary();
    setToast('Added to your library');
    setTimeout(() => setToast(''), 2000);
  };
  const sample = (c: BuiltIn) => {
    if (c.kind === 'gutenberg') return CLASSIC_SAMPLES;
    if (c.kind !== 'catalog') return OTHER_SAMPLES[c.kind] ?? [];
    const picked = SAMPLES[c.id]?.length ? SAMPLES[c.id].map((id) => papers.find((p) => p.id === id)).filter(Boolean) : [];
    const pool = picked.length ? picked : papers.filter((p) => c.collection && p.collections.includes(c.collection)).slice(0, 5);
    return pool.map((p) => p!.short);
  };

  return (
    <div className="grove-enter" style={{ ...wrap, maxWidth: 1240, paddingTop: 'clamp(22px, 4vw, 40px)' }}>
      <ScreenHead
        eyebrow="Discover"
        title="Find something worth reading"
        sub="Papers with reading guides, free books from their authors, and every public-domain classic. Read here with highlights and notes, ask Claude about what you read, or download a copy."
        right={<button style={secondaryBtn} onClick={() => setUploadOpen(true)}><I.upload size={16} /> Upload a book</button>}
      />

      <div className="discover-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: 14, marginBottom: 34 }}>
        {BUILT_IN.map((c) => (
          <button key={c.id} className="row-hover" onClick={() => navigate(`/c/${c.id}`)}
            style={{ ...card, padding: 18, textAlign: 'left', color: 'var(--ink)', display: 'flex', flexDirection: 'column', gap: 8, minHeight: 210, position: 'relative', overflow: 'hidden' }}>
            <span aria-hidden style={{ position: 'absolute', right: -24, top: -24, width: 96, height: 96, borderRadius: 48, background: c.accent, opacity: 0.14 }} />
            <span className="eyebrow" style={{ fontSize: 10, color: c.accent }}>{c.count}</span>
            <span style={{ fontFamily: 'var(--read)', fontSize: 21, lineHeight: 1.2 }}>{c.title}</span>
            <span style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.5 }}>{c.blurb}</span>
            <span style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 'auto', lineHeight: 1.5 }}>{sample(c).join(' · ')}</span>
          </button>
        ))}
      </div>

      <section style={{ marginBottom: 34 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 12 }}>
          <h2 style={sectionTitle}>Your collections</h2>
          <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>Group papers and books your way. They stay on this device.</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
          {lists.map((l) => (
            <button key={l.id} className="row-hover" onClick={() => navigate(`/c/${l.id}`)}
              style={{ ...card, padding: 16, textAlign: 'left', color: 'var(--ink)', display: 'flex', flexDirection: 'column', gap: 6, minHeight: 110 }}>
              <span style={{ fontFamily: 'var(--read)', fontSize: 17 }}>{l.name}</span>
              <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{l.items.length} {l.items.length === 1 ? 'item' : 'items'}</span>
              <span style={{ fontSize: 12, color: 'var(--ink-2)', lineHeight: 1.45, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' }}>
                {l.items.slice(0, 4).map((i) => i.title).join(' · ') || l.note || 'Empty for now: use “Collect” on any paper or book.'}
              </span>
            </button>
          ))}
          <form onSubmit={async (e) => { e.preventDefault(); if (!newName.trim()) return; const l = await createList(newName); setNewName(''); navigate(`/c/${l.id}`); }}
            style={{ ...card, padding: 16, display: 'flex', flexDirection: 'column', gap: 8, minHeight: 110, borderStyle: 'dashed' }}>
            <span style={{ fontSize: 13.5, fontWeight: 600 }}>New collection</span>
            <input aria-label="New collection name" value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="e.g. Consensus, from Paxos to Raft"
              style={{ ...fieldStyle, padding: '7px 10px', fontSize: 13 }} />
            <button type="submit" disabled={!newName.trim()} style={{ ...primaryBtn, padding: '7px 12px', fontSize: 13, alignSelf: 'flex-start', opacity: newName.trim() ? 1 : 0.5 }}>
              <I.plus size={14} /> Create
            </button>
          </form>
        </div>
      </section>

      {starter.length > 0 && (
        <section>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 12 }}>
            <h2 style={sectionTitle}>Ready in Grove</h2>
            <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>Classics prepared for the reader, with chapter summaries.</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
            {starter.map((b) => (
              <div key={b.id} style={{ ...card, display: 'flex', gap: 14, padding: 14 }}>
                <button onClick={() => navigate(`/book/${b.id}`)} style={{ border: 'none', background: 'none', padding: 0, cursor: 'pointer' }}>
                  <Cover book={b} w={60} h={90} radius={4} />
                </button>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                  <button onClick={() => navigate(`/book/${b.id}`)} style={{ border: 'none', background: 'none', padding: 0, textAlign: 'left', color: 'inherit', cursor: 'pointer' }}>
                    <div style={{ fontFamily: 'var(--read)', fontSize: 16, lineHeight: 1.2 }}>{b.title}</div>
                  </button>
                  <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 3 }}>{b.author}{b.year ? ` · ${b.year < 0 ? `${-b.year} BC` : b.year}` : ''}</div>
                  <div style={{ marginTop: 'auto', paddingTop: 8 }}>
                    {inLibrary.has(b.id) ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, color: 'var(--tag-idea)' }}><I.check size={14} /> In your library</span>
                    ) : (
                      <button onClick={() => add(b.id)} style={{ ...secondaryBtn, padding: '6px 12px', fontSize: 12.5 }}><I.plus size={13} /> Add to library</button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {uploadOpen && <UploadModal onClose={() => setUploadOpen(false)} onDone={(id) => { setUploadOpen(false); refreshLibrary(); navigate(`/book/${id}`); }} />}
      {toast && <Toast message={toast} />}
    </div>
  );
}

const sectionTitle: CSSProperties = { fontFamily: 'var(--read)', fontWeight: 400, fontSize: 21, margin: 0 };

/** Upload a book: an EPUB (title, author and chapters come from the file) or plain text / markdown. */
function UploadModal({ onClose, onDone }: { onClose: () => void; onDone: (bookId: string) => void }) {
  const [title, setTitle] = useState('');
  const [author, setAuthor] = useState('');
  const [genre, setGenre] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A parsed EPUB waiting for "Import": shown as a summary instead of a wall of text.
  const [epub, setEpub] = useState<(EpubBook & { file: string }) | null>(null);
  const [reading, setReading] = useState(false);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    if (/\.epub$/i.test(file.name) || file.type === 'application/epub+zip') {
      setReading(true);
      try {
        // Loaded on demand: the parser is only needed when someone actually uploads an EPUB.
        const { epubToBook } = await import('../lib/books/epub');
        const book = await epubToBook(await file.arrayBuffer());
        setEpub({ ...book, file: file.name });
        setTitle(book.title);
        setAuthor(book.author);
        setText(book.text);
      } catch (err) {
        setEpub(null);
        setError((err as Error).message || 'This EPUB could not be read.');
      } finally {
        setReading(false);
      }
      return;
    }
    setEpub(null);
    setText(await file.text());
    if (!title) setTitle(file.name.replace(/\.(txt|md)$/i, ''));
  };

  const clearEpub = () => { setEpub(null); setText(''); setTitle(''); setAuthor(''); };

  const submit = async () => {
    if (!title.trim() || !text.trim()) {
      setError('A title and some text are required.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const book = await api.importBook({
        title: title.trim(), author: author.trim(), genre: genre.trim() || 'Uploaded', text,
        ...(epub ? { year: epub.year ?? null, summary: epub.summary ?? `Imported from ${epub.file}.` } : {}),
      });
      onDone(book.id);
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  };

  const totalWords = epub ? epub.chapters.reduce((n, c) => n + c.words, 0) : 0;
  const hours = totalWords / 230 / 60;

  return (
    <Overlay onClose={onClose} width={620}>
      <div style={{ padding: 24 }}>
        <div style={{ display: 'flex', alignItems: 'center', marginBottom: 18 }}>
          <div>
            <div className="eyebrow" style={{ marginBottom: 6 }}>Upload</div>
            <div style={{ fontFamily: 'var(--read)', fontSize: 24 }}>Bring your own book</div>
          </div>
          <button onClick={onClose} aria-label="Close" style={{ marginLeft: 'auto', width: 34, height: 34, borderRadius: 9, border: 'none', background: 'var(--surface-2)', color: 'var(--ink-2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <I.close size={19} />
          </button>
        </div>
        <div style={{ display: 'grid', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }} className="grove-cols">
            <input style={fieldStyle} aria-label="Title" placeholder="Title *" value={title} onChange={(e) => setTitle(e.target.value)} />
            <input style={fieldStyle} aria-label="Author" placeholder="Author" value={author} onChange={(e) => setAuthor(e.target.value)} />
            <input style={fieldStyle} aria-label="Genre" placeholder="Genre" value={genre} onChange={(e) => setGenre(e.target.value)} />
          </div>
          <label
            style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 14, borderRadius: 12, border: '1px dashed var(--line-2)', color: 'var(--ink-2)', fontSize: 13.5, cursor: 'pointer' }}
          >
            <I.upload size={16} /> {reading ? 'Reading the EPUB…' : epub ? 'Choose a different file' : 'Choose an EPUB, .txt or .md file, or paste below'}
            <input type="file" accept=".epub,.txt,.md,application/epub+zip,text/plain,text/markdown" style={{ display: 'none' }}
              onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          {epub ? (
            <div data-testid="epub-summary" style={{ border: '1px solid var(--line)', borderRadius: 12, background: 'var(--surface-2)', padding: 14 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' }}>
                <span style={{ fontFamily: 'var(--read)', fontSize: 17 }}>{epub.title}</span>
                <span style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{[epub.author, epub.language, epub.year].filter(Boolean).join(' · ')}</span>
                <button onClick={clearEpub} style={{ marginLeft: 'auto', border: 'none', background: 'none', color: 'var(--accent)', fontSize: 12.5, fontWeight: 600, padding: 0 }}>Remove</button>
              </div>
              <div style={{ fontSize: 13, color: 'var(--ink-2)', margin: '6px 0 10px' }}>
                {epub.chapters.length} {epub.chapters.length === 1 ? 'chapter' : 'chapters'} found · {totalWords.toLocaleString('en-GB')} words · about {hours >= 1 ? `${Math.round(hours)}\u00a0h` : `${Math.max(1, Math.round(hours * 60))}\u00a0min`} of reading
              </div>
              <ol className="grove-scroll" style={{ margin: 0, padding: '0 0 0 2px', listStyle: 'none', maxHeight: 168, overflowY: 'auto', display: 'grid', gap: 2 }}>
                {epub.chapters.map((c, i) => (
                  <li key={i} style={{ display: 'flex', gap: 10, fontSize: 12.5, lineHeight: 1.5 }}>
                    <span style={{ fontFamily: 'var(--mono)', fontSize: 11, color: 'var(--ink-3)', width: 24, flex: 'none' }}>{String(i + 1).padStart(2, '0')}</span>
                    <span style={{ flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.title}</span>
                    <span style={{ color: 'var(--ink-3)', flex: 'none' }}>{c.words.toLocaleString('en-GB')} w</span>
                  </li>
                ))}
              </ol>
            </div>
          ) : (
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={'Paste the full text. Chapters are detected from lines like "Chapter 1" or markdown headings; paragraphs from blank lines.'}
              style={{ ...fieldStyle, minHeight: 180, resize: 'vertical', fontFamily: 'var(--read)', lineHeight: 1.5 }}
            />
          )}
          {error && <div role="alert" style={{ fontSize: 13, color: '#B5552F' }}>{error}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
            <button onClick={onClose} style={secondaryBtn}>Cancel</button>
            <button onClick={submit} disabled={busy || reading} style={{ ...primaryBtn, opacity: busy || reading ? 0.6 : 1 }}>
              {busy ? 'Importing…' : epub ? `Import ${epub.chapters.length} chapters` : 'Import book'}
            </button>
          </div>
        </div>
      </div>
    </Overlay>
  );
}
