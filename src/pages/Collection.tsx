/**
 * /c/:id — one collection. Curated catalog collections reuse the papers list, the classics open the Gutenberg
 * search, and your own collections get this page: rename, describe, reorder, read, download or share as Markdown.
 */
import { useEffect, useState, type CSSProperties } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { BookThumb, I } from '../components/icons';
import { refCover } from '../lib/books/covers';
import { ScreenHead, card, fieldStyle, linkBtn, secondaryBtn, wrap } from '../components/ui';
import { builtInById } from '../lib/collections';
import { citeLine, paperById } from '../lib/papers/catalog';
import { deleteList, getList, moveInList, onPapersChange, setInList, updateList, type ReadingList } from '../lib/papers/store';
import { epubUrl, gutenbergPage, openInGrove, type PgBook } from '../lib/books/gutenberg';
import { useStore } from '../lib/store';
import Papers from './Papers';
import Classics from './Classics';
import StandardEbooks from './StandardEbooks';
import OpenLibrary from './OpenLibrary';
import { openSeInGrove, sePage } from '../lib/books/standard';
import { isOpenId, openPdfUrl } from '../lib/books/open';

export default function CollectionRoute() {
  const { id = '' } = useParams();
  const built = builtInById(id);
  if (built?.kind === 'catalog') return <Papers key={id} fixed={built.collection} />;
  if (built?.kind === 'gutenberg') return <Classics />;
  if (built?.kind === 'standard') return <StandardEbooks />;
  if (built?.kind === 'open') return <OpenLibrary />;
  return <MyCollection key={id} id={id} />;
}

