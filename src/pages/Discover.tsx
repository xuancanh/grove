/**
 * Discover: every collection in one place. The curated ones (systems papers, papers every developer should read,
 * free and open books, Project Gutenberg's classics), the collections you make, and Grove's starter shelf.
 */
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/data';
import { useStore } from '../lib/store';
import type { Book } from '../lib/types';
import { Cover, I } from '../components/icons';
import { Overlay, Toast, card, fieldStyle, primaryBtn, secondaryBtn } from '../components/ui';
import { IconButton, ListHeader, ListPage, Sheet, SkeletonRows } from '../components/CollectionKit';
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
  library: ['System design', 'Algorithms', 'ML systems', 'Coding rounds', 'CS fundamentals'],
};

export default function Discover() {
  const { library, refreshLibrary } = useStore();
  const navigate = useNavigate();
  const lists = useLists();
  const [catalog, setCatalog] = useState<Book[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [adding, setAdding] = useState<string | null>(null);

  useEffect(() => {
    api.fetchCatalog().then(setCatalog).catch(() => {});
  }, []);
  const inLibrary = useMemo(() => new Set(library.books.map((b) => b.id)), [library.books]);
  const starter = catalog.filter((b) => !b.id.startsWith('pg-') && !b.id.startsWith('upload-'));

  const add = async (id: string) => {
    setAdding(id);
    try {
      await api.addToLibrary(id);
      await refreshLibrary();
      setToast('Added to your library');
    } catch {
      setToast('Could not add it. Try again.');
    }
    setAdding(null);
    setTimeout(() => setToast(''), 2000);
  };
  const sample = (c: BuiltIn) => {
    if (c.kind === 'gutenberg') return CLASSIC_SAMPLES;
    if (c.kind !== 'catalog') return OTHER_SAMPLES[c.kind] ?? [];
    const picked = SAMPLES[c.id]?.length ? SAMPLES[c.id].map((id) => papers.find((p) => p.id === id)).filter(Boolean) : [];
    const pool = picked.length ? picked : papers.filter((p) => c.collection && p.collections.includes(c.collection)).slice(0, 5);
    return pool.map((p) => p!.short);
  };
  const create = async (name: string) => { const l = await createList(name); setNewOpen(false); navigate(`/c/${l.id}`); };
  const curated = (c: BuiltIn) => c.kind === 'catalog';
  const groups: [string, string, BuiltIn[], ReactNode?][] = [
    ['Curated reading', 'Papers and books chosen for engineers, most with a reading guide', BUILT_IN.filter(curated),
      <button key="g" type="button" className="press" onClick={() => navigate('/papers/graph')} style={sectionLink}><I.layers size={15} /> See how they connect</button>],
    ['Interview library', 'Free articles read here; connect your interview account for the rest', BUILT_IN.filter((c) => c.kind === 'library')],
    ['Free libraries', 'Search tens of thousands of free books', BUILT_IN.filter((c) => !curated(c) && c.kind !== 'library')],
  ];

  return (
    <ListPage>
      <ListHeader
        eyebrow="Discover"
        title="Find something worth reading"
        sub="Papers with reading guides, free books from their authors, and every public-domain classic. Read here with highlights and notes, ask Claude about what you read, or download a copy."
        right={<button type="button" className="press" style={secondaryBtn} onClick={() => setUploadOpen(true)}><I.upload size={16} /> Upload a book</button>}
        phoneAction={<IconButton label="Upload a book" onClick={() => setUploadOpen(true)} style={{ color: 'var(--accent)' }}><I.upload size={20} /></IconButton>}
      />

      {groups.map(([name, note, items, extra]) => (
        <section key={name} style={{ marginBottom: 28 }} aria-labelledby={`dg-${name.replace(/\s/g, '-')}`}>
          <SectionHead id={`dg-${name.replace(/\s/g, '-')}`} title={name} note={note} right={extra} />
          <div className="gk-desk" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: 12 }}>
            {items.map((c) => (
              <button key={c.id} type="button" className="press dc-card" onClick={() => navigate(`/c/${c.id}`)}
                style={{ ...card, padding: '16px 18px', textAlign: 'left', color: 'var(--ink)', display: 'flex', flexDirection: 'column', gap: 6, minHeight: 176, position: 'relative', overflow: 'hidden' }}>
                <span aria-hidden style={{ position: 'absolute', right: -24, top: -24, width: 88, height: 88, borderRadius: 44, background: c.accent, opacity: 0.13 }} />
                <span className="eyebrow" style={{ fontSize: 10, color: c.accent }}>{c.count}</span>
                <span style={{ fontFamily: 'var(--read)', fontSize: 20, lineHeight: 1.2 }}>{c.title}</span>
                <span style={{ fontSize: 13, color: 'var(--ink-2)', lineHeight: 1.5 }}>{c.blurb}</span>
                <span style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 'auto', lineHeight: 1.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{sample(c).join(' · ')}</span>
              </button>
            ))}
          </div>
          <div className="gk-phone gk-list" style={{ ...card, padding: 0, overflow: 'hidden' }}>
            {items.map((c, i) => (
              <button key={c.id} type="button" className="gk-row-main" onClick={() => navigate(`/c/${c.id}`)}
                style={{ width: '100%', minHeight: 72, padding: '12px 14px 12px 16px', borderTop: i ? '1px solid var(--line)' : 'none' }}>
                <span aria-hidden style={{ width: 40, height: 40, borderRadius: 11, flex: 'none', display: 'grid', placeItems: 'center', background: `color-mix(in srgb, ${c.accent} 16%, transparent)`, color: c.accent }}>
                  {c.kind === 'library' ? <I.notes size={20} /> : c.kind === 'catalog' && c.collection !== 'open' ? <I.doc size={20} /> : <I.book size={20} />}
                </span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: 'block', fontFamily: 'var(--read)', fontSize: 16.5, lineHeight: 1.25 }}>{c.title}</span>
                  <span style={{ display: 'block', fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{c.count} · {sample(c).slice(0, 3).join(', ')}</span>
                </span>
                <I.chevron size={16} style={{ color: 'var(--ink-3)', flex: 'none' }} />
              </button>
            ))}
          </div>
        </section>
      ))}

      <section style={{ marginBottom: 28 }} aria-labelledby="dg-yours">
        <SectionHead id="dg-yours" title="Your collections" note="Group papers and books your way. They stay on this device."
          right={<button type="button" className="press gk-phone" onClick={() => setNewOpen(true)} style={sectionLink}><I.plus size={15} /> New</button>} />
        {lists === null ? (
          <div style={{ ...card, padding: 0, overflow: 'hidden' }}><SkeletonRows count={2} thumb={false} /></div>
        ) : (
          <>
            <div className="gk-desk" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))', gap: 12 }}>
              {lists.map((l) => (
                <button key={l.id} type="button" className="press" onClick={() => navigate(`/c/${l.id}`)}
                  style={{ ...card, padding: 16, textAlign: 'left', color: 'var(--ink)', display: 'flex', flexDirection: 'column', gap: 6, minHeight: 116 }}>
                  <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span style={{ fontFamily: 'var(--read)', fontSize: 17, flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.name}</span>
                    <span style={{ fontSize: 12, color: 'var(--ink-3)', flex: 'none' }}>{l.items.length} {l.items.length === 1 ? 'item' : 'items'}</span>
                  </span>
                  <span style={{ fontSize: 12.5, color: 'var(--ink-2)', lineHeight: 1.45, overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical' }}>
                    {l.items.slice(0, 4).map((i) => i.title).join(' · ') || l.note || 'Empty for now: collect any paper or book into it.'}
                  </span>
                </button>
              ))}
              <NewCollectionCard onCreate={create} />
            </div>
            <div className="gk-phone gk-list" style={{ ...card, padding: 0, overflow: 'hidden' }}>
              {lists.map((l, i) => (
                <button key={l.id} type="button" className="gk-row-main" onClick={() => navigate(`/c/${l.id}`)}
                  style={{ width: '100%', minHeight: 60, padding: '10px 14px 10px 16px', borderTop: i ? '1px solid var(--line)' : 'none' }}>
                  <span aria-hidden style={{ width: 40, height: 40, borderRadius: 11, flex: 'none', display: 'grid', placeItems: 'center', background: 'var(--surface-2)', color: 'var(--ink-2)' }}><I.folder size={20} /></span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: 'block', fontFamily: 'var(--read)', fontSize: 16.5, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{l.name}</span>
                    <span style={{ display: 'block', fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {l.items.length} {l.items.length === 1 ? 'item' : 'items'}{l.items.length ? ` · ${l.items.slice(0, 3).map((x) => x.title).join(', ')}` : ''}
                    </span>
                  </span>
                  <I.chevron size={16} style={{ color: 'var(--ink-3)', flex: 'none' }} />
                </button>
              ))}
              <button type="button" className="gk-row-main" onClick={() => setNewOpen(true)}
                style={{ width: '100%', minHeight: 56, padding: '10px 14px 10px 16px', borderTop: lists.length ? '1px solid var(--line)' : 'none', color: 'var(--accent)' }}>
                <span aria-hidden style={{ width: 40, height: 40, borderRadius: 11, flex: 'none', display: 'grid', placeItems: 'center', border: '1px dashed var(--line-2)' }}><I.plus size={18} /></span>
                <span style={{ flex: 1, fontSize: 15, fontWeight: 600 }}>New collection</span>
              </button>
            </div>
          </>
        )}
      </section>

      {starter.length > 0 && (
        <section aria-labelledby="dg-ready">
          <SectionHead id="dg-ready" title="Ready in Grove" note="Classics prepared for the reader, with chapter summaries." />
          <div className="grove-chiprow dc-shelf" style={{ gap: 12 }}>
            {starter.map((b) => (
              <div key={b.id} className="dc-book" style={{ ...card, display: 'flex', gap: 14, padding: 12 }}>
                <button type="button" className="press" aria-label={`About ${b.title}`} onClick={() => navigate(`/book/${b.id}`)} style={{ border: 'none', background: 'none', padding: 0, flex: 'none' }}>
                  <Cover book={b} w={60} h={90} radius={4} />
                </button>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
                  <button type="button" onClick={() => navigate(`/book/${b.id}`)} style={{ border: 'none', background: 'none', padding: '2px 0', minHeight: 32, display: 'block', width: '100%', textAlign: 'left', color: 'inherit', cursor: 'pointer' }}>
                    <span style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', fontFamily: 'var(--read)', fontSize: 16, lineHeight: 1.25 }}>{b.title}</span>
                  </button>
                  <div style={{ fontSize: 12, color: 'var(--ink-3)', marginTop: 3, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.author}{b.year ? ` · ${b.year < 0 ? `${-b.year} BC` : b.year}` : ''}</div>
                  <div style={{ marginTop: 'auto', paddingTop: 8 }}>
                    {inLibrary.has(b.id) ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 32, fontSize: 12.5, fontWeight: 600, color: 'var(--tag-idea)' }}><I.check size={14} /> In your library</span>
                    ) : (
                      <button type="button" className="press" disabled={adding === b.id} onClick={() => add(b.id)} style={{ ...secondaryBtn, height: 32, padding: '0 12px', fontSize: 12.5, opacity: adding === b.id ? 0.6 : 1 }}>
                        <I.plus size={13} /> {adding === b.id ? 'Adding…' : 'Add to library'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <style>{DISCOVER_CSS}</style>
      {uploadOpen && <UploadModal onClose={() => setUploadOpen(false)} onDone={(id) => { setUploadOpen(false); refreshLibrary(); navigate(`/book/${id}`); }} />}
      <Sheet open={newOpen} onClose={() => setNewOpen(false)} title="New collection"><NewCollectionForm onCreate={create} /></Sheet>
      {toast && <Toast message={toast} />}
    </ListPage>
  );
}

/** "Ready in Grove": a grid on larger screens, a sideways shelf of covers on phones. */
const DISCOVER_CSS = `
.dc-shelf { display: grid !important; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); }
@media (max-width: 640px) {
  .dc-shelf { display: flex !important; }
  .dc-book { width: 156px; flex-direction: column; gap: 10px !important; }
  .dc-book > button:first-child { align-self: center; }
}
`;

function SectionHead({ id, title, note, right }: { id: string; title: string; note?: string; right?: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'baseline', gap: '2px 10px', marginBottom: 10, flexWrap: 'wrap' }}>
      <h2 id={id} style={sectionTitle}>{title}</h2>
      {note && <span className="gk-desk" style={{ fontSize: 12.5, color: 'var(--ink-3)' }}>{note}</span>}
      {right && <span style={{ marginLeft: 'auto' }}>{right}</span>}
    </div>
  );
}

function NewCollectionCard({ onCreate }: { onCreate: (name: string) => void }) {
  return (
    <div style={{ ...card, padding: 16, display: 'flex', flexDirection: 'column', gap: 8, minHeight: 116, borderStyle: 'dashed' }}>
      <span style={{ fontSize: 13.5, fontWeight: 600 }}>New collection</span>
      <NewCollectionForm onCreate={onCreate} compact />
    </div>
  );
}

function NewCollectionForm({ onCreate, compact }: { onCreate: (name: string) => void; compact?: boolean }) {
  const [name, setName] = useState('');
  return (
    <form onSubmit={(e) => { e.preventDefault(); if (name.trim()) onCreate(name.trim()); }}
      style={{ display: 'flex', flexDirection: compact ? 'column' : 'row', gap: 8, padding: compact ? 0 : '0 12px 8px' }}>
      <input aria-label="New collection name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Consensus, from Paxos to Raft"
        style={{ ...fieldStyle, flex: 1, height: compact ? 36 : 44, padding: '0 11px', fontSize: compact ? 13 : 15 }} />
      <button type="submit" className="press" disabled={!name.trim()} style={{ ...primaryBtn, height: compact ? 34 : 44, padding: '0 14px', fontSize: 13, alignSelf: compact ? 'flex-start' : undefined, opacity: name.trim() ? 1 : 0.5 }}>
        <I.plus size={14} /> Create
      </button>
    </form>
  );
}

const sectionTitle: CSSProperties = { fontFamily: 'var(--read)', fontWeight: 400, fontSize: 21, margin: 0 };
const sectionLink: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 5, height: 32, border: 'none', background: 'none', color: 'var(--accent)', fontSize: 13, fontWeight: 600, padding: 0 };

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
    <Overlay onClose={onClose} width={620} label="Upload a book">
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
          {error && <div role="alert" style={{ fontSize: 13, color: 'var(--tag-beautiful)' }}>{error}</div>}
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
