/**
 * "Add to collection": a small menu listing your collections with a tick for each one that holds the item, plus a
 * field to start a new collection with it.
 */
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { I } from './icons';
import { fieldStyle } from './ui';
import { allLists, createList, onPapersChange, setInList, type ListItem, type ReadingList } from '../lib/papers/store';

export function useLists() {
  const [lists, setLists] = useState<ReadingList[]>([]);
  useEffect(() => {
    const load = () => allLists().then(setLists);
    load();
    return onPapersChange(load);
  }, []);
  return lists;
}

export function AddToList({ item, compact }: { item: Omit<ListItem, 'addedAt'>; compact?: boolean }) {
  const lists = useLists();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const count = lists.filter((l) => l.items.some((i) => i.ref === item.ref)).length;

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', esc);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', esc); };
  }, [open]);

  const create = async () => {
    if (!name.trim()) return;
    const l = await createList(name);
    await setInList(l.id, item, true);
    setName('');
  };

  return (
    <div ref={box} style={{ position: 'relative', flex: 'none' }}>
      <button aria-label="Add to a collection" aria-expanded={open} title={count ? `In ${count} of your collections` : 'Add to a collection'}
        onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }}
        style={{ ...trigger, color: count ? 'var(--accent)' : 'var(--ink-2)', padding: compact ? 0 : '0 10px', width: compact ? 32 : 'auto' }}>
        <I.folderPlus size={16} />{!compact && <span style={{ fontSize: 12.5, fontWeight: 600 }}>{count ? `In ${count}` : 'Collect'}</span>}
      </button>
      {open && (
        <div role="dialog" aria-label="Your collections" onClick={(e) => e.stopPropagation()} style={menu}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: 'var(--ink-3)', padding: '4px 6px 6px' }}>Your collections</div>
          {lists.length === 0 && <div style={{ fontSize: 13, color: 'var(--ink-2)', padding: '2px 6px 8px', lineHeight: 1.45 }}>Group papers and books into your own collections. They stay on this device.</div>}
          <div style={{ maxHeight: 220, overflow: 'auto' }}>
            {lists.map((l) => {
              const on = l.items.some((i) => i.ref === item.ref);
              return (
                <label key={l.id} className="row-hover" style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '7px 6px', borderRadius: 8, fontSize: 13.5, cursor: 'pointer' }}>
                  <input type="checkbox" checked={on} onChange={(e) => setInList(l.id, item, e.target.checked)} />
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.name}</span>
                  <span style={{ fontSize: 11.5, color: 'var(--ink-3)' }}>{l.items.length}</span>
                </label>
              );
            })}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); create(); }} style={{ display: 'flex', gap: 6, marginTop: 6, borderTop: '1px solid var(--line)', paddingTop: 8 }}>
            <input aria-label="New collection name" value={name} onChange={(e) => setName(e.target.value)} placeholder="New collection…"
              style={{ ...fieldStyle, padding: '6px 8px', fontSize: 13 }} />
            <button type="submit" aria-label="Create collection" disabled={!name.trim()} style={{ ...trigger, width: 32, padding: 0, background: 'var(--accent)', color: 'var(--accent-ink)', opacity: name.trim() ? 1 : 0.5 }}><I.plus size={15} /></button>
          </form>
        </div>
      )}
    </div>
  );
}

const trigger: CSSProperties = {
  height: 32, borderRadius: 9, border: 'none', background: 'transparent', display: 'inline-flex', alignItems: 'center',
  justifyContent: 'center', gap: 5, cursor: 'pointer',
};
const menu: CSSProperties = {
  position: 'absolute', right: 0, top: 'calc(100% + 6px)', zIndex: 60, width: 260, background: 'var(--surface)',
  border: '1px solid var(--line-2)', borderRadius: 12, boxShadow: '0 16px 40px -14px rgba(0,0,0,0.45)', padding: 8,
};
