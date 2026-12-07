/**
 * Which dictionaries a look-up uses, and in what order: a ticked list (unticking keeps the row until the list is
 * closed, so a slip can be undone) and a menu to add another. Settings shows it with up and down buttons; the
 * look-up card shows a compact copy. Both write the same preference (lib/dictionaries.ts).
 */
import { useState, type CSSProperties } from 'react';
import { I } from './icons';
import { DICT_LANGUAGES, DICT_SOURCES, dictSource, moveDict, toggleDict, useDicts, type DictSource } from '../lib/dictionaries';

const NAMES = new Map(DICT_LANGUAGES.map(([c, n]) => [c, n]));

/** What each source gives, in plain words. */
export function dictNote(s: DictSource): string {
  if (s.kind === 'wordnet') return 'English words, from Grove';
  if (s.kind === 'wikipedia') return `Articles in ${NAMES.get(s.lang)}`;
  return s.lang === 'en' ? 'Words in many languages, explained in English' : `Explained in ${NAMES.get(s.lang)} (${s.native})`;
}

export function DictionaryPicker({ variant }: { variant: 'settings' | 'card' }) {
  const on = useDicts();
  const [kept, setKept] = useState<string[]>([]);
  const shown = [...on, ...kept.filter((id) => !on.includes(id))];
  const rest = DICT_SOURCES.filter((s) => !shown.includes(s.id));
  const card = variant === 'card';

  const tick = (id: string, value: boolean) => {
    if (!value) setKept((k) => (k.includes(id) ? k : [...k, id]));
    toggleDict(id, value);
  };

  return (
    <div>
      <div role="group" aria-label="Dictionaries in use" style={card ? { display: 'grid', gap: 2 } : { display: 'grid', padding: 4, borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--line)' }}>
        {shown.map((id, i) => {
          const s = dictSource(id)!;
          const checked = on.includes(id);
          const pos = on.indexOf(id);
          return (
            <div key={id} style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: card ? 34 : 44, padding: card ? 0 : '5px 6px 5px 10px', borderTop: !card && i > 0 ? '1px solid var(--line)' : 'none' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 0, cursor: 'pointer' }}>
                <input type="checkbox" checked={checked} onChange={(e) => tick(id, e.target.checked)} style={{ width: 16, height: 16, margin: 0, flex: 'none', accentColor: 'var(--accent)' }} />
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: 'block', fontSize: card ? 13 : 14, fontWeight: 500, color: checked ? 'var(--ink)' : 'var(--ink-3)' }}>{s.label}</span>
                  {!card && <span style={{ display: 'block', fontSize: 12.5, color: 'var(--ink-3)', marginTop: 1 }}>{dictNote(s)}</span>}
                </span>
              </label>
              {!card && checked && (
                <span style={{ display: 'inline-flex', gap: 2, flex: 'none' }}>
                  <button aria-label={`Move ${s.label} up`} disabled={pos === 0} onClick={() => moveDict(id, -1)} style={{ ...moveBtn, opacity: pos === 0 ? 0.35 : 1 }}>
                    <I.chevronDown size={15} style={{ transform: 'rotate(180deg)' }} />
                  </button>
                  <button aria-label={`Move ${s.label} down`} disabled={pos === on.length - 1} onClick={() => moveDict(id, 1)} style={{ ...moveBtn, opacity: pos === on.length - 1 ? 0.35 : 1 }}>
                    <I.chevronDown size={15} />
                  </button>
                </span>
              )}
            </div>
          );
        })}
        {shown.length === 0 && <div style={{ fontSize: 13, color: 'var(--ink-3)', padding: card ? '6px 0' : '10px' }}>No dictionaries. Add one below.</div>}
      </div>
      {rest.length > 0 && (
        <select
          className="dict-add"
          aria-label="Add a dictionary"
          value=""
          onChange={(e) => { if (e.target.value) tick(e.target.value, true); }}
          style={{ marginTop: card ? 6 : 10, width: card ? '100%' : 'auto', maxWidth: '100%', minHeight: card ? 36 : 40, padding: '0 10px', borderRadius: card ? 9 : 10, border: '1px solid var(--line-2)', background: card ? 'var(--surface)' : 'var(--page)', color: 'var(--ink-2)', fontSize: 13 }}
        >
          <option value="">Add a dictionary…</option>
          <optgroup label="Dictionaries">
            {rest.filter((s) => s.kind !== 'wikipedia').map((s) => <option key={s.id} value={s.id}>{s.label}{s.kind === 'wiktionary' && s.lang !== 'en' ? ` (${s.native})` : ''}</option>)}
          </optgroup>
          <optgroup label="Wikipedia">
            {rest.filter((s) => s.kind === 'wikipedia').map((s) => <option key={s.id} value={s.id}>{s.label}{s.lang !== 'en' ? ` (${s.native})` : ''}</option>)}
          </optgroup>
        </select>
      )}
    </div>
  );
}

const moveBtn: CSSProperties = { width: 34, height: 34, borderRadius: 8, border: 'none', background: 'transparent', color: 'var(--ink-2)', display: 'grid', placeItems: 'center' };
