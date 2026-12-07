/**
 * /c/:id — one collection. Curated catalog collections reuse the papers list, the classics open the Gutenberg
 * search, and your own collections get this page: rename, describe, reorder, read, download or share as Markdown.
 */
import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { BookThumb, I } from '../components/icons';
import { refCover } from '../lib/books/covers';
import { primaryBtn, secondaryBtn } from '../components/ui';
import {
  DownloadGlyph, IconButton, ListHeader, ListMessage, ListPage, ResultList, Row, Sheet, SheetActions, SkeletonRows, UndoBar,
  rowPrimary, rowSecondary, type SheetAction,
} from '../components/CollectionKit';
import { builtInById } from '../lib/collections';
import { citeLine, downloadAddress, paperById } from '../lib/papers/catalog';
import { deleteList, getList, moveInList, onPapersChange, setInList, updateList, type ListItem, type ReadingList } from '../lib/papers/store';
import { epubUrl, gutenbergPage, openInGrove, type PgBook } from '../lib/books/gutenberg';
import { useStore } from '../lib/store';
import Papers from './Papers';
import Classics from './Classics';
import StandardEbooks from './StandardEbooks';
import OpenLibrary from './OpenLibrary';
import { openSeInGrove, sePage } from '../lib/books/standard';
import { isOpenId, openPdfUrl } from '../lib/books/open';
import LibraryCollection from './LibraryCollection';
import { interviewUrl, isArticlePath } from '../lib/library/contract';
import { libRoute } from '../lib/library/routes';

export default function CollectionRoute() {
  const { id = '' } = useParams();
  const built = builtInById(id);
  if (built?.kind === 'catalog') return <Papers key={id} fixed={built.collection} />;
  if (built?.kind === 'gutenberg') return <Classics />;
  if (built?.kind === 'standard') return <StandardEbooks />;
  if (built?.kind === 'open') return <OpenLibrary />;
  if (built?.kind === 'library') return <LibraryCollection />;
  return <MyCollection key={id} id={id} />;
}

/** What kind of thing a collection item is, and where its download lives. */
function describe(item: ListItem) {
  // Interview library articles (`lib:<path>`): read in Grove's article reader, nothing to download.
  const lib = item.ref.startsWith('lib:') && isArticlePath(item.ref.slice(4)) ? item.ref.slice(4) : null;
  if (lib) {
    return { paper: undefined, meta: `Interview library${item.by ? ` · ${item.by}` : ''}`, download: null, short: '', external: undefined, lib };
  }
  const paper = item.ref.startsWith('paper:') ? paperById(item.ref.slice(6)) : undefined;
  const pg = item.ref.startsWith('pg:') ? +item.ref.slice(3) : null;
  const se = item.ref.startsWith('se:') ? item.ref.slice(3) : null;
  const open = !paper && item.ref.startsWith('paper:') && isOpenId(item.ref.slice(6)) ? item.ref.slice(6) : null;
  const mine = item.ref.startsWith('paper:mine-');
  const kind = paper ? (paper.kind === 'book' ? 'Book' : 'Paper') : mine ? 'Your paper' : open ? 'Open book' : se ? 'Standard Ebooks' : 'Classic';
  const meta = paper ? `${kind} · ${citeLine(paper)}` : `${kind}${item.by ? ` · ${item.by}` : ''}`;
  const download: SheetAction | null = paper?.pdfSource ? { label: 'Download PDF', icon: <DownloadGlyph />, href: downloadAddress(paper), download: true }
    : open ? { label: 'Download PDF', icon: <DownloadGlyph />, href: openPdfUrl(open, true), download: true }
    : se ? { label: 'Download from standardebooks.org', icon: <DownloadGlyph />, href: sePage(se), external: true }
    : pg !== null ? { label: 'Download EPUB', icon: <DownloadGlyph />, href: epubUrl(pg), download: true } : null;
  const short = paper?.pdfSource || open ? 'PDF' : se ? 'Download ↗' : pg !== null ? 'EPUB' : '';
  const external = paper && !paper.pdfSource && paper.readUrl ? paper.readUrl : undefined;
  return { paper, meta, download, short, external, lib: null };
}

