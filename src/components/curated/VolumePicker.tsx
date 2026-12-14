import type { useCollectionReader } from '../../hooks/useCollectionReader';
import { freeBookPage } from '../../lib/books/links';
import { ebookDetails } from '../../lib/curated/ebooks';
import { externalAction, externalReading } from '../../lib/curated/links';
import { Sheet } from '../CollectionKit';

export function VolumePicker({ reader }: { reader: ReturnType<typeof useCollectionReader> }) {
  const picker = reader.volumePicker;
  if (!picker) return null;
  return (
    <Sheet title={picker.title} open onClose={reader.closePicker}>
      <div className="cr-parts">
        {picker.items.map((item) => {
          const { ref, title } = item;
          const url = externalReading(ref);
          const uploaded = reader.owned(ref);
          const edition = freeBookPage(ref);
          const label = reader.busy === ref ? 'Opening…' : reader.membership(ref) ? 'Continue' : 'Read';
          return (
            <div key={ref}>
              <div>{title}
                {url && (uploaded ? <a href={url} target="_blank" rel="noreferrer">{ebookDetails(ref)} ↗</a>
                  : <div className="cr-by">{ebookDetails(ref)}</div>)}
                {edition && <a href={edition} rel="noreferrer" target="_blank">Free EPUB ↗</a>}
              </div>
              {url && !uploaded
                ? <a className="cr-read press" href={url} target="_blank" rel="noreferrer">{externalAction(ref)} ↗</a>
                : <button className="cr-read press" type="button" disabled={!!reader.busy} onClick={() => reader.open(item)}>{uploaded?.label ?? label}</button>}
            </div>
          );
        })}
        {reader.error && <p role="alert">{reader.error}</p>}
      </div>
    </Sheet>
  );
}
