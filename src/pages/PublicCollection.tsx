import { Capacitor } from '@capacitor/core';
import { startTransition, useEffect, useLayoutEffect, useOptimistic, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useNavigationType } from 'react-router-dom';
import { AddToList, useLists } from '../components/AddToList';
import { DownloadGlyph, ListPage, SearchBar, SelectField, Sheet, UndoBar } from '../components/CollectionKit';
import { EditionCover, FeaturePanel } from '../components/curated/CollectionArt';
import { VolumePicker } from '../components/curated/VolumePicker';
import { CollectionCard } from '../components/curated/CollectionCard';
import { I } from '../components/icons';
import { fieldStyle, primaryBtn, secondaryBtn } from '../components/ui';
import { useCollectionReader } from '../hooks/useCollectionReader';
import { freeBookPage } from '../lib/books/links';
import { readingTime } from '../lib/books/standard';
import { publicListsCsv } from '../lib/curated/export';
import { accessOptions, externalAction, externalReading, goodreadsUrl, matchesAccess, openFiles } from '../lib/curated/links';
import { australianEdition, ebookDetails, ebookFor, fadedPage } from '../lib/curated/ebooks';
import { availabilityLabel, matchesPick, relatedCollections, type PublicCollection, type ReadingPick } from '../lib/curated';
import { GROVE_ORIGIN } from '../lib/library/contract';
import { paperById } from '../lib/papers/catalog';
import { saveCollectionCopy } from '../lib/papers/store';