function MyCollection({ id }: { id: string }) {
  const navigate = useNavigate();
  const { refreshLibrary } = useStore();
  const [list, setList] = useState<ReadingList | null | undefined>(undefined);
  const [sheet, setSheet] = useState<null | 'menu' | 'edit' | 'delete'>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [removed, setRemoved] = useState<{ item: ListItem; at: number } | null>(null);

  useEffect(() => {
    const load = () => getList(id).then((l) => setList(l ?? null));
    load();
    return onPapersChange(load);
  }, [id]);

  if (list === null) return <Navigate to="/discover" replace />;
  if (list === undefined) {
    return (
      <ListPage>
        <ListHeader back={{ label: 'Discover', to: '/discover' }} eyebrow="Your collection" title="…" />
        <ResultList label="Loading"><SkeletonRows count={3} /></ResultList>
      </ListPage>
    );
  }

  const markdown = () => [
    `# ${list.name}`, list.note ? `\n${list.note}\n` : '',
    ...list.items.map((i) => {
      if (i.ref.startsWith('paper:')) {
        const p = paperById(i.ref.slice(6));
        return `- **${i.title}**${p ? ` (${citeLine(p)})` : ''}${p?.landing ? ` ${p.landing}` : ''}`;
      }
      if (i.ref.startsWith('se:')) return `- **${i.title}**${i.by ? `, ${i.by}` : ''} ${sePage(i.ref.slice(3))}`;
      if (i.ref.startsWith('lib:')) return `- **${i.title}**${i.by ? `, ${i.by}` : ''} ${interviewUrl(i.ref.slice(4))}`;
      return `- **${i.title}**${i.by ? `, ${i.by}` : ''} ${gutenbergPage(+i.ref.slice(3))}`;
    }),
  ].join('\n');

  const copy = async () => {
    try { await navigator.clipboard.writeText(markdown()); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* blocked */ }
  };

  const open = async (item: ListItem) => {
    const { ref, title, by } = item;
    if (busy) return;
    if (ref.startsWith('lib:')) {
      if (isArticlePath(ref.slice(4))) navigate(libRoute(ref.slice(4)));
      return;
    }
    if (ref.startsWith('paper:')) {
      const p = paperById(ref.slice(6));
      if (p && !p.pdfSource && p.readUrl) window.open(p.readUrl, '_blank', 'noopener');
      else navigate(`/paper/${ref.slice(6)}`);
      return;
    }
    setBusy(ref);
    setError('');
    try {
      if (ref.startsWith('se:')) {
        const groveBook = await openSeInGrove({ slug: ref.slice(3), title, authors: by ?? null, words: null, subjects: null });
        await refreshLibrary();
        navigate(`/read/${groveBook}/1`);
        return;
      }
      const pg = +ref.slice(3);
      const row: PgBook = await fetch(`/api/books/${pg}`).then((r) => (r.ok ? r.json() : { id: pg, title, authors: by ?? null, language: null, subjects: null, shelves: null, issued: null, rank: null }));
      const groveBook = await openInGrove(row);
      await refreshLibrary();
      navigate(`/read/${groveBook}/1`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(null);
    }
  };

  const remove = async (item: ListItem, at: number) => {
    await setInList(id, item, false);
    setRemoved({ item, at });
  };
  const undo = async () => {
    if (!removed) return;
    const { item, at } = removed;
    setRemoved(null);
    await setInList(id, item, true);
    // Put it back where it was: it comes back at the end.
    for (let n = list.items.length; n > at; n--) await moveInList(id, item.ref, -1);
  };

  const count = `${list.items.length} ${list.items.length === 1 ? 'item' : 'items'}`;
  const menu: SheetAction[] = [
    { label: 'Rename and describe', icon: <I.type size={18} />, stay: true, onSelect: () => setSheet('edit') },
    { label: copied ? 'Copied' : 'Copy as Markdown', icon: <I.doc size={18} />, onSelect: copy },
    { label: 'Delete this collection', icon: <I.trash size={18} />, tone: 'danger', stay: true, onSelect: () => setSheet('delete') },
  ];

  return (
    <ListPage>
      <ListHeader back={{ label: 'Discover', to: '/discover' }} eyebrow={`Your collection · ${count}`} title={list.name}
        sub={list.note || undefined}
        phoneAction={<IconButton label="Collection actions" onClick={() => setSheet('menu')} style={{ color: 'var(--accent)' }}><I.more size={20} /></IconButton>}
        right={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="press" style={secondaryBtn} onClick={() => setSheet('edit')}><I.type size={15} />Rename</button>
            <button type="button" className="press" style={secondaryBtn} onClick={copy}><I.doc size={15} />{copied ? 'Copied' : 'Copy as Markdown'}</button>
          </div>
        } />
      {error && <div role="alert" style={{ fontSize: 13.5, color: 'var(--tag-beautiful)', margin: '0 0 12px', padding: '10px 14px', borderRadius: 12, background: 'color-mix(in srgb, var(--tag-beautiful) 10%, transparent)' }}>{error}</div>}

      <ResultList label={list.name}>
        {list.items.length === 0 && (
          <ListMessage title="Nothing here yet"
            sub="Open a collection in Discover and use the collect button on any paper or book to add it here."
            action={<button type="button" className="press" style={{ ...rowPrimary, height: 40, padding: '0 18px' }} onClick={() => navigate('/discover')}><I.compass size={16} /> Browse Discover</button>} />
        )}
        {list.items.map((item, i) => {
          const d = describe(item);
          const last = i === list.items.length - 1;
          const label = busy === item.ref ? 'Opening…' : d.external ? 'Read online' : 'Read';
          return (
            <Row key={item.ref}
              title={item.title}
              thumb={d.lib || item.ref.startsWith('paper:mine-') ? undefined : (!d.paper || d.paper.kind === 'book') ? <BookThumb src={refCover(item.ref, d.paper)} /> : undefined}
              meta={busy === item.ref ? 'Opening…' : d.meta}
              onOpen={() => open(item)}
              sheet={[
                { actions: [{ label, icon: <I.book size={18} />, onSelect: () => open(item), external: !!d.external }] },
                { actions: [
                  ...(d.download ? [d.download] : []),
                  ...(i > 0 ? [{ label: 'Move up', icon: <I.chevron size={18} style={{ transform: 'rotate(-90deg)' }} />, onSelect: () => moveInList(id, item.ref, -1) }] : []),
                  ...(!last ? [{ label: 'Move down', icon: <I.chevronDown size={18} />, onSelect: () => moveInList(id, item.ref, 1) }] : []),
                  { label: 'Remove from this collection', icon: <I.close size={18} />, tone: 'danger' as const, onSelect: () => remove(item, i) },
                ] },
              ]}
              actions={<>
                <span style={{ display: 'inline-flex' }}>
                  <IconButton label={`Move ${item.title} up`} onClick={() => moveInList(id, item.ref, -1)} style={{ width: 32, height: 34, opacity: i === 0 ? 0.3 : 1, pointerEvents: i === 0 ? 'none' : undefined }}>
                    <I.chevron size={15} style={{ transform: 'rotate(-90deg)' }} />
                  </IconButton>
                  <IconButton label={`Move ${item.title} down`} onClick={() => moveInList(id, item.ref, 1)} style={{ width: 32, height: 34, opacity: last ? 0.3 : 1, pointerEvents: last ? 'none' : undefined }}>
                    <I.chevronDown size={15} />
                  </IconButton>
                </span>
                {d.download && d.short && (
                  <a href={d.download.href} download={d.download.download || undefined} target={d.download.external ? '_blank' : undefined}
                    rel={d.download.external ? 'noreferrer' : undefined} className="press" style={rowSecondary}>{d.short}</a>
                )}
                <IconButton label={`Remove ${item.title} from this collection`} onClick={() => remove(item, i)} style={{ width: 34, height: 34, color: 'var(--ink-3)' }}>
                  <I.trash size={16} />
                </IconButton>
              </>}
              primary={
                <button type="button" onClick={() => open(item)} disabled={busy !== null} className="press gk-keep gk-primary" style={{ ...rowPrimary, minWidth: 84 }}>
                  <I.book size={14} /> {label}{d.external ? ' ↗' : ''}
                </button>
              }
            />
          );
        })}
      </ResultList>
      <div className="gk-desk" style={{ marginTop: 18 }}>
        <button type="button" className="press" onClick={() => setSheet('delete')}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6, height: 36, border: 'none', background: 'none', color: 'var(--ink-3)', fontSize: 13, fontWeight: 600, padding: 0 }}>
          <I.trash size={14} />Delete this collection
        </button>
      </div>

      <Sheet open={sheet === 'menu'} onClose={() => setSheet(null)} title={list.name}>
        <SheetActions groups={[{ actions: menu }]} onDone={() => setSheet(null)} />
      </Sheet>
      <Sheet open={sheet === 'edit'} onClose={() => setSheet(null)} title="Rename and describe">
        <EditForm list={list} onDone={async (name, note) => { await updateList(id, { name: name.trim() || list.name, note }); setSheet(null); }} onCancel={() => setSheet(null)} />
      </Sheet>
      <Sheet open={sheet === 'delete'} onClose={() => setSheet(null)} title="Delete this collection?">
        <div style={{ padding: '0 12px 6px' }}>
          <p style={{ fontSize: 14, color: 'var(--ink-2)', lineHeight: 1.5, margin: '0 0 16px' }}>
            “{list.name}” and its order go. The {count} in it stay in Grove and in any other collection.
          </p>
          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button type="button" className="press" style={secondaryBtn} onClick={() => setSheet(null)}>Cancel</button>
            <button type="button" className="press" style={{ ...primaryBtn, background: 'var(--tag-beautiful)' }}
              onClick={async () => { await deleteList(id); navigate('/discover'); }}>
              <I.trash size={15} />Delete
            </button>
          </div>
        </div>
      </Sheet>
      {removed && <UndoBar message={`Removed “${removed.item.title}”`} action="Undo" onAction={undo} onDismiss={() => setRemoved(null)} />}
    </ListPage>
  );
}