function MyCollection({ id }: { id: string }) {
  const navigate = useNavigate();
  const { refreshLibrary } = useStore();
  const [list, setList] = useState<ReadingList | null | undefined>(undefined);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const load = () => getList(id).then((l) => setList(l ?? null));
    load();
    return onPapersChange(load);
  }, [id]);

  if (list === undefined) return null;
  if (list === null) return <Navigate to="/discover" replace />;

  const markdown = () => [
    `# ${list.name}`, list.note ? `\n${list.note}\n` : '',
    ...list.items.map((i) => {
      if (i.ref.startsWith('paper:')) {
        const p = paperById(i.ref.slice(6));
        return `- **${i.title}**${p ? ` (${citeLine(p)})` : ''}${p?.landing ? ` ${p.landing}` : ''}`;
      }
      if (i.ref.startsWith('se:')) return `- **${i.title}**${i.by ? `, ${i.by}` : ''} ${sePage(i.ref.slice(3))}`;
      return `- **${i.title}**${i.by ? `, ${i.by}` : ''} ${gutenbergPage(+i.ref.slice(3))}`;
    }),
  ].join('\n');

  const open = async (ref: string, title: string, by?: string) => {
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

  return (
    <div className="grove-enter" style={{ ...wrap, maxWidth: 1000, paddingTop: 'clamp(22px, 4vw, 40px)' }}>
      <button onClick={() => navigate('/discover')} style={back}><I.back size={15} />Discover</button>
      {editing ? (
        <form onSubmit={(e) => { e.preventDefault(); setEditing(false); }} style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 24 }}>
          <input aria-label="Collection name" autoFocus defaultValue={list.name} onBlur={(e) => updateList(id, { name: e.target.value.trim() || list.name })}
            style={{ ...fieldStyle, fontFamily: 'var(--read)', fontSize: 24, padding: '6px 10px' }} />
          <textarea aria-label="Description" defaultValue={list.note} rows={2} placeholder="What this collection is for…"
            onBlur={(e) => updateList(id, { note: e.target.value })} style={{ ...fieldStyle, fontSize: 14, resize: 'vertical' }} />
          <button type="submit" style={{ ...secondaryBtn, alignSelf: 'flex-start' }}>Done</button>
        </form>
      ) : (
        <ScreenHead eyebrow={`Your collection · ${list.items.length} ${list.items.length === 1 ? 'item' : 'items'}`} title={list.name} sub={list.note || undefined}
          right={
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button style={secondaryBtn} onClick={() => setEditing(true)}>Rename</button>
              <button style={secondaryBtn} onClick={async () => { try { await navigator.clipboard.writeText(markdown()); setCopied(true); setTimeout(() => setCopied(false), 1600); } catch { /* blocked */ } }}>
                <I.doc size={15} />{copied ? 'Copied' : 'Copy as Markdown'}
              </button>
            </div>
          } />
      )}
      {error && <div role="alert" style={{ fontSize: 13.5, color: 'var(--tag-beautiful)', marginBottom: 12 }}>{error}</div>}

      <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
        {list.items.length === 0 && (
          <div style={{ padding: '32px 20px', textAlign: 'center', color: 'var(--ink-2)', fontSize: 14, lineHeight: 1.6 }}>
            Nothing here yet. Open any collection in <a href="/discover" onClick={(e) => { e.preventDefault(); navigate('/discover'); }} style={{ color: 'var(--accent)' }}>Discover</a> and
            use <b>Collect</b> on a paper or book to add it.
          </div>
        )}
        {list.items.map((item, i) => {
          const paper = item.ref.startsWith('paper:') ? paperById(item.ref.slice(6)) : undefined;
          const pg = item.ref.startsWith('pg:') ? +item.ref.slice(3) : null;
          return (
            <div key={item.ref} className="row-hover paper-row" style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px', borderTop: i ? '1px solid var(--line)' : 'none' }}>
              <div style={{ display: 'flex', flexDirection: 'column', flex: 'none' }}>
                <button aria-label="Move up" disabled={i === 0} onClick={() => moveInList(id, item.ref, -1)} style={{ ...tiny, opacity: i === 0 ? 0.3 : 1 }}><I.chevron size={12} style={{ transform: 'rotate(-90deg)' }} /></button>
                <button aria-label="Move down" disabled={i === list.items.length - 1} onClick={() => moveInList(id, item.ref, 1)} style={{ ...tiny, opacity: i === list.items.length - 1 ? 0.3 : 1 }}><I.chevronDown size={12} /></button>
              </div>
              {(!paper || paper.kind === 'book') && <BookThumb src={refCover(item.ref, paper)} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontFamily: 'var(--read)', fontSize: 16, lineHeight: 1.3 }}>{item.title}</div>
                <div style={{ fontSize: 12.5, color: 'var(--ink-3)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {paper ? `${paper.kind === 'book' ? 'Book' : 'Paper'} · ${citeLine(paper)}`
                    : isOpenId(item.ref.slice(6)) ? `Open book · ${item.by ?? ''}`
                    : item.ref.startsWith('se:') ? `Standard Ebooks · ${item.by ?? ''}` : `Classic · ${item.by ?? ''}`}
                </div>
              </div>
              <div className="grove-browse-meta" style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 'none' }}>
                {paper?.pdfSource && <a href={`/api/papers/${paper.id}/pdf?download=1`} download style={dl}>PDF</a>}
                {!paper && item.ref.startsWith('paper:') && isOpenId(item.ref.slice(6)) && <a href={openPdfUrl(item.ref.slice(6), true)} download style={dl}>PDF</a>}
                {item.ref.startsWith('se:') && <a href={sePage(item.ref.slice(3))} target="_blank" rel="noreferrer" style={dl}>Download ↗</a>}
                {pg !== null && <a href={epubUrl(pg)} download style={dl}>EPUB</a>}
                <button style={{ ...linkBtn, color: 'var(--ink-3)', fontSize: 12.5 }} onClick={() => setInList(id, item, false)}>Remove</button>
                <button onClick={() => open(item.ref, item.title, item.by)} disabled={busy !== null}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 9, border: 'none', background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 13, fontWeight: 600 }}>
                  <I.book size={14} /> {busy === item.ref ? 'Opening…' : 'Read'}
                </button>
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ marginTop: 22 }}>
        <button style={{ ...linkBtn, color: 'var(--ink-3)', fontSize: 13 }} onClick={async () => { await deleteList(id); navigate('/discover'); }}>
          <I.trash size={14} />Delete this collection
        </button>
      </div>
    </div>
  );
}

const back: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 4, border: 'none', background: 'none', color: 'var(--ink-3)', fontSize: 13, padding: 0, marginBottom: 10, cursor: 'pointer' };
const dl: CSSProperties = { fontSize: 11.5, fontWeight: 600, color: 'var(--ink-2)', textDecoration: 'none', padding: '4px 7px', borderRadius: 7, border: '1px solid var(--line-2)' };
const tiny: CSSProperties = { width: 20, height: 16, border: 'none', background: 'none', color: 'var(--ink-3)', padding: 0, display: 'grid', placeItems: 'center', cursor: 'pointer' };
