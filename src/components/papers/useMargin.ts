/**
 * The ink and opened space of one paper: kept in memory while reading, written to the device as it changes, with
 * undo and redo. One undo takes back one thing the reader did (a stroke, a sweep of the eraser, a space opened).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { gapsFor, inkFor, onPapersChange, saveMargin, type Gap } from '../../lib/papers/store';
import type { Sketch } from '../../lib/papers/ink';

export interface Change { ink?: Record<string, Sketch | null>; gaps?: Record<string, Gap | null> }
interface Step { before: Required<Change>; after: Required<Change> }
/** new: its own undo step. merge: part of the step before it. none: not undone (typing has its own undo). */
type UndoMode = 'new' | 'merge' | 'none';

const put = <T extends { id: string }>(rows: T[], change: Record<string, T | null> | undefined): T[] => {
  if (!change) return rows;
  const out = rows.filter((r) => !(r.id in change));
  for (const row of Object.values(change)) if (row) out.push(row);
  return out;
};

export function useMargin(paperId: string | undefined) {
  const [state, setState] = useState<{ ink: Sketch[]; gaps: Gap[] }>({ ink: [], gaps: [] });
  const live = useRef(state);
  const undoStack = useRef<Step[]>([]), redoStack = useRef<Step[]>([]);
  const [can, setCan] = useState({ undo: false, redo: false });
  const saving = useRef(0);
  const [error, setError] = useState('');

  const show = useCallback((next: { ink: Sketch[]; gaps: Gap[] }) => { live.current = next; setState(next); }, []);

  useEffect(() => {
    if (!paperId) return;
    let on = true;
    undoStack.current = []; redoStack.current = [];
    const read = async () => {
      // What is on screen is newer than the database while a write is on its way.
      if (saving.current) return;
      const [ink, gaps] = await Promise.all([inkFor(paperId), gapsFor(paperId)]);
      if (on && !saving.current && JSON.stringify({ ink, gaps }) !== JSON.stringify(live.current)) show({ ink, gaps });
    };
    void read().catch(() => undefined);
    const off = onPapersChange(() => { void read().catch(() => undefined); });
    return () => { on = false; off(); };
  }, [paperId, show]);

  const write = useCallback((change: Change) => {
    show({ ink: put(live.current.ink, change.ink), gaps: put(live.current.gaps, change.gaps) });
    saving.current++;
    saveMargin(change).then(() => setError(''), () => setError('This could not be saved on your device. Your browser may be out of space or blocking storage.'))
      .finally(() => { saving.current--; });
  }, [show]);

  const apply = useCallback((change: Change, undo: UndoMode = 'new') => {
    if (undo !== 'none') {
      const before: Required<Change> = { ink: {}, gaps: {} };
      for (const id of Object.keys(change.ink ?? {})) before.ink[id] = live.current.ink.find((s) => s.id === id) ?? null;
      for (const id of Object.keys(change.gaps ?? {})) before.gaps[id] = live.current.gaps.find((s) => s.id === id) ?? null;
      const last = undoStack.current[undoStack.current.length - 1];
      if (undo === 'merge' && last) {
        last.before = { ink: { ...before.ink, ...last.before.ink }, gaps: { ...before.gaps, ...last.before.gaps } };
        last.after = { ink: { ...last.after.ink, ...change.ink }, gaps: { ...last.after.gaps, ...change.gaps } };
      } else undoStack.current = [...undoStack.current.slice(-99), { before, after: { ink: { ...change.ink }, gaps: { ...change.gaps } } }];
      redoStack.current = [];
      setCan({ undo: true, redo: false });
    }
    write(change);
  }, [write]);

  const step = useCallback((from: React.RefObject<Step[]>, to: React.RefObject<Step[]>, side: 'before' | 'after') => {
    const s = from.current.pop();
    if (!s) return;
    to.current.push(s);
    // Words typed or a name given since then are kept: undo is for drawing and space.
    const gaps = Object.fromEntries(Object.entries(s[side].gaps).map(([id, g]) => {
      const cur = live.current.gaps.find((k) => k.id === id);
      return [id, g && cur ? { ...g, note: cur.note } : g];
    }));
    const ink = Object.fromEntries(Object.entries(s[side].ink).map(([id, k]) => {
      const cur = live.current.ink.find((x) => x.id === id);
      return [id, k && cur ? { ...k, label: cur.label } : k];
    }));
    // A space taken back may hold words typed since it was opened: keep them for a redo.
    for (const [id, g] of Object.entries(gaps)) {
      const cur = live.current.gaps.find((k) => k.id === id);
      const other = s[side === 'before' ? 'after' : 'before'].gaps;
      if (!g && cur && other[id]) other[id] = { ...other[id]!, note: cur.note };
    }
    write({ ink, gaps });
    setCan({ undo: undoStack.current.length > 0, redo: redoStack.current.length > 0 });
  }, [write]);
  const undo = useCallback(() => step(undoStack, redoStack, 'before'), [step]);
  const redo = useCallback(() => step(redoStack, undoStack, 'after'), [step]);

  return useMemo(() => ({ ...state, live, apply, undo, redo, can, error }), [state, apply, undo, redo, can, error]);
}
export type Margin = ReturnType<typeof useMargin>;
