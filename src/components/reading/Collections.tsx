/**
 * Collections on the "Your reading" page: the tiles, and one collection at a time (?c=…, so the back button works).
 * Two kinds share the grid: groups of the reader's books, and lists that can hold papers and books from anywhere.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../../lib/data';
import { useStore } from '../../lib/store';
import type { LibraryBook } from '../../lib/types';
import { Cover, I } from '../icons';
import { ShelfArt } from '../curated/CollectionArt';
import { createList, type ReadingList } from '../../lib/papers/store';
import { curated } from '../../lib/curated';
import { Empty, Overlay, ScreenHead, SearchField, chip, fieldStyle, linkBtn, primaryBtn, secondaryBtn, useIsPhone, wrap } from '../ui';
import '../../styles/collections.css';

const STATUS_FILTERS: [string, string][] = [
  ['', 'All'],
  ['reading', 'Reading'],
  ['unread', 'To read'],
  ['finished', 'Finished'],
  ['reference', 'Reference'],
];

const COLL_COLORS = ['#B98A4E', '#D98AA8', '#8A6CB0', '#3E7C8B', '#5E8C5A'];
/** Two shelves every library has. Real collection ids are uuids, so these cannot clash with one. */
const ALL = 'all';
const UNFILED = 'unfiled';

const count = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
export const matches = (b: LibraryBook, query: string) => `${b.title} ${b.author}`.toLowerCase().includes(query);

/** True when ?c= names something that can be opened: a collection, every book, or the unfiled ones. */
export const isShelf = (id: string, collections: { id: string }[]) =>
  id === ALL || id === UNFILED || collections.some((c) => c.id === id);

const FEW = 7;
export function CollectionTiles({ query, lists }: { query: string; lists: ReadingList[] }) {
  const { library } = useStore();
  const [creating, setCreating] = useState(false);
  const [all, setAll] = useState(false);
  const shown = library.collections.filter((c) => c.label.toLowerCase().includes(query));
  const shownLists = lists.filter((l) => l.name.toLowerCase().includes(query));
  const total = shown.length + shownLists.length;
  if (query && !total) return null;
  const tiles = [
    ...shown.map((c) => <Tile key={c.id} to={c.id} name={c.label} color={c.color} books={library.books.filter((b) => b.coll.includes(c.id))} />),
    ...shownLists.map((l) => <ListTile key={l.id} list={l} />),
  ];
  return (
    <section aria-labelledby="br-title">
      <div className="br-section">
        <h2 id="br-title">Collections</h2>
        {total > 0 && <span>{total}</span>}
        {total > 0 && !query && <button type="button" onClick={() => setCreating(true)}><I.plus size={15} /> New collection</button>}
      </div>
      {total > 0 ? (
        <ul className="br-grid">{all || query || total <= FEW + 1 ? tiles : tiles.slice(0, FEW)}
          {!all && !query && total > FEW + 1 && (
            <li><button type="button" className="br-tile br-new" onClick={() => setAll(true)}>Show all {total}</button></li>
          )}
        </ul>
      ) : (
        <div className="br-hint">
          <I.folder size={24} />
          <p>Group books and papers your way, or save a reading list from <Link to="/discover">Discover</Link>.</p>
          <button type="button" className="press" style={secondaryBtn} onClick={() => setCreating(true)}><I.plus size={16} /> New collection</button>
        </div>
      )}
      {creating && <NewCollection onClose={() => setCreating(false)} />}
    </section>
  );
}

function ListTile({ list }: { list: ReadingList }) {
  return (
    <li>
      <Link className="br-tile" to={`/c/${list.id}`}>
        {list.items.length > 0
          ? <ShelfArt topic={curated.find((c) => c.id === list.sourceId)?.topic ?? 'Literature & fiction'} preview={list.items.slice(0, 3).map((i) => ({ ...i, by: i.by ?? '' }))} />
          : <span className="br-art" data-empty><I.folder size={30} /></span>}
        <span className="br-copy">
          <span className="br-name"><span>{list.name}</span></span>
          <span className="br-count">{count(list.items.length, 'item')}</span>
        </span>
      </Link>
    </li>
  );
}

