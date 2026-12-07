/**
 * The readers' side-panel tabs (paper reader and article reader): plain labels with a line under the current one.
 * The Highlights count sits after its label in a quieter colour. Scrolls sideways if a narrow panel cannot fit them.
 */
export function PanelTabs<T extends string>({ tabs, current, onTab }: { tabs: [T, string, number?][]; current: T; onTab: (t: T) => void }) {
  return (
    <div role="tablist" aria-label="Side panel" className="pr-tabs" style={{ display: 'flex', flex: 1, minWidth: 0, gap: 0, overflowX: 'auto', scrollbarWidth: 'none' }}>
      {tabs.map(([t, label, n]) => {
        const on = current === t;
        return (
          <button key={t} role="tab" aria-selected={on} onClick={() => onTab(t)}
            style={{ flex: 'none', display: 'inline-flex', alignItems: 'center', gap: 4, height: 42, padding: '0 6px', border: 'none', borderRadius: 0, background: 'none',
              borderBottom: `2px solid ${on ? 'var(--ink)' : 'transparent'}`, marginBottom: -1,
              fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap', color: on ? 'var(--ink)' : 'var(--ink-3)' }}>
            {label}{n ? <span style={{ fontWeight: 400, color: 'var(--ink-3)', fontVariantNumeric: 'tabular-nums' }}>{n}</span> : null}
          </button>
        );
      })}
    </div>
  );
}
