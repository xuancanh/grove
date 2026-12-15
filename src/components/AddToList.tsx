/**
 * "Add to collection": your collections with a tick for each one that holds the item, plus a field to start a new
 * collection with it. A small menu under the button on larger screens, a bottom sheet on phones.
 */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { I } from './icons';
import { KitStyle, Sheet, useIsPhone } from './CollectionKit';
import { allLists, createList, onPapersChange, setInList, type ListItem, type ReadingList } from '../lib/papers/store';

export function useLists(enabled = true) {
  const [lists, setLists] = useState<ReadingList[] | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const load = () => allLists().then(setLists);
    load();
    return onPapersChange(load);
  }, [enabled]);
  return lists;
}

/** The list of collections with checkboxes and a "new collection" field; used in the menu, the sheet and row sheets. */
export function CollectPanel({ item }: { item: Omit<ListItem, 'addedAt'> }) {
  const lists = useLists() ?? [];
  const [name, setName] = useState('');
  // A tick confirms a committed save. An optimistic tick can disappear if the page reloads during the write.
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [error, setError] = useState('');

  const toggle = async (l: ReadingList, on: boolean) => {
    setError('');
    setPending((p) => ({ ...p, [l.id]: true }));
    try {
      await setInList(l.id, item, on);
    } catch {
      setError('Could not save the change on this device. Try again.');
    } finally {
      setPending((p) => { const n = { ...p }; delete n[l.id]; return n; });
    }
  };
  const create = async () => {
    if (!name.trim()) return;
    const l = await createList(name.trim());
    await setInList(l.id, item, true);
    setName('');
  };

  return (
    <div className="gk-ui">
      {lists.length === 0 && (
        <div style={{ fontSize: 13.5, color: 'var(--ink-2)', padding: '2px 10px 10px', lineHeight: 1.45 }}>
          Group papers and books into your own collections.
        </div>
      )}
      <div style={{ display: 'grid', gap: 2 }}>
        {lists.map((l) => {
          const on = l.items.some((i) => i.ref === item.ref);
          return (
            <label key={l.id} className="gk-sheet-item" style={{ cursor: 'pointer' }}>
              <input type="checkbox" checked={on} disabled={pending[l.id]} onChange={(e) => toggle(l, e.target.checked)}
                style={{ width: 18, height: 18, accentColor: 'var(--accent)', margin: 0, flex: 'none' }} />
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.name}</span>
              <span style={{ fontSize: 12, color: 'var(--ink-3)' }}>{pending[l.id] ? 'Saving…' : l.items.length}</span>
            </label>
          );
        })}
      </div>
      {error && <div role="alert" style={{ padding: '6px 10px', fontSize: 13 }}>{error}</div>}
      <form onSubmit={(e) => { e.preventDefault(); create(); }}
        style={{ display: 'flex', gap: 6, marginTop: 6, borderTop: lists.length ? '1px solid var(--line)' : 'none', padding: '10px 4px 2px' }}>
        <input aria-label="New collection name" value={name} onChange={(e) => setName(e.target.value)} placeholder="New collection…"
          style={{ flex: 1, minWidth: 0, height: 38, padding: '0 11px', borderRadius: 10, border: '1px solid var(--line-2)', background: 'var(--page)', color: 'var(--ink)', fontSize: 14, outline: 'none' }} />
        <button type="submit" aria-label="Create collection" disabled={!name.trim()} className="press"
          style={{ ...trigger, height: 38, padding: '0 12px', gap: 5, background: 'var(--accent)', color: 'var(--accent-ink)', fontSize: 13, fontWeight: 600, opacity: name.trim() ? 1 : 0.5 }}>
          <I.plus size={15} />Create
        </button>
      </form>
    </div>
  );
}