function Tile({ to, name, color, books }: { to: string; name: string; color?: string; books: LibraryBook[] }) {
  const reading = books.filter((b) => b.status === 'reading').length;
  return (
    <li>
      <Link className="br-tile" to={`/library?c=${encodeURIComponent(to)}`}>
        <span className="br-art" aria-hidden data-empty={books.length ? undefined : ''} style={color ? { '--br-tint': color } as CSSProperties : undefined}>
          {books.length ? books.slice(0, 3).map((b) => <span key={b.id}><Cover book={b} w={76} h={114} radius={3} /></span>) : <I.folder size={30} />}
        </span>
        <span className="br-copy">
          <span className="br-name">{color && <span className="br-dot" style={{ background: color }} />}<span>{name}</span></span>
          <span className="br-count">{count(books.length, 'book')}{reading ? ` · ${reading} reading` : ''}</span>
        </span>
      </Link>
    </li>
  );
}

/** The books of one collection, of the whole library, or of no collection. */
export function Shelf({ id }: { id: string }) {
  const { library, refreshLibrary } = useStore();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const phone = useIsPhone();
  const [status, setStatus] = useState('');
  const [topic, setTopic] = useState('');
  const [query, setQuery] = useState('');
  // A new collection opens straight on the picker (&add=1); closing it clears the flag.
  const picking = params.has('add');
  const setPicking = (on: boolean) => setParams(on ? { c: id, add: '1' } : { c: id }, { replace: true });
  const [deleting, setDeleting] = useState(false);

  const collection = library.collections.find((c) => c.id === id);
  const books = useMemo(() => {
    if (id === ALL) return library.books;
    const ids = new Set(library.collections.map((c) => c.id));
    return library.books.filter((b) => (id === UNFILED ? !b.coll.some((c) => ids.has(c)) : b.coll.includes(id)));
  }, [library, id]);
  const topics = useMemo(() => [...new Set(books.flatMap((b) => b.topics))].sort(), [books]);
  const filtered = books.filter((b) =>
    (!status || b.status === status) && (!topic || b.topics.includes(topic)) && matches(b, query.trim().toLowerCase()));

  const remove = async () => {
    await api.deleteCollection(id);
    navigate('/library', { replace: true });
    await refreshLibrary();
  };

  return (
    <div className="grove-enter grove-page" style={wrap}>
      <Link to="/library" className="grove-hide-phone" style={{ ...linkBtn, textDecoration: 'none', marginBottom: 18 }}><I.back size={15} /> Your reading</Link>
      <ScreenHead
        back={{ label: 'Your reading', onClick: () => navigate('/library') }}
        title={collection?.label ?? (id === ALL ? 'All books' : 'Not in a collection')}
        sub={count(books.length, 'book')}
        right={
          <div className="br-actions">
            {books.length > 0 && <SearchField value={query} onChange={setQuery} placeholder="Filter by title or author" style={{ width: phone ? '100%' : 260 }} />}
            {collection && (
              <>
                <button type="button" className="press" style={primaryBtn} onClick={() => setPicking(true)}><I.plus size={16} /> Add books</button>
                <button type="button" className="press" aria-label={`Delete the collection ${collection.label}`} title="Delete collection" style={{ ...secondaryBtn, padding: '12px 13px' }} onClick={() => setDeleting(true)}><I.trash size={16} /></button>
              </>
            )}
          </div>
        }
      />

      {books.length > 0 && (
        <div className="grove-chiprow" role="group" aria-label="Filters" style={{ display: 'flex', gap: 8, marginBottom: 24, flexWrap: 'wrap', alignItems: 'center' }}>
          {STATUS_FILTERS.map(([value, label]) => {
            const n = value ? books.filter((b) => b.status === value).length : books.length;
            return (n > 0 || status === value) && (
              <button key={value} style={chip(status === value)} aria-pressed={status === value} onClick={() => setStatus(value)}>{label} · {n}</button>
            );
          })}
          {id === ALL && library.collections.length > 0 && <Link to={`/library?c=${UNFILED}`} style={{ ...chip(false), display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>Not in a collection</Link>}
          {topics.length > 0 && <span aria-hidden style={{ width: 1, height: 20, background: 'var(--line-2)', margin: '0 4px', flex: 'none' }} />}
          {topics.map((t) => (
            <button key={t} style={chip(topic === t)} aria-pressed={topic === t} onClick={() => setTopic(topic === t ? '' : t)}>{t}</button>
          ))}
        </div>
      )}

      {filtered.length > 0 ? <BookRows books={filtered} /> : books.length > 0 ? (
        <Empty icon={<I.browse size={30} />} title="No books match" sub="Try another status or topic, or clear the filters."
          action={<button style={{ ...linkBtn, minHeight: 40 }} onClick={() => { setStatus(''); setTopic(''); setQuery(''); }}>Clear filters</button>} />
      ) : collection && library.books.length > 0 ? (
        <Empty icon={<I.folder size={30} />} title="Nothing in here yet" sub="Choose books from your library. A book can be in several collections."
          action={<button style={primaryBtn} onClick={() => setPicking(true)}><I.plus size={16} /> Add books</button>} />
      ) : (
        <Empty icon={<I.folder size={30} />} title={library.books.length ? 'Every book is in a collection' : 'Your library is empty'}
          sub={library.books.length ? 'New books you add appear here until you file them.' : 'Add books from Discover, then sort them into collections.'}
          action={!library.books.length && <button style={primaryBtn} onClick={() => navigate('/discover')}>Discover books <I.arrowRight size={16} /></button>} />
      )}

      {picking && collection && <PickBooks collection={collection} onClose={() => setPicking(false)} />}
      {deleting && collection && (
        <Overlay onClose={() => setDeleting(false)} width={420} label="Delete collection">
          <div style={{ padding: 24 }}>
            <Heading>Delete “{collection.label}”?</Heading>
            <p style={{ fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.55, margin: '10px 0 20px' }}>The books in it stay in your library.</p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button style={secondaryBtn} onClick={() => setDeleting(false)}>Cancel</button>
              <button style={primaryBtn} onClick={remove}>Delete collection</button>
            </div>
          </div>
        </Overlay>
      )}
    </div>
  );
}

const Heading = ({ children }: { children: ReactNode }) => <h2 style={{ fontFamily: 'var(--read)', fontWeight: 400, fontSize: 24, margin: 0, overflowWrap: 'anywhere' }}>{children}</h2>;

/** One dialog for both kinds. A list is the default: it takes papers and books, in the library or not. */
function NewCollection({ onClose }: { onClose: () => void }) {
  const { library, refreshLibrary } = useStore();
  const navigate = useNavigate();
  const [kind, setKind] = useState<'list' | 'books'>('list');
  const [name, setName] = useState('');
  const [color, setColor] = useState(COLL_COLORS[library.collections.length % COLL_COLORS.length]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const create = async () => {
    if (!name.trim() || busy) return;
    setBusy(true);
    try {
      if (kind === 'list') { navigate(`/c/${(await createList(name.trim())).id}`); return; }
      const { id } = await api.createCollection(name.trim(), color);
      await refreshLibrary();
      navigate(`/library?c=${encodeURIComponent(id)}&add=1`);
    } catch (err) {
      setError((err as Error).message || 'The collection could not be created.');
      setBusy(false);
    }
  };
  return (
    <Overlay onClose={onClose} width={440} label="New collection">
      <form style={{ padding: 24, display: 'grid', gap: 16 }} onSubmit={(e) => { e.preventDefault(); create(); }}>
        <Heading>New collection</Heading>
        <input autoFocus style={fieldStyle} aria-label="Name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
        {library.books.length > 0 && (
          <fieldset className="br-kinds">
            <legend>What goes in it?</legend>
            <label><input type="radio" name="kind" checked={kind === 'list'} onChange={() => setKind('list')} /><span><b>Papers and books</b>Anything in Grove, in your own order</span></label>
            <label><input type="radio" name="kind" checked={kind === 'books'} onChange={() => setKind('books')} /><span><b>My books only</b>Sort the books on your shelves</span></label>
          </fieldset>
        )}
        {kind === 'books' && <div role="radiogroup" aria-label="Colour" style={{ display: 'flex', gap: 10 }}>
          {COLL_COLORS.map((c, i) => (
            <button key={c} type="button" role="radio" aria-checked={color === c} aria-label={`Colour ${i + 1}`} onClick={() => setColor(c)}
              style={{ width: 34, height: 34, borderRadius: 17, padding: 0, background: c, border: '3px solid var(--surface)', boxShadow: color === c ? '0 0 0 2px var(--ink)' : 'none' }} />
          ))}
        </div>}
        {error && <div role="alert" style={{ fontSize: 13, color: 'var(--tag-beautiful)' }}>{error}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
          <button type="button" style={secondaryBtn} onClick={onClose}>Cancel</button>
          <button type="submit" disabled={!name.trim() || busy} style={{ ...primaryBtn, opacity: name.trim() && !busy ? 1 : 0.55 }}>Create</button>
        </div>
      </form>
    </Overlay>
  );
}

/** Tick books in and out of a collection. Each tick is saved at once. */
function PickBooks({ collection, onClose }: { collection: { id: string; label: string }; onClose: () => void }) {
  const { library, refreshLibrary } = useStore();
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const books = library.books.filter((b) => matches(b, query.trim().toLowerCase()));
  const toggle = async (b: LibraryBook, on: boolean) => {
    setPending((p) => ({ ...p, [b.id]: true }));
    setError('');
    try {
      await api.setCollectionMembership(collection.id, b.id, on);
      await refreshLibrary();
    } catch {
      setError('That change was not saved. Try again.');
    }
    setPending((p) => ({ ...p, [b.id]: false }));
  };
  return (
    <Overlay onClose={onClose} width={520} label={`Add books to ${collection.label}`}>
      <div style={{ padding: 24, display: 'grid', gap: 14 }}>
        <Heading>Add books to {collection.label}</Heading>
        <SearchField value={query} onChange={setQuery} placeholder="Find a book" />
        <div className="grove-scroll" style={{ maxHeight: 'min(46vh, 420px)', overflowY: 'auto', display: 'grid', gap: 2 }}>
          {books.map((b) => (
            <label key={b.id} className="row-hover" style={{ display: 'flex', alignItems: 'center', gap: 13, padding: '7px 8px', borderRadius: 10, cursor: 'pointer' }}>
              <input type="checkbox" checked={b.coll.includes(collection.id)} disabled={pending[b.id]} onChange={(e) => toggle(b, e.target.checked)}
                style={{ width: 18, height: 18, accentColor: 'var(--accent)', margin: 0, flex: 'none' }} />
              <Cover book={b} w={30} h={45} radius={2} />
              <span style={{ minWidth: 0, flex: 1 }}>
                <span style={{ display: 'block', fontFamily: 'var(--read)', fontSize: 16, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.title}</span>
                <span style={{ display: 'block', fontSize: 12.5, color: 'var(--ink-3)' }}>{b.author}</span>
              </span>
            </label>
          ))}
          {books.length === 0 && <p style={{ fontSize: 14, color: 'var(--ink-2)', margin: '10px 8px' }}>No books match.</p>}
        </div>
        {error && <div role="alert" style={{ fontSize: 13, color: 'var(--tag-beautiful)' }}>{error}</div>}
        <button style={{ ...primaryBtn, justifySelf: 'end' }} onClick={onClose}>Done</button>
      </div>
    </Overlay>
  );
}

export function BookRows({ books }: { books: LibraryBook[] }) {
  const navigate = useNavigate();
  const [menuFor, setMenuFor] = useState<string | null>(null);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 }}>
      {books.map((b) => (
        <BrowseRow
          key={b.id}
          book={b}
          collMenuOpen={menuFor === b.id}
          onToggleCollMenu={() => setMenuFor(menuFor === b.id ? null : b.id)}
          onOpen={() => navigate(`/book/${b.id}`)}
        />
      ))}
    </div>
  );
}

function BrowseRow({
  book,
  onOpen,
  collMenuOpen,
  onToggleCollMenu,
}: {
  book: LibraryBook;
  onOpen: () => void;
  collMenuOpen: boolean;
  onToggleCollMenu: () => void;
}) {
  const { library, refreshLibrary } = useStore();
  const phone = useIsPhone();
  const menuRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  // The desktop menu closes on Escape or a click elsewhere, and hands focus back to its button.
  useEffect(() => {
    if (!collMenuOpen || phone) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { onToggleCollMenu(); moreRef.current?.focus(); } };
    const onDown = (e: PointerEvent) => { if (!menuRef.current?.contains(e.target as Node) && !moreRef.current?.contains(e.target as Node)) onToggleCollMenu(); };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('pointerdown', onDown); };
  }, [collMenuOpen, phone, onToggleCollMenu]);

  const toggleColl = async (collectionId: string) => {
    const on = !book.coll.includes(collectionId);
    await api.setCollectionMembership(collectionId, book.id, on);
    refreshLibrary();
  };

  const remove = async () => {
    await api.removeFromLibrary(book.id);
    refreshLibrary();
  };

  const menuBody = (
    <>
      <div className="eyebrow" style={{ padding: '2px 8px 8px' }}>Collections</div>
          {library.collections.length === 0 && (
            <div style={{ fontSize: 12.5, color: 'var(--ink-3)', padding: '0 8px 8px' }}>No collections yet. Make one under Your reading.</div>
          )}
          {library.collections.map((c) => {
            const on = book.coll.includes(c.id);
            return (
              <button key={c.id} role="menuitemcheckbox" aria-checked={on} className="row-hover" onClick={() => toggleColl(c.id)} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: phone ? 48 : 38, padding: '0 8px', borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--ink)', fontSize: phone ? 15 : 13.5, textAlign: 'left' }}>
                <span style={{ width: 9, height: 9, borderRadius: 6, background: c.color }} />
                <span style={{ flex: 1 }}>{c.label}</span>
                {on && <I.check size={15} style={{ color: 'var(--accent)' }} />}
              </button>
            );
          })}
          <div style={{ borderTop: '1px solid var(--line)', marginTop: 8, paddingTop: 8 }}>
            <button role="menuitem" onClick={remove} style={{ ...linkBtn, color: 'var(--tag-beautiful)', fontSize: phone ? 15 : 13, minHeight: phone ? 48 : 36, padding: '0 8px', width: '100%' }}>
              <I.trash size={14} /> Remove from library
            </button>
          </div>
    </>
  );

  return (
    <div className="row-hover" style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '13px 16px', borderRadius: 14, background: 'var(--surface)', border: '1px solid var(--line)', position: 'relative' }}>
      <button onClick={onOpen} style={{ display: 'flex', alignItems: 'center', gap: 16, flex: 1, minWidth: 0, border: 'none', background: 'none', padding: 0, textAlign: 'left', color: 'inherit' }}>
        <Cover book={book} w={40} h={60} radius={3} />
        <span style={{ flex: 1, minWidth: 0 }}>
          <span style={{ display: 'block', fontFamily: 'var(--read)', fontSize: 16.5, lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{book.title}</span>
          <span style={{ display: 'block', fontSize: 12.5, color: 'var(--ink-3)', marginTop: 3 }}>
            {book.author}{book.genre ? ` · ${book.genre}` : ''}
          </span>
        </span>
      </button>

      <div className="grove-browse-meta" style={{ display: 'flex', alignItems: 'center', gap: 20 }}>
        {book.coll.length > 0 && (
          <span style={{ display: 'inline-flex', gap: 4 }}>
            {book.coll.map((id) => {
              const c = library.collections.find((x) => x.id === id);
              return c ? <span key={id} title={c.label} style={{ width: 9, height: 9, borderRadius: 6, background: c.color }} /> : null;
            })}
          </span>
        )}
        <span className="grove-browse-notes" style={{ fontSize: 12.5, color: 'var(--ink-3)', fontFamily: 'var(--mono)' }}>
          {book.notes} {book.notes === 1 ? 'note' : 'notes'}
        </span>
        {book.progress > 0 && book.progress < 1 ? (
          <span style={{ width: 70, height: 4, borderRadius: 3, background: 'var(--surface-2)', overflow: 'hidden', display: 'inline-block' }}>
            <span style={{ display: 'block', height: '100%', width: `${book.progress * 100}%`, background: 'var(--accent)' }} />
          </span>
        ) : (
          <span style={{ fontSize: 11.5, fontWeight: 600, color: book.status === 'finished' ? 'var(--tag-idea)' : 'var(--ink-3)' }}>
            {STATUS_LABEL[book.status] ?? book.status}
          </span>
        )}
        <button ref={moreRef} onClick={onToggleCollMenu} aria-label={`Options for ${book.title}`} aria-expanded={collMenuOpen} aria-haspopup="menu"
          style={{ width: 40, height: 40, borderRadius: 10, border: 'none', background: collMenuOpen ? 'var(--surface-2)' : 'transparent', color: 'var(--ink-3)', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' }}>
          <I.more size={17} />
        </button>
      </div>

      {collMenuOpen && phone && (
        <Overlay onClose={onToggleCollMenu} label={`Options for ${book.title}`}>
          <div style={{ padding: '12px 12px 14px' }}>
            <div style={{ fontFamily: 'var(--read)', fontSize: 17, padding: '4px 8px 2px' }}>{book.title}</div>
            <div style={{ fontSize: 12.5, color: 'var(--ink-3)', padding: '0 8px 12px' }}>{book.author}</div>
            {menuBody}
          </div>
        </Overlay>
      )}
      {collMenuOpen && !phone && (
        <div ref={menuRef} role="menu" style={{ position: 'absolute', right: 12, top: 'calc(100% - 6px)', zIndex: 40, width: 240, padding: 10, borderRadius: 14, background: 'var(--surface)', border: '1px solid var(--line)', boxShadow: '0 16px 40px -14px rgba(0,0,0,0.35)', animation: 'groveScaleIn 0.16s both' }}>
          {menuBody}
        </div>
      )}
    </div>
  );
}

const STATUS_LABEL: Record<string, string> = { reading: 'Reading', unread: 'To read', finished: 'Finished', reference: 'Reference' };

