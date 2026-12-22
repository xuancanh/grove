/**
 * The text view's paragraph translations: each paragraph is translated as it comes near the screen, a few at a time,
 * so a long paper costs only what is read. The first failure stops the rest until the reader tries again.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { TranslateError, hasWords, translate, useTranslatePrefs } from '../../lib/translate';

export type Slot = { text?: string; error?: TranslateError };
const AT_ONCE = 3;

/**
 * Translates the element before each `[data-tr]` slot inside `root`. `content` changes when paragraphs were added;
 * `before` runs just before translations change the height of the text (the reader's place is noted).
 */
export function useInText({ on, title, root, content, before }: {
  on: boolean; title?: string; root: React.RefObject<HTMLElement | null>; content: unknown; before: () => void;
}) {
  const { to, engine } = useTranslatePrefs();
  const [tries, setTries] = useState(0);
  const run = `${to}|${engine}`;
  const [state, setState] = useState<{ run: string; slots: Map<string, Slot> }>({ run, slots: new Map() });
  const note = useRef(before);
  useEffect(() => { note.current = before; });
  const queue = useRef<{ asked: Set<string>; add: (key: string, text: string) => void; go: () => void } | null>(null);

  // One queue for as long as the language and translator stay the same: pages arriving must not cut requests short.
  useEffect(() => {
    if (!on) return;
    const stop = new AbortController();
    const waiting: { key: string; text: string }[] = [];
    let busy = 0, failed = false;
    const put = (key: string, slot: Slot) => {
      note.current();
      setState((s) => ({ run, slots: new Map(s.run === run ? s.slots : []).set(key, slot) }));
    };
    const go = () => {
      while (busy < AT_ONCE && waiting.length && !failed && !stop.signal.aborted) {
        const { key, text } = waiting.shift()!;
        busy++;
        translate({ text, to, engine, title, from: 'en', signal: stop.signal }).then(
          (t) => { if (!stop.signal.aborted) put(key, { text: t.text }); },
          (error: TranslateError) => {
            // (A paragraph already in the reader's language needs nothing.)
            if (stop.signal.aborted || error.problem === 'same') return;
            if (!failed) { failed = true; put(key, { error }); }
          },
        ).finally(() => { busy--; go(); });
      }
    };
    queue.current = { asked: new Set(), go, add: (key, text) => { waiting.push({ key, text }); } };
    return () => { stop.abort(); queue.current = null; };
  }, [on, run, to, engine, title, tries]);

  useEffect(() => {
    const el = root.current;
    if (!on || !el) return;
    const io = new IntersectionObserver((entries) => {
      const q = queue.current;
      if (!q) return;
      for (const e of entries) {
        const slot = e.target as HTMLElement, key = slot.dataset.tr!;
        if (!e.isIntersecting) continue;
        io.unobserve(slot);
        const text = slot.previousElementSibling?.textContent ?? '';
        if (q.asked.has(key) || !hasWords(text)) continue;
        q.asked.add(key);
        q.add(key, text);
      }
      q.go();
      // (Measured from the scrolling box: a margin on the window does not reach past it.)
    }, { root: el.closest('.paper-scroller'), rootMargin: '10% 0px 70% 0px' });
    el.querySelectorAll('[data-tr]').forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, [on, run, tries, content, title, root]);

  const retry = useCallback(() => {
    setState((s) => ({ ...s, slots: new Map([...s.slots].filter(([, v]) => !v.error)) }));
    setTries((n) => n + 1);
  }, []);
  return { to, slots: on && state.run === run ? state.slots : null, retry };
}
