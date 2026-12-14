import type { CSSProperties, ReactNode } from 'react';
import { refCover } from '../../lib/books/covers';
import { isPaper, previewTitle, type PublicCollection, type ReadingPick, type Topic } from '../../lib/curated';
import { paperById } from '../../lib/papers/catalog';
import { CoverImage } from '../icons';
import '../../styles/curated.css';

// Dark cloth, light endpaper and a foil detail for each section of the library.
const palette: Record<Topic, [string, string, string]> = {
  'African writing': ['#693327', '#e2ac75', '#ffe3a0'],
  'Art & design': ['#59422c', '#d2ad82', '#ffc990'],
  Astronomy: ['#29304b', '#a2b8ce', '#dfd7a2'],
  'Young readers': ['#475a3a', '#cad09e', '#f3cc8a'],
  Economics: ['#293e34', '#a2c5ac', '#e4c697'],
  Health: ['#323b52', '#b9bddd', '#e0dce7'],
  Mathematics: ['#183f51', '#9ec2d2', '#efdeba'],
  Psychology: ['#563147', '#cda3b2', '#e7c796'],
  Food: ['#713828', '#deb199', '#ffcd98'],
  Gothic: ['#3f2837', '#c69b9f', '#efb9a1'],
  'Graphic novels': ['#333947', '#95bbc0', '#e5c36e'],
  Music: ['#543044', '#bd9da9', '#f2b19a'],
  Nature: ['#1c4532', '#91b79a', '#e0cb8f'],
  Travel: ['#4d4232', '#c7b390', '#f3c998'],
  'World literature': ['#683c35', '#dbb09c', '#ffce9d'],
  Classics: ['#243f38', '#a5b595', '#e6c48b'],
  Fiction: ['#493631', '#c8a992', '#f5d291'],
  Mystery: ['#442a3c', '#bea1b1', '#e4b4a2'],
  Poetry: ['#643b31', '#d8aa92', '#f5d291'],
  Philosophy: ['#634229', '#dbbb88', '#f1ca93'],
  'History & society': ['#453b54', '#afa2c7', '#e4c6a1'],
  Science: ['#324633', '#a3b89b', '#d7d69c'],
  Business: ['#404535', '#bcbe8b', '#f0d998'],
  Software: ['#343b52', '#a2afc9', '#e6c197'],
  Systems: ['#203e4b', '#96b7c1', '#a8d9d4'],
  'Science fiction & fantasy': ['#3e3557', '#b8add0', '#e4c3a2'],
};

function colors(topic: Topic) {
  const [cloth, tint, foil] = palette[topic];
  return { '--cr-cloth': cloth, '--cr-tint': tint, '--cr-foil': foil } as CSSProperties;
}

// Use a consistent jacket for each title when the publisher has no cover in Grove.
const cloths = Object.values(palette);
function ClothCover({ item }: { item: ReadingPick }) {
  let seed = 0;
  for (const char of item.ref) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
  const [cloth, , foil] = cloths[seed % cloths.length];
  const border = ['single', 'double', 'band'][(seed >> 8 & 255) % 3];
  const points = 3 + ((seed >> 16 & 255) % 4);
  return (
    <span className="cr-cloth" data-border={border} style={{ '--cr-cloth': cloth, '--cr-foil': foil } as CSSProperties}>
      <span className="cr-short">{previewTitle(item)}</span>
      <svg width="38%" viewBox="0 0 44 44" fill="none" stroke="currentColor" strokeWidth="1">
        {Array.from({ length: points }, (_, i) =>
          <ellipse key={i} cx="22" cy="22" rx={border === 'double' ? 13 : 7} ry="20" transform={`rotate(${i * 180 / points} 22 22)`} />,
        )}
      </svg>
      <span className="cr-author">{item.by}</span>
    </span>
  );
}

/** The same book spine at every scale. Papers are typeset from catalog metadata, without fetching PDFs. */
export function EditionCover({ item, large = false }: { item: ReadingPick; large?: boolean }) {
  const paper = item.ref.startsWith('paper:') ? paperById(item.ref.slice(6)) : undefined;
  const article = isPaper(item);
  const title = paper?.short || item.title;
  const cover = item.ref.startsWith('se:') || large ? refCover(item.ref, paper) : undefined;
  return (
    <span aria-hidden className={`cr-edition${article ? ' cr-article' : ''}`}>
      {article ? (
        <span className="cr-typeset">
          <span className="cr-journal">{paper?.venue || 'Paper'} <b>{paper?.year}</b></span>
          <span className="cr-short">{title}</span>
          <span className="cr-author">{item.by}</span>
          <span className="cr-columns" />
        </span>
      ) : <ClothCover item={item} />}
      <CoverImage src={cover} radius={2} />
    </span>
  );
}

export function ShelfArt({ topic, preview }: { topic: Topic; preview: ReadingPick[] }) {
  return (
    <span className="cr-shelf" aria-hidden style={colors(topic)}>
      <span className="cr-volumes">
        {preview.map((item) => <EditionCover key={item.ref} item={item} />)}
      </span>
    </span>
  );
}

/** Fine engraved curves behind the covers, drawn locally and scaled to the available width. */
export function FeaturePanel({ collection, children, featured = false }: {
  collection: PublicCollection; children: ReactNode; featured?: boolean;
}) {
  const [first, second, third] = collection.picks;
  return (
    <section className={`cr-feature${featured ? ' cr-spotlight' : ''}`} style={colors(collection.topic)} aria-label={featured ? 'Featured collection' : undefined}>
      <svg aria-hidden className="cr-engraving" viewBox="0 0 800 300" preserveAspectRatio="xMaxYMid slice" fill="none" stroke="currentColor">
        {Array.from({ length: 30 }, (_, i) => (
          <path key={i} d={`M0 ${334 + i * 3} C190 ${265 - i * 4} 183 ${310 + i * 2} 361 ${163 + i * 6} S568 ${-16 + i * 11} 815 ${13 + i * 6}`} strokeWidth=".65" />
        ))}
        <circle cx="540" cy="149" r="207" opacity=".5" /><circle cx="540" cy="149" r="198" opacity=".5" />
      </svg>
      <div className="cr-feature-copy">{children}</div>
      <div className="cr-feature-art" aria-hidden key={collection.id}>
        <span className="cr-volumes">
          <EditionCover item={second} /><EditionCover item={first} /><EditionCover item={third} />
        </span>
      </div>
    </section>
  );
}