function EditForm({ list, onDone, onCancel }: { list: ReadingList; onDone: (name: string, note: string) => void; onCancel: () => void }) {
  const [name, setName] = useState(list.name);
  const [note, setNote] = useState(list.note);
  return (
    <form onSubmit={(e) => { e.preventDefault(); onDone(name, note); }} style={{ display: 'grid', gap: 10, padding: '0 12px 6px' }}>
      <label style={{ display: 'grid', gap: 5, fontSize: 12.5, color: 'var(--ink-3)' }}>
        Name
        <input value={name} onChange={(e) => setName(e.target.value)} style={field} />
      </label>
      <label style={{ display: 'grid', gap: 5, fontSize: 12.5, color: 'var(--ink-3)' }}>
        Description
        <textarea value={note} rows={3} placeholder="What this collection is for…" onChange={(e) => setNote(e.target.value)} style={{ ...field, height: 'auto', padding: '9px 12px', resize: 'vertical', lineHeight: 1.45 }} />
      </label>
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 4 }}>
        <button type="button" className="press" style={secondaryBtn} onClick={onCancel}>Cancel</button>
        <button type="submit" className="press" style={primaryBtn}>Save</button>
      </div>
    </form>
  );
}

const field = { height: 42, padding: '0 12px', borderRadius: 10, border: '1px solid var(--line-2)', background: 'var(--page)', color: 'var(--ink)', fontSize: 15, outline: 'none', fontFamily: 'inherit' } as const;