export function AddToList({ item, compact, lists: shared }: {
  item: Omit<ListItem, 'addedAt'>; compact?: boolean; lists?: ReadingList[] | null;
}) {
  // A long reading list can share the page's subscription across every row.
  const local = useLists(shared === undefined);
  const lists = shared ?? local ?? [];
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const count = lists.filter((l) => l.items.some((i) => i.ref === item.ref)).length;
  const label = count ? `In ${count} of your collections` : 'Add to a collection';

  return (
    <>
      <button ref={button} type="button" aria-label={label} aria-expanded={open} aria-haspopup="dialog" title={label}
        className="press"
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        style={{ ...trigger, color: count ? 'var(--accent)' : 'var(--ink-2)', padding: compact ? 0 : '0 10px', width: compact ? 34 : 'auto' }}>
        {count ? <FolderTick /> : <I.folderPlus size={17} />}
        {!compact && <span style={{ fontSize: 12.5, fontWeight: 600 }}>{count ? `In ${count}` : 'Collect'}</span>}
      </button>
      {phone
        ? <Sheet open={open} onClose={() => setOpen(false)} title="Add to a collection"><CollectPanel item={item} /></Sheet>
        : open && <Popover anchor={button} onClose={() => setOpen(false)}><CollectPanel item={item} /></Popover>}
    </>
  );
}

/** A folder with a tick: the item is in at least one collection. */
function FolderTick() {
  return (
    <svg width={17} height={17} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M4 7a2 2 0 0 1 2-2h3.2l2 2H18a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" fill="color-mix(in srgb, currentColor 16%, transparent)" />
      <path d="M9.5 12.5l2 2 3.5-3.5" />
    </svg>
  );
}

/**
 * A menu pinned under (or above) its button, drawn in the themed root so a list card's `overflow: hidden` cannot
 * clip it. Scrolling the button away or resizing closes it; Escape and clicks outside close it.
 */
function Popover({ anchor, onClose, children }: { anchor: RefObject<HTMLButtonElement | null>; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<CSSProperties>({ visibility: 'hidden' });
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });

  useLayoutEffect(() => {
    const a = anchor.current?.getBoundingClientRect();
    const h = box.current?.offsetHeight ?? 260;
    if (!a) return;
    const below = a.bottom + 6 + h < window.innerHeight - 8;
    setPos({
      left: Math.max(8, Math.min(a.right - 280, window.innerWidth - 288)),
      top: below ? a.bottom + 6 : Math.max(8, a.top - 6 - h),
    });
  }, [anchor]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const outside = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node) && !anchor.current?.contains(e.target as Node)) close.current();
    };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { close.current(); before?.focus(); } };
    // Scrolling the page closes the menu once its button has really moved away; the small scroll a click can
    // cause (bringing the button into view, a late layout shift) leaves it open.
    const startTop = anchor.current?.getBoundingClientRect().top ?? 0;
    const onScroll = (e: Event) => {
      if (box.current?.contains(e.target as Node)) return;
      const top = anchor.current?.getBoundingClientRect().top ?? startTop;
      if (Math.abs(top - startTop) > 48) close.current();
    };
    window.addEventListener('pointerdown', outside);
    window.addEventListener('keydown', esc);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close.current);
    const t = window.setTimeout(() => box.current?.querySelector<HTMLElement>('input')?.focus({ preventScroll: true }), 20);
    return () => {
      window.removeEventListener('pointerdown', outside); window.removeEventListener('keydown', esc);
      window.removeEventListener('scroll', onScroll, true); window.removeEventListener('resize', close.current);
      window.clearTimeout(t);
    };
  }, [anchor]);

  const host = (document.querySelector('.grove-root') as HTMLElement | null) ?? document.body;
  return createPortal(
    <div ref={box} role="dialog" aria-label="Your collections" onClick={(e) => e.stopPropagation()} style={{ ...menu, ...pos }}>
      <KitStyle />
      <div className="eyebrow" style={{ fontSize: 10, padding: '4px 10px 6px' }}>Your collections</div>
      <div className="grove-scroll" style={{ maxHeight: 260, overflow: 'auto' }}>{children}</div>
    </div>,
    host,
  );
}

const trigger: CSSProperties = {
  height: 34, borderRadius: 10, border: 'none', background: 'transparent', display: 'inline-flex', alignItems: 'center',
  justifyContent: 'center', gap: 5, cursor: 'pointer', flex: 'none',
};
const menu: CSSProperties = {
  position: 'fixed', zIndex: 110, width: 280, background: 'var(--surface)', color: 'var(--ink)',
  border: '1px solid var(--line-2)', borderRadius: 14, boxShadow: '0 16px 40px -14px rgba(0,0,0,0.45)', padding: 6,
  animation: 'groveScaleIn .14s both',
};
