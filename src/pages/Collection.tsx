/**
 * /c/:id — one collection. Curated catalog collections reuse the papers list, the classics open the Gutenberg
 * search, and your own collections get this page: rename, describe, reorder, read, download or share as Markdown.
 */
import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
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
import { epubUrl, gutenbergPage } from '../lib/books/gutenberg';
import { freeBookPage } from '../lib/books/links';
import { useCollectionReader } from '../hooks/useCollectionReader';
import Papers from './Papers';
import Classics from './Classics';
import StandardEbooks from './StandardEbooks';
import OpenLibrary from './OpenLibrary';
import { sePage } from '../lib/books/standard';
import { archiveAction, archiveLinks, archiveMarkdown, archiveOf, archives, savedArchives, type ArchiveBook, type ArchiveIndex } from '../lib/books/archives';
import ArchiveLibrary from './ArchiveLibrary';
import { isOpenId, openPdfUrl } from '../lib/books/open';
import LibraryCollection from './LibraryCollection';
import { interviewUrl, isArticlePath } from '../lib/library/contract';
import { curatedById } from '../lib/curated';
import { VolumePicker } from '../components/curated/VolumePicker';
import { volumesFor } from '../lib/curated/types';
import { australianEdition, ebookDetails, fadedPage } from '../lib/curated/ebooks';
import { currentRef, externalAction, externalReading } from '../lib/curated/links';
import PublicCollectionPage from './PublicCollection';

export default function CollectionRoute() {
  const { id = '' } = useParams();
  const { search } = useLocation();
  // The papers used to be two overlapping catalogs. The second is a published list, which Discover still has.
  if (id === 'systems-papers' || (id === 'software-papers' && search)) return <Navigate to={{ pathname: '/c/papers', search }} replace />;
  if (id === 'software-papers') return <Navigate to="/c/papers-for-software-engineers" replace />;
  const built = builtInById(id);
  if (built?.kind === 'catalog') return <Papers key={id} holds={built.holds ?? 'papers'} />;
  if (built?.kind === 'gutenberg') return <Classics />;
  if (built?.kind === 'standard') return <StandardEbooks />;
  if (built?.kind === 'faded-page' || built?.kind === 'gutenberg-australia') return <ArchiveLibrary key={id} source={built.kind} />;
  if (built?.kind === 'open') return <OpenLibrary />;
  if (built?.kind === 'library') return <LibraryCollection />;
  const curated = curatedById(id);
  if (curated) return <PublicCollectionPage key={id} collection={curated} />;
  return <MyCollection key={id} id={id} />;
}

/** What kind of thing a collection item is, and where its download lives. */
function describe(saved: ListItem, archive?: ArchiveBook) {
  const item = { ...saved, ref: currentRef(saved.ref) };
  const source = archiveOf(item.ref);
  if (source) {
    const [main, ...rest] = archive ? archiveLinks(archive) : [];
    const alternate = rest.find((file) => file.format === 'epub' || file.format === 'pdf');
    const download: SheetAction | null = alternate
      ? { label: 'Download ' + alternate.label, icon: <DownloadGlyph />, href: alternate.url, external: true } : null;
    return { paper: undefined, meta: [archives[source].title, archives[source].country, item.by].filter(Boolean).join(' · '),
      download, short: alternate?.label, external: main?.url, lib: null, archiveAction: main ? archiveAction(main) : 'Find book' };
  }
  const parts = volumesFor(item.ref);
  if (parts) {
    return { paper: undefined, meta: parts.length + ' volumes · ' + item.by, download: null, short: '', external: undefined, lib: null };
  }
  const external = externalReading(item.ref);
  if (external) {
    const source = ebookDetails(item.ref) ?? 'External reading';
    const canadian = fadedPage(item.ref);
    const download: SheetAction | null = canadian
      ? { label: 'Free EPUB/PDF in Canada · Faded Page', icon: <DownloadGlyph />, href: canadian, external: true }
      : null;
    return { paper: undefined, meta: [source, item.by].filter(Boolean).join(' · '), download,
      short: canadian ? 'Free in Canada ↗' : '', external, lib: null };
  }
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
  return { paper, meta, download, short, external, lib: null };
}