function ShareCollection({ collection, close }: { collection: PublicCollection; close: () => void }) {
  const field = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState('');
  // Do not include a user's Discover query, reading position or private list ID in a shared address.
  const url = new URL(`/c/${collection.id}`, Capacitor.isNativePlatform() ? GROVE_ORIGIN : window.location.origin).href;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus('Link copied');
    } catch {
      field.current?.focus();
      field.current?.select();
      setStatus('Select the link and copy it manually.');
    }
  };
  const share = async () => {
    try { await navigator.share({ title: collection.title, url }); }
    catch (err) { if ((err as Error).name !== 'AbortError') setStatus('Use Copy link to share this collection.'); }
  };
  const download = () => {
    const csv = new Blob(['\uFEFF', publicListsCsv([collection])], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(csv);
    link.download = collection.id + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
  return (
    <Sheet open onClose={close} title="Share collection">
      <div className="cr-share-body">
        <h3>{collection.title}</h3>
        <p>Anyone with this link can open the public list. Your notes and edits stay private.</p>
        <input ref={field} readOnly value={url} onFocus={(e) => e.target.select()} style={fieldStyle} aria-label="Public collection link" />
        <div className="cr-actions">
          <button type="button" className="press" style={primaryBtn} onClick={copy}><I.link size={16} />Copy link</button>
          {!Capacitor.isNativePlatform() && <button type="button" className="press" style={secondaryBtn} onClick={download}><DownloadGlyph />Download CSV</button>}
          {typeof navigator.share === 'function' && <button type="button" className="press" style={secondaryBtn} onClick={share}>Share via…</button>}
        </div>
        <div role="status">{status}</div>
      </div>
    </Sheet>
  );
}

type Reader = ReturnType<typeof useCollectionReader>;
type Lists = ReturnType<typeof useLists>;

function Pick({ item, number, ranked, reader, lists, preferFile }: {
  item: ReadingPick; number: number; ranked?: boolean; reader: Reader; lists: Lists; preferFile: boolean;
}) {
  const { ref, title, by, words, startAt, goodreadsId } = item;
  const paper = ref.startsWith('paper:') ? paperById(ref.slice(6)) : undefined;
  const external = externalReading(ref);
  const uploaded = reader.owned(ref);
  const editionMeta = ebookFor(ref);
  const ebook = ebookDetails(ref);
  const canadian = fadedPage(ref);
  const australian = australianEdition(ref);
  const storeAction = externalAction(ref);
  const drmFreeBuy = storeAction === 'Buy ebook' && !editionMeta?.preorder
    && (editionMeta?.protection === 'DRM-free' || editionMeta?.protection === 'Watermarked');
  const download = preferFile && !uploaded && storeAction === 'Buy ebook' && !drmFreeBuy ? canadian : undefined;
  const pending = reader.busy === ref;
  const resume = !startAt && reader.membership(ref)?.status === 'reading';
  const action = pending ? 'Opening…' : ref.startsWith('set:') ? 'Volumes'
    : download ? 'Free in Canada'
    : uploaded?.label ?? (drmFreeBuy ? 'Buy DRM-free' : storeAction) ?? (resume ? 'Continue' : 'Read');
  const label = action + ' ' + (startAt || title);
  const page = freeBookPage(ref);
  const edition = ref.startsWith('se:') ? 'Standard Ebooks' : 'Project Gutenberg';
  return (
    <li className="cr-pick" value={number}>
      <span className="cr-number">{ranked ? '#' : ''}{number}</span>
      <EditionCover item={item} large />
      <div className="cr-book-copy">
        {item.label && <div className="cr-label">{item.label}</div>}
        <h3>{startAt || title}</h3>
        <div className="cr-by">{by}{startAt && <> · From <i>{title}</i></>}</div>
        <div className="cr-source">
          {page && <a href={page} rel="noreferrer" target="_blank">Free EPUB · {edition} <span aria-hidden>↗</span></a>}
          {canadian && (download ? <span>Faded Page · EPUB &amp; PDF</span>
            : <a href={canadian} rel="noreferrer" target="_blank">Free EPUB/PDF in Canada · Faded Page ↗</a>)}
          {australian && <a href={australian.url} rel="noreferrer" target="_blank">Free {australian.label} · Project Gutenberg Australia ↗</a>}
          {ebook && (uploaded || download ? <a href={external} rel="noreferrer" target="_blank">{ebook} ↗</a> : <span>{ebook}</span>)}
          {paper && <span>{[paper.venue, paper.year].filter(Boolean).join(' · ')}</span>}
          {paper?.landing && paper.landing !== external && <a href={paper.landing} rel="noreferrer" target="_blank">Source ↗</a>}
          {goodreadsId && <a href={goodreadsUrl(goodreadsId)} rel="noreferrer" target="_blank">Goodreads ↗</a>}
          {words && !startAt && <span>About {readingTime(words)}</span>}
        </div>
        {reader.failedRef === ref && <div className="cr-error" role="alert">{reader.error}</div>}
      </div>
      <div className="cr-pick-actions">
        {external && !uploaded
          ? <a className="press cr-read" aria-label={label} href={download ?? external} target="_blank" rel="noreferrer">{action} <span aria-hidden>↗</span></a>
          : <button type="button" className="press cr-read" aria-label={label} onClick={() => reader.open(item)} disabled={!!reader.busy}>
            {action} <I.arrowRight size={14} />
          </button>}
        <AddToList item={{ ref, title, by, startAt }} compact lists={lists} />
      </div>
    </li>
  );
}

function Entries({ collection, lists }: { collection: PublicCollection; lists: Lists }) {
  const { state, pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const reader = useCollectionReader();
  // Browser Back restores the same rows and scroll position without adding filters to shared URLs.
  const [view, showView] = useOptimistic<{ match: string; availability: string; section: string }>({
    match: state?.match ?? '',
    availability: state?.availability === openFiles && collection.downloadable === collection.picks.length ? '' : state?.availability ?? '',
    section: state?.section ?? '',
  });
  const { match: query, availability, section } = view;
  const update = (patch: Partial<typeof view>) => startTransition(() => {
    const next = { ...view, ...patch };
    showView(next);
    navigate({ pathname, search, hash }, { replace: true, state: { ...state, ...next }, preventScrollReset: true });
  });
  const sections = [...new Set(collection.picks.map((p) => p.section).filter(Boolean))];
  const entries = collection.picks.map((item, i) => ({ item, number: item.position ?? i + 1 })).filter(({ item }) => {
    if (section && item.section !== section) return false;
    if (!matchesAccess(item.ref, availability)) return false;
    return matchesPick(item, query);
  });
  const options = accessOptions.filter((key) => collection.access[key]);
  const showFiles = collection.downloadable > 0 && collection.downloadable < collection.picks.length;
  const mixed = options.length > 1 || showFiles;
  return (
    <section aria-labelledby="cr-order">
      <div className="cr-order-heading">
        <h2 id="cr-order" className="cr-title">{collection.format}</h2>
        <span aria-live="polite">{entries.length === collection.picks.length ? collection.count : entries.length + ' of ' + collection.count}</span>
      </div>
      {(collection.picks.length > 10 || mixed || query) && <div className="cr-list-search">
        <SearchBar label="Search this list" placeholder="Search this list…" value={query} onChange={(match) => update({ match })} style={{ maxWidth: 'none' }} />
        {mixed && <SelectField label="Availability" value={availability} onChange={(availability) => update({ availability })}>
          <option value="">All entries</option>
          {showFiles && <option value={openFiles}>{openFiles} ({collection.downloadable})</option>}
          {options.map((key) => <option key={key} value={key}>{key} ({collection.access[key]})</option>)}
        </SelectField>}
        {sections.length > 0 && <SelectField label="Section" value={section} onChange={(section) => update({ section })}>
          <option value="">All sections</option>
          {sections.map((title) => <option key={title}>{title}</option>)}
        </SelectField>}
      </div>}
      {!entries.length && <div className="cr-clear">No matches in this list.
        <button type="button" onClick={() => update({ match: '', section: '', availability: '' })}>Clear filters</button>
      </div>}
      <ol className="cr-picks">
        {entries.map(({ item, number }, i) =>
          <Pick key={item.ref} item={item.section && entries[i - 1]?.item.section !== item.section ? { ...item, label: item.section } : item}
            number={number} ranked={collection.ranked} reader={reader} lists={lists} preferFile={availability === openFiles} />
        )}
      </ol>
      <VolumePicker reader={reader} />
    </section>
  );
}

export default function PublicCollectionPage({ collection }: { collection: PublicCollection }) {
  const navigate = useNavigate();
  const location = useLocation();
  const search = new URLSearchParams(location.state?.discover).toString();
  const lists = useLists();
  const copy = lists?.find((list) => list.sourceId === collection.id);
  const [share, setShare] = useState(false);
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');
  const navigation = useNavigationType();
  useLayoutEffect(() => { if (navigation === 'PUSH') window.scrollTo(0, 0); }, [navigation]);
  useEffect(() => {
    const previous = document.title;
    document.title = `${collection.title} · Grove`;
    return () => { document.title = previous; };
  }, [collection.title]);

  const save = async () => {
    if (copy) { navigate(`/c/${copy.id}`); return; }
    try {
      setError('');
      setSaved((await saveCollectionCopy(collection)).id);
    } catch { setError('Could not save a copy. Check the space available on this device.'); }
  };
  return (
    <ListPage>
      <div className="cr-wrap">
        <Link className="cr-back" to={search ? `/discover?${search}` : '/discover'} state={{ returnTo: location.state?.card }}>
          <I.back size={16} /> Discover
        </Link>
        <FeaturePanel collection={collection}>
          <div className="cr-kicker">{collection.credit} <span>·</span> {collection.excerpt ?? collection.count}</div>
          <h1>{collection.title}</h1>
          <p>{collection.series}</p>
          <div className="cr-actions">
            <button type="button" className="cr-feature-action press" onClick={save}>
              {copy ? <><I.check size={16} />Open my copy</> : <><I.bookmark size={16} />Save a copy</>}
            </button>
            <button type="button" className="cr-feature-action cr-share press" onClick={() => setShare(true)}>
              <I.link size={16} />Share
            </button>
          </div>
        </FeaturePanel>
        {error && <div className="cr-error" role="alert">{error}</div>}
        <div className="cr-reading">
          <Entries collection={collection} lists={lists} />
          <aside className="cr-guide">
            <div className="cr-details">
              <h2>About this list</h2>
              <p>{collection.scope}</p>
              <div className="cr-source-summary">
                <a href={collection.url} target="_blank" rel="noreferrer">{collection.credit === collection.source ? 'View original list' : `Visit ${collection.source}`} <span aria-hidden>↗</span></a>
                <span>{availabilityLabel(collection)}</span>
              </div>
              {collection.access['Buy ebook'] && <details>
                <summary>About ebook formats</summary>
                <p>Grove opens DRM-free and watermarked EPUB or PDF files. Protected ebooks require a compatible app. Check your local store before buying, as formats and restrictions vary by edition and region.</p>
                {collection.picks.some((p) => fadedPage(p.ref) || australianEdition(p.ref)) && <p>
                  <Link to="/c/faded-page">Faded Page</Link> follows Canadian copyright law and <Link to="/c/gutenberg-australia">Project Gutenberg Australia</Link> follows Australian law. Check your local rules before downloading.
                </p>}
              </details>}
            </div>
            <div className="cr-tags">
              <Link to={'/discover?topic=' + encodeURIComponent(collection.topic)}>{collection.topic}</Link>
              <Link to={'/discover?source=' + encodeURIComponent(collection.credit)}>{collection.credit}</Link>
            </div>
          </aside>
        </div>
        <section aria-labelledby="cr-related" className="cr-related">
          <h2 id="cr-related" className="cr-title">What to read next</h2>
          <div className="cr-grid">{relatedCollections(collection).map((next) =>
            <CollectionCard key={next.id} collection={next} />
          )}</div>
        </section>
      </div>
      {share && <ShareCollection collection={collection} close={() => setShare(false)} />}
      {saved && <UndoBar message="Saved to your collections" action="View copy" onAction={() => navigate(`/c/${saved}`)} onDismiss={() => setSaved('')} />}
    </ListPage>
  );
}
