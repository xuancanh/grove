/** Browse — the library organizer: filter by status, collection, or topic;
 *  manage collections; act on individual books. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/data';
import { useStore } from '../lib/store';
import type { LibraryBook } from '../lib/types';
import { Cover, I } from '../components/icons';
import { Empty, Overlay, ScreenHead, SearchField, chip, fieldStyle, linkBtn, primaryBtn, useIsPhone, wrap } from '../components/ui';
import { goBack } from '../lib/nav';

const STATUS_FILTERS: [string, string][] = [
  ['', 'All'],
  ['reading', 'Reading'],
  ['unread', 'To read'],
  ['finished', 'Finished'],
  ['reference', 'Reference'],
];

const COLL_COLORS = ['#B98A4E', '#D98AA8', '#8A6CB0', '#3E7C8B', '#5E8C5A'];

export default function Browse() {
  const { library, refreshLibrary } = useStore();
  const navigate = useNavigate();
  const [status, setStatus] = useState('');
  const [collId, setCollId] = useState('');
  const [topic, setTopic] = useState('');
  const [query, setQuery] = useState('');
  const [newColl, setNewColl] = useState(false);
  const [newLabel, setNewLabel] = useState('');
  const [collMenuFor, setCollMenuFor] = useState<string | null>(null);

  const topics = useMemo(() => {
    const set = new Set<string>();
    for (const b of library.books) for (const t of b.topics) set.add(t);
    return [...set].sort();
  }, [library.books]);

  const filtered = library.books.filter((b) => {
    if (status && b.status !== status) return false;
    if (collId && !b.coll.includes(collId)) return false;
    if (topic && !b.topics.includes(topic)) return false;
    if (query && !`${b.title} ${b.author}`.toLowerCase().includes(query.toLowerCase())) return false;
    return true;
  });

  const createColl = async () => {
    if (!newLabel.trim()) return;
    await api.createCollection(newLabel.trim(), COLL_COLORS[library.collections.length % COLL_COLORS.length]);
    setNewLabel('');
    setNewColl(false);
    refreshLibrary();
  };

  return (
    <div className="grove-enter grove-page" style={wrap}>
      <ScreenHead
        back={{ label: 'Library', onClick: () => goBack(navigate, '/library') }}
        title="Browse"
        right={<SearchField value={query} onChange={setQuery} placeholder="Filter by title or author" style={{ width: 'min(280px, 100%)' }} />}
      />

      {/* status chips */}
      <div className="grove-chiprow" style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        {STATUS_FILTERS.map(([value, label]) => (
          <button key={value} style={chip(status === value)} aria-pressed={status === value} onClick={() => setStatus(value)}>
            {label}{(() => { const n = value ? library.books.filter((b) => b.status === value).length : library.books.length; return n ? <span style={{ opacity: 0.7, marginLeft: 6, fontVariantNumeric: 'tabular-nums' }}>{n}</span> : null; })()}
          </button>
        ))}
      </div>

      {/* collections + topics */}
      <div className="grove-chiprow" style={{ display: 'flex', gap: 8, marginBottom: 24, flexWrap: 'wrap', alignItems: 'center' }}>
        {library.collections.map((c) => (
          <button
            key={c.id}
            aria-pressed={collId === c.id}
            style={{ ...chip(collId === c.id), display: 'inline-flex', alignItems: 'center', gap: 7 }}
            onClick={() => setCollId(collId === c.id ? '' : c.id)}
          >
            <span style={{ width: 8, height: 8, borderRadius: 6, background: c.color }} /> {c.label}
          </button>
        ))}
        {newColl ? (
          <span style={{ display: 'inline-flex', gap: 6 }}>
            <input
              autoFocus
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') createColl(); if (e.key === 'Escape') setNewColl(false); }}
              placeholder="Collection name"
              aria-label="New collection name"
              style={{ ...fieldStyle, width: 170, padding: '7px 12px' }}
            />
            <button style={chip(true)} onClick={createColl}>Add</button>
            <button style={chip(false)} onClick={() => setNewColl(false)}>Cancel</button>
          </span>
        ) : (
          <button style={{ ...chip(false), display: 'inline-flex', alignItems: 'center', gap: 6 }} onClick={() => setNewColl(true)}>
            <I.folderPlus size={14} /> New collection
          </button>
        )}
        {topics.length > 0 && <span aria-hidden style={{ width: 1, height: 20, background: 'var(--line-2)', margin: '0 4px', flex: 'none' }} />}
        {topics.map((t) => (
          <button key={t} style={chip(topic === t)} aria-pressed={topic === t} onClick={() => setTopic(topic === t ? '' : t)}>{t}</button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <Empty
          icon={<I.browse size={30} />}
          title={library.books.length === 0 ? 'Your library is empty' : 'No books match'}
          sub={library.books.length === 0 ? 'Add books from Discover and they appear here to sort and organise.' : 'Try another status, collection or topic, or clear the filters.'}
          action={library.books.length === 0
            ? <button style={primaryBtn} onClick={() => navigate('/discover')}>Discover books <I.arrowRight size={16} /></button>
            : <button style={{ ...linkBtn, minHeight: 40 }} onClick={() => { setStatus(''); setCollId(''); setTopic(''); setQuery(''); }}>Clear filters</button>}
        />
      ) : (
        <div role="list" style={{ borderRadius: 14, background: 'var(--surface)', border: '1px solid var(--line)' }}>
          {filtered.map((b) => (
            <BrowseRow
              key={b.id}
              book={b}
              collMenuOpen={collMenuFor === b.id}
              onToggleCollMenu={() => setCollMenuFor(collMenuFor === b.id ? null : b.id)}
              onOpen={() => navigate(`/book/${b.id}`)}
            />
          ))}
        </div>
      )}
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
            <div style={{ fontSize: 12.5, color: 'var(--ink-3)', padding: '0 8px 8px' }}>No collections yet. Make one with New collection.</div>
          )}
          {library.collections.map((c) => {
            const on = book.coll.includes(c.id);
            return (
              <button key={c.id} role="menuitemcheckbox" aria-checked={on} className="row-hover" onClick={() => toggleColl(c.id)} style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', minHeight: phone ? 48 : 38, padding: '0 8px', borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--ink)', fontSize: phone ? 15 : 13.5, textAlign: 'left' }}>
                <span style={{ width: 9, height: 9, borderRadius: 6, background: c.color }} />
                <span style={{ flex: 1 }}>{c.label}</span>
                {on && <I.check size={15} style={{ color: 'var(--ink)' }} />}
              </button>
            );
          })}
          <div style={{ borderTop: '1px solid var(--line)', marginTop: 8, paddingTop: 8 }}>
            <button role="menuitem" onClick={remove} style={{ ...linkBtn, color: 'var(--danger)', fontSize: phone ? 15 : 13, minHeight: phone ? 48 : 36, padding: '0 8px', width: '100%' }}>
              <I.trash size={14} /> Remove from library
            </button>
          </div>
    </>
  );

  return (
    <div role="listitem" className="row-hover browse-row" style={{ display: 'flex', alignItems: 'center', gap: 16, padding: '12px 16px', position: 'relative' }}>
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
        {book.notes > 0 && (
          <span className="grove-browse-notes" style={{ fontSize: 12.5, color: 'var(--ink-3)', fontVariantNumeric: 'tabular-nums' }}>
            {book.notes} {book.notes === 1 ? 'note' : 'notes'}
          </span>
        )}
        {book.progress > 0 && book.progress < 1 ? (
          <span style={{ width: 70, height: 4, borderRadius: 3, background: 'var(--surface-2)', overflow: 'hidden', display: 'inline-block' }}>
            <span style={{ display: 'block', height: '100%', width: `${book.progress * 100}%`, background: 'var(--accent)' }} />
          </span>
        ) : (
          <span style={{ fontSize: 12, fontWeight: 500, color: 'var(--ink-3)' }}>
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

