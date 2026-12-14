import { Link, useLocation } from 'react-router-dom';
import { availabilityLabel, entryQuery, matchesPick, previewTitle, type PublicCollection } from '../../lib/curated';
import { matchesAccess, openFiles, type EntryFilter } from '../../lib/curated/links';
import { ShelfArt } from './CollectionArt';
import { I } from '../icons';

export function CollectionCard({ collection, saved, onSave, query = '', availability = '' }: {
  collection: PublicCollection; saved?: boolean; onSave?: () => void; query?: string; availability?: EntryFilter;
}) {
  const location = useLocation();
  const label = saved ? `Open your copy of ${collection.title}` : `Save a copy of ${collection.title}`;
  const terms = entryQuery(collection, query);
  const picks = terms || availability
    ? collection.picks.filter((p) => matchesPick(p, terms) && matchesAccess(p.ref, availability))
    : collection.picks;
  const matched = terms ? picks[0] : undefined;
  const summary = availability === openFiles ? `${collection.downloadable} downloadable`
    : availability === 'Buy ebook' ? `${collection.access['Buy ebook']} in stores` : availabilityLabel(collection);
  const from = location.pathname === '/discover'
    ? { discover: location.search, card: collection.id, match: terms, availability }
    : { discover: location.state?.discover, card: location.state?.card };
  const preview = picks.slice(0, 3);
  const titles = preview.map(previewTitle);
  return (
    <article className="cr-card" id={`collection-${collection.id}`}>
      <Link to={`/c/${collection.id}`} state={from}>
        <ShelfArt topic={collection.topic} preview={preview} />
        <div className="cr-card-copy">
          <div className="cr-meta"><span>{collection.source}</span><span>{collection.excerpt ?? collection.count}</span></div>
          <h3>{collection.title}</h3>
          <p>{matched ? <>Includes <strong>{matched.startAt || matched.title}</strong> by {matched.by}</> : titles.join(' · ')}</p>
        </div>
        <div className="cr-card-foot"><span>{collection.topic}</span><span>{summary}</span></div>
      </Link>
      {onSave && <button type="button" className="cr-save press" aria-label={label} title={label} onClick={onSave} data-saved={saved}>
        <I.bookmark size={17} />
      </button>}
    </article>
  );
}
