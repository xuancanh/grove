import { startTransition, useLayoutEffect, useOptimistic, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { availabilityFilters, curated, featured, filters, findCollections, formats, sources, topics, type PublicCollection } from '../../lib/curated';
import { saveCollectionCopy, type ReadingList } from '../../lib/papers/store';
import { entryFilter, openFiles } from '../../lib/curated/links';
import { ListMessage, SearchBar, SelectField, UndoBar, useIsPhone } from '../CollectionKit';
import { I } from '../icons';
import { FeaturePanel } from './CollectionArt';
import { CollectionCard } from './CollectionCard';

const PAPERS_KEY = 'grove.discover.papers';
/** Whether Discover shows the paper lists: remembered on this device, shown until the reader hides them. */
function usePapersShown() {
  const [shown, setShown] = useState(() => { try { return localStorage.getItem(PAPERS_KEY) !== 'hidden'; } catch { return true; } });
  const set = (on: boolean) => {
    setShown(on);
    try { if (on) localStorage.removeItem(PAPERS_KEY); else localStorage.setItem(PAPERS_KEY, 'hidden'); } catch { /* private browsing: it lasts until the page closes */ }
  };
  return [shown, set] as const;
}
const isPaperList = (c: PublicCollection) => c.format === 'Papers';

function Spotlight({ papers }: { papers: boolean }) {
  const [params, setParams] = useSearchParams();
  const items = papers ? featured : featured.filter((c) => !isPaperList(c));
  const slide = Math.max(0, items.findIndex((c) => c.id === params.get('feature')));
  const item = items[slide];
  const switchTo = (offset: number) => {
    const next = (slide + offset + items.length) % items.length;
    const search = new URLSearchParams(params);
    if (next) search.set('feature', items[next].id);
    else search.delete('feature');
    setParams(search, { replace: true });
  };
  return (
    <FeaturePanel collection={item} featured>
      <div aria-live="polite" aria-atomic="true">
        <div className="cr-kicker"><I.star size={14} /> {item.credit} <span>·</span> {item.series.split(' · ')[0]}</div>
        <h2>{item.title}</h2>
        <p>{item.scope}</p>
      </div>
      <div className="cr-actions">
        <Link className="cr-feature-action press" state={{ discover: params.toString() }} to={`/c/${item.id}`}>Explore list <I.arrowRight size={16} /></Link>
        <div className="cr-slide-controls">
          <button type="button" className="press" aria-label="Previous featured collection" onClick={() => switchTo(-1)}><I.back size={16} /></button>
          <span className="cr-dots" aria-hidden>{items.map((f, i) => <span key={f.id} data-active={i === slide} />)}</span>
          <button type="button" className="press" aria-label="Next featured collection" onClick={() => switchTo(1)}><I.chevron size={16} /></button>
        </div>
      </div>
    </FeaturePanel>
  );
}

const PAGE = 12;
export function CuratedReading({ lists }: { lists: ReadingList[] | null }) {
  const navigate = useNavigate();
  const phone = useIsPhone();
  const { state } = useLocation();
  const returnTo: string | undefined = state?.returnTo;
  useLayoutEffect(() => {
    const card = returnTo && document.getElementById(`collection-${returnTo}`);
    if (card) {
      card.scrollIntoView({ block: 'center' });
      card.querySelector('a')?.focus({ preventScroll: true });
    }
  }, [returnTo]);
  const [routeParams, setParams] = useSearchParams();
  // Keep controlled inputs current while the router is still rendering the previous URL change.
  const [params, showParams] = useOptimistic(routeParams);
  const update = (next: URLSearchParams) => startTransition(() => {
    showParams(next);
    setParams(next, { replace: true });
  });
  const query = params.get('q') ?? '';
  const topic = topics.find((t) => t === params.get('topic')) ?? '';
  const source = sources.find((s) => s === params.get('source')) ?? '';
  const filter = filters.find((f) => f === params.get('filter')) ?? '';
  const limit = Math.min(curated.length, Math.max(PAGE, Math.floor(Number(params.get('limit'))) || PAGE));
  // On a phone the topics scroll sideways: bring the chosen one into view, also when it came from a link.
  const topicRow = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const row = topicRow.current;
    const chosen = row?.querySelector<HTMLElement>('[aria-pressed=true]');
    if (!row || !chosen) return;
    // Observed rather than done once: the chips change width when the interface font arrives.
    const sizes = new ResizeObserver(() => { row.scrollLeft = chosen.offsetLeft - row.offsetLeft - (row.clientWidth - chosen.offsetWidth) / 2; });
    sizes.observe(chosen);
    return () => sizes.disconnect();
  }, [topic]);
  const [saved, setSaved] = useState<ReadingList | null>(null);
  const [error, setError] = useState('');
  const filtered = !!(query.trim() || topic || source || filter);
  const matches = filtered ? findCollections(query, topic, source, filter) : curated;
  const paperLists = matches.filter(isPaperList), bookLists = matches.filter((c) => !isPaperList(c));
  const [papersShown, showPapers] = usePapersShown();
  // Asking for papers by name shows them whatever the switch says.
  const few = phone ? 3 : 6;
  const asked = filter === 'Papers';
  const papersOpen = papersShown || asked;
  const allPapers = filtered || params.get('papers') === 'all';
  const set = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== 'limit' && key !== 'papers') { next.delete('limit'); next.delete('papers'); }
    update(next);
  };
  const save = async (c: PublicCollection, copy?: ReadingList) => {
    if (copy) { navigate(`/c/${copy.id}`); return; }
    try {
      setError('');
      setSaved(await saveCollectionCopy(c));
    } catch { setError('Could not save a copy. Check the space available on this device.'); }
  };
  const grid = (items: PublicCollection[]): ReactNode => (
    <div className="cr-grid">
      {items.map((c) => {
        const copy = lists?.find((l) => l.sourceId === c.id);
        return <CollectionCard key={c.id} query={query} availability={entryFilter(filter)} collection={c}
          saved={!!copy} onSave={() => save(c, copy)} />;
      })}
    </div>
  );
  const listCount = (n: number) => `${n} ${n === 1 ? 'list' : 'lists'}`;
  return (
    <div className="cr-wrap">
      <section aria-label="Reading lists">
        <div className="cr-search">
            <SearchBar label="Search curated reading" placeholder="Search lists, books, authors…" value={query} onChange={(v) => set('q', v)} />
            <SelectField label="Source" value={source} onChange={(v) => set('source', v)}>
              <option value="">{phone ? 'Source' : 'All sources'}</option>
              {sources.map((s) => <option key={s}>{s}</option>)}
            </SelectField>
            <SelectField label="Format or availability" value={filter} onChange={(v) => set('filter', v)}>
              <option value="">{phone ? 'Filter' : 'All formats'}</option>
              <optgroup label="Format">{formats.map((f) => <option key={f}>{f}</option>)}</optgroup>
              <optgroup label="Availability">{availabilityFilters.map((f) => <option key={f}>{f}</option>)}</optgroup>
            </SelectField>
        </div>
        <div ref={topicRow} className="cr-topics" role="group" aria-label="Topic">
          {['', ...topics].map((t) => (
            <button key={t} type="button" aria-pressed={topic === t} onClick={() => set('topic', t)}>{t || 'All topics'}</button>
          ))}
        </div>
        {filter === openFiles && <p className="cr-filter-note">
          Includes free files and ebooks sold without DRM. Canadian editions are marked separately.
        </p>}
        {!filtered && <Spotlight papers={papersShown} />}
        {filtered && <div className="cr-browse cr-found">
          <span aria-live="polite">{listCount(matches.length)} found</span>
          <div className="cr-clear"><button type="button" onClick={() => update(new URLSearchParams())}><I.close size={14} /> Clear filters</button></div>
        </div>}
        {error && <div role="alert" className="cr-error">{error}</div>}
        {matches.length === 0 && (
          <ListMessage title="No collections found" sub="Try another title or author, or look in the full libraries."
            action={<Link className="cr-text-link" to="/libraries">See the free libraries <I.arrowRight size={15} /></Link>} />
        )}

        {paperLists.length > 0 && <section aria-labelledby="cr-papers" className="cr-papers" data-open={papersOpen}>
          <div className="cr-browse">
            <h2 id="cr-papers">Paper lists</h2>
            <span className="cr-total">{listCount(paperLists.length)}</span>
            {!asked && <button type="button" className="cr-toggle press" aria-expanded={papersOpen} aria-controls="cr-paper-lists" onClick={() => showPapers(!papersShown)}>
              {papersOpen ? <I.eyeOff size={16} /> : <I.eye size={16} />} {papersOpen ? 'Hide' : 'Show'}<span className="cr-toggle-what"> papers</span>
            </button>}
          </div>
          <div id="cr-paper-lists" hidden={!papersOpen}>
            {papersOpen && <>
              {grid(allPapers ? paperLists : paperLists.slice(0, few))}
              <div className="cr-papers-foot">
                {!allPapers && paperLists.length > few && <button type="button" className="press" onClick={() => set('papers', 'all')}>Show all {paperLists.length} paper lists <I.chevronDown size={15} /></button>}
                <Link className="cr-text-link" to="/c/papers">Browse every paper by subject <I.arrowRight size={15} /></Link>
              </div>
            </>}
          </div>
        </section>}

        {bookLists.length > 0 && <section aria-labelledby="cr-books">
          <div className="cr-browse">
            <h2 id="cr-books">Book lists</h2>
            <span className="cr-total">{listCount(bookLists.length)}</span>
          </div>
          {grid(bookLists.slice(0, limit))}
          <div className="cr-load">
            <span aria-live="polite">Showing {Math.min(bookLists.length, limit)} of {bookLists.length}</span>
            {limit < bookLists.length && <button type="button" className="press" onClick={() => set('limit', String(limit + PAGE))}>Show more collections <I.chevronDown size={15} /></button>}
          </div>
        </section>}
      </section>
      {saved && <UndoBar key={saved.id} message="Saved to your collections" action="View copy" onAction={() => navigate(`/c/${saved.id}`)} onDismiss={() => setSaved(null)} />}
    </div>
  );
}