function MyCollection({ id }: { id: string }) {
  const navigate = useNavigate();
  const reader = useCollectionReader();
  const { busy, error, open, membership } = reader;
  const [list, setList] = useState<ReadingList | null | undefined>(undefined);
  const [archiveBooks, setArchiveBooks] = useState<ArchiveIndex>(new Map());
  const [sheet, setSheet] = useState<null | 'menu' | 'edit' | 'delete'>(null);
  const [copied, setCopied] = useState(false);
  const [removed, setRemoved] = useState<{ item: ListItem; at: number } | null>(null);

  useEffect(() => {
    let generation = 0;
    const load = async () => {
      const current = ++generation;
      const next = await getList(id);
      const books = await savedArchives(next?.items ?? []);
      if (current !== generation) return;
      setArchiveBooks(books);
      setList(next ?? null);
    };
    load();
    const stop = onPapersChange(load);
    return () => { generation++; stop(); };
  }, [id]);

  if (list === null) return <Navigate to="/discover" replace />;
  if (list === undefined) {
    return (
      <ListPage>
        <ListHeader back={{ label: 'Your reading', to: '/library' }} eyebrow="Your collection" title="…" />
        <ResultList label="Loading"><SkeletonRows count={3} /></ResultList>
      </ListPage>
    );
  }

  const original = list.sourceId && curatedById(list.sourceId);
  const markdown = () => [
    `# ${list.name}`, list.note ? `\n${list.note}\n` : '',
    ...(original ? [`Source: [${original.source} · ${original.title}](${original.url})\n`] : []),
    ...list.items.map((i) => {
      const archive = archiveBooks.get(i.ref);
      if (archive) return archiveMarkdown(archive);
      const source = archiveOf(i.ref);
      if (source) return `- **${i.title}** · [${archives[source].title}](${archives[source].source.url})`;
      const volumes = volumesFor(i.ref);
      if (volumes) {
        return ['- **' + i.title + '**, ' + i.by, ...volumes.map((v) => {
          const url = externalReading(v.ref) ?? freeBookPage(v.ref);
          return '  - ' + v.title + ' ' + url;
        })].join('\n');
      }
      const external = externalReading(i.ref);
      if (external) {
        const canadian = fadedPage(i.ref);
        const extra = canadian ? `\n  - [Free EPUB/PDF in Canada · Faded Page](${canadian})` : '';
        const au = australianEdition(i.ref);
        const australia = au ? `\n  - [Free ${au.label} · Project Gutenberg Australia](${au.url})` : '';
        return `- **${i.title}**${i.by ? `, ${i.by}` : ''} ${external}${extra}${australia}`;
      }
      if (i.ref.startsWith('paper:')) {
        const p = paperById(i.ref.slice(6));
        const url = p?.landing || p?.pdfSource;
        return `- **${i.title}**${p ? ` (${citeLine(p)})` : ''}${url ? ` ${url}` : ''}`;
      }
      if (i.ref.startsWith('se:')) return `- **${i.startAt || i.title}**${i.startAt ? ` in ${i.title}` : ''}${i.by ? `, ${i.by}` : ''} ${sePage(i.ref.slice(3))}`;
      if (i.ref.startsWith('lib:')) return `- **${i.title}**${i.by ? `, ${i.by}` : ''} ${interviewUrl(i.ref.slice(4))}`;
      const url = /^pg:\d+$/.test(i.ref) ? ' ' + gutenbergPage(+i.ref.slice(3)) : '';
      return `- **${i.title}**${i.by ? `, ${i.by}` : ''}${url}`;
    }),
  ].join('\n');

  const copy = async () => {
    try { await navigator.clipboard.writeText(markdown()); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* blocked */ }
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
      <ListHeader back={{ label: 'Your reading', to: '/library' }} eyebrow={`Your collection · ${count}`} title={list.name}
        sub={list.note || undefined}
        phoneAction={<IconButton label="Collection actions" onClick={() => setSheet('menu')} style={{ color: 'var(--accent)' }}><I.more size={20} /></IconButton>}
        right={
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="press" style={secondaryBtn} onClick={() => setSheet('edit')}><I.type size={15} />Rename</button>
            <button type="button" className="press" style={secondaryBtn} onClick={copy}><I.doc size={15} />{copied ? 'Copied' : 'Copy as Markdown'}</button>
          </div>
        } />
      {original && <button type="button" className="press cr-original" onClick={() => navigate(`/c/${original.id}`)}><I.book size={16} /> View public list <I.arrowRight size={14} /></button>}
      {error && <div role="alert" style={{ fontSize: 13.5, color: 'var(--tag-beautiful)', margin: '0 0 12px', padding: '10px 14px', borderRadius: 12, background: 'color-mix(in srgb, var(--tag-beautiful) 10%, transparent)' }}>{error}</div>}

      <VolumePicker reader={reader} />
      <ResultList label={list.name} collapseActions>
        {list.items.length === 0 && (
          <ListMessage title="Nothing here yet"
            sub="Add any paper or book from its row in Discover."
            action={<button type="button" className="press" style={{ ...rowPrimary, height: 40, padding: '0 18px' }} onClick={() => navigate('/discover')}><I.compass size={16} /> Browse Discover</button>} />
        )}
        {list.items.map((item, i) => {
          const archive = archiveBooks.get(item.ref);
          const au = australianEdition(item.ref);
          const d = describe(item, archive);
          const last = i === list.items.length - 1;
          const uploaded = reader.owned(item.ref, archive);
          const href = uploaded ? undefined : d.external;
          const label = busy === item.ref ? 'Opening…' : item.ref.startsWith('set:') ? 'Volumes'
            : uploaded?.label ?? d.archiveAction ?? externalAction(item.ref) ?? (!item.startAt && membership(item.ref)?.status === 'reading' ? 'Continue' : 'Read');
          return (
            <Row key={item.ref}
              title={item.startAt ? `${item.startAt} · ${item.title}` : item.title}
              thumb={d.lib || item.ref.startsWith('paper:mine-') ? undefined : (!d.paper || d.paper.kind === 'book') ? <BookThumb src={refCover(item.ref, d.paper)} /> : undefined}
              meta={busy === item.ref ? 'Opening…' : d.meta}
              onOpen={() => open(item, archive)}
              sheet={[
                { actions: [{ label, icon: <I.book size={18} />, onSelect: () => open(item, archive), href, external: !!href }] },
                { actions: [
                  ...(d.download ? [d.download] : []),
                  ...(au ? [{ label: 'Free ' + au.label + ' · Project Gutenberg Australia', icon: <DownloadGlyph />, href: au.url, external: true }] : []),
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
                {au && <a href={au.url} target="_blank" rel="noreferrer" title={'Free ' + au.label + ' · Project Gutenberg Australia'}
                  className="press" style={rowSecondary}>{au.label} in Australia ↗</a>}
                <IconButton label={`Remove ${item.title} from this collection`} onClick={() => remove(item, i)} style={{ width: 34, height: 34, color: 'var(--ink-3)' }}>
                  <I.trash size={16} />
                </IconButton>
              </>}
              primary={href
                ? <a href={href} target="_blank" rel="noreferrer" className="press gk-keep gk-primary" style={rowPrimary}>
                  {label} ↗
                </a>
                : <button type="button" onClick={() => open(item, archive)} disabled={busy !== null} className="press gk-keep gk-primary" style={{ ...rowPrimary, minWidth: 84 }}>
                  <I.book size={14} /> {label}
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
              onClick={async () => { await deleteList(id); navigate('/library', { replace: true }); }}>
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
