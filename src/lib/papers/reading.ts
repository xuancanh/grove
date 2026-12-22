/** The papers on the reader's shelves (reading list, reading and read), with enough to show a cover and resume. */
import { useEffect, useState } from 'react';
import { paperById } from './catalog';
import { allMine, allStates, onPapersChange, type MinePaper, type PaperState } from './store';

export interface ReadingPaper extends PaperState { id: string; title: string; short: string; by: string }

/** A state whose paper is gone (an upload deleted elsewhere, an entry dropped from the catalog) is left out. */
export function readingPapers(states: PaperState[], mine: MinePaper[]): ReadingPaper[] {
  const own = new Map(mine.map((p) => [p.id, p]));
  return states.flatMap((s) => {
    const upload = own.get(s.paperId);
    if (upload) return [{ ...s, id: s.paperId, title: upload.title, short: upload.title, by: upload.authors }];
    const paper = paperById(s.paperId);
    return paper ? [{ ...s, id: s.paperId, title: paper.title, short: paper.short || paper.title, by: paper.authors }] : [];
  });
}

export function useReadingPapers(): ReadingPaper[] | null {
  const [papers, setPapers] = useState<ReadingPaper[] | null>(null);
  useEffect(() => {
    let live = true;
    const read = () => Promise.all([allStates(), allMine()])
      .then(([states, mine]) => { if (live) setPapers(readingPapers(states, mine)); })
      .catch(() => { if (live) setPapers([]); });
    read();
    const off = onPapersChange(read);
    return () => { live = false; off(); };
  }, []);
  return papers;
}
