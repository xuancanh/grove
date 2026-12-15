import { paperById } from '../papers/catalog';
import { australianEdition, ebookFor, fadedPage } from './ebooks';
import { volumesFor } from './types';

// Exact assigned works for which the bundled catalog has a different paper, edition, or no record.
// Only keys are kept in personal lists. A saved reference can never supply its own URL.
const linked = {
  go: {
    title: 'The Go Programming Language and Environment',
    by: 'Russ Cox, Robert Griesemer, Rob Pike, Ian Lance Taylor, Ken Thompson',
    url: 'https://doi.org/10.1145/3488716',
  },
  raftExtended: {
    title: 'In Search of an Understandable Consensus Algorithm (Extended Version)',
    by: 'Diego Ongaro and John Ousterhout', url: 'https://pdos.csail.mit.edu/6.824/papers/raft-extended.pdf',
  },
  farm: {
    title: 'No Compromises: Distributed Transactions with Consistency, Availability, and Performance',
    by: 'Aleksandar Dragojević et al.', url: 'https://pdos.csail.mit.edu/6.824/papers/farm-2015.pdf',
  },
  ownership: {
    title: 'Ownership: A Distributed Futures System for Fine-Grained Tasks',
    by: 'Stephanie Wang et al.', url: 'https://pdos.csail.mit.edu/6.824/papers/ray.pdf',
  },
  sundr: {
    title: 'Secure Untrusted Data Repository (SUNDR)',
    by: 'Jinyuan Li, Maxwell Krohn, David Mazières, Dennis Shasha', url: 'https://pdos.csail.mit.edu/6.824/papers/li-sundr.pdf',
  },
  comer: {
    title: 'The Ubiquitous B-Tree', by: 'Douglas Comer', url: 'https://jameshunt.us/papers/comer79.pdf',
  },
};

export function linkedPaper(id: keyof typeof linked) {
  const { title, by } = linked[id];
  return { ref: `source:${id}`, title, by };
}

// Alternate public copies when the catalog lacks a PDF or its primary host no longer serves one.
const alternatives = new Map([
  ['goto-statement-considered-harmful-1968', 'https://www.cs.utexas.edu/~EWD/transcriptions/EWD02xx/EWD215.html'],
  ['on-the-shortest-spanning-subtree-of-a-graph-and-1956', 'https://www.ams.org/proc/1956-007-01/S0002-9939-1956-0078686-7/S0002-9939-1956-0078686-7.pdf'],
  ['the-design-of-postgres-1986', 'https://www2.eecs.berkeley.edu/Pubs/TechRpts/1986/ERL-86-85.pdf#page=7'],
  ['solution-of-a-problem-in-concurrent-program-cont-1965', 'https://web.cs.wpi.edu/~cs502/cisco11/Papers/Dijkstra_ConcurrentProgrammingControl.pdf'],
  ['a-digital-signature-based-on-a-conventional-encr-1987', 'https://people.eecs.berkeley.edu/~raluca/cs261-f15/readings/merkle.pdf'],
  ['human-computer-interaction-psychology-as-a-scien-1997', 'https://research.cs.vt.edu/ns/cs5724papers/1.motivatingreuse.hist.carroll.psyc.pdf'],
  ['recovery-oriented-computing-roc-motivation-defin-2002', 'https://digicoll.lib.berkeley.edu/record/137942/files/CSD-02-1175.pdf'],
]);

export const goodreadsUrl = (id: number) => `https://www.goodreads.com/book/show/${id}`;

/** Public lists, saved copies and Markdown exports resolve the same trusted destinations. */
export function externalReading(ref: string): string | undefined {
  if (ref.startsWith('ebook:')) return ebookFor(ref)?.url;
  if (ref.startsWith('source:')) {
    const id = ref.slice(7);
    return Object.hasOwn(linked, id) ? linked[id as keyof typeof linked].url : undefined;
  }
  if (!ref.startsWith('paper:')) return;
  const paper = paperById(ref.slice(6));
  if (!paper) return;
  return alternatives.get(paper.id) ?? (!paper.pdfSource ? paper.readUrl || paper.landing || paper.listLink : undefined);
}

export function externalAction(ref: string) {
  const url = externalReading(ref);
  if (!url) return;
  const ebook = ebookFor(ref);
  if (ebook) return ebook.preorder ? 'Preorder' : ebook.action;
  if (/\.pdf(?:$|#)/i.test(url)) return 'Free PDF';
  return ref.startsWith('paper:book-') ? 'Read online' : 'View source';
}

export const accessOptions = ['In Grove', 'Free online', 'Buy ebook', 'Borrow ebook', 'Source'] as const;
export type Access = typeof accessOptions[number];
export const openFiles = 'Open EPUB/PDF';
export type EntryFilter = Access | typeof openFiles | '';

/** Include only files the reader can import without a vendor app or DRM. Check every volume. */
export function hasOpenFile(ref: string): boolean {
  const volumes = volumesFor(ref);
  if (volumes) return volumes.every((item) => hasOpenFile(item.ref));
  const ebook = ebookFor(ref);
  if (ebook) {
    if (ebook.action === 'Free EPUB' || ebook.action === 'Free PDF' || fadedPage(ref)) return true;
    const australian = australianEdition(ref);
    if (australian?.format === 'epub' || australian?.format === 'pdf') return true;
    return !ebook.preorder && (ebook.protection === 'DRM-free' || ebook.protection === 'Watermarked');
  }
  return accessFor(ref) === 'In Grove' || externalAction(ref) === 'Free PDF';
}

export function entryFilter(filter: string): EntryFilter {
  if (filter === 'Ebook stores') return 'Buy ebook';
  return filter === 'In Grove' || filter === openFiles ? filter : '';
}

export function matchesAccess(ref: string, filter: string) {
  if (!filter) return true;
  return filter === openFiles ? hasOpenFile(ref) : filter === accessFor(ref);
}

/** A set counts as available in Grove only when every volume is available there. */
export function accessFor(ref: string): Access {
  const volumes = volumesFor(ref);
  if (volumes) {
    const parts = volumes.map((v) => accessFor(v.ref));
    return parts.find((access) => access !== 'In Grove') ?? 'In Grove';
  }
  const action = externalAction(ref);
  if (action === 'Preorder') return 'Buy ebook';
  if (action === 'Read online' && ref.startsWith('ebook:')) return 'Source';
  if (action === 'Buy ebook' || action === 'Borrow ebook') return action;
  if (action && action !== 'View source') return 'Free online';
  if (ref.startsWith('se:') || ref.startsWith('pg:')) return 'In Grove';
  if (ref.startsWith('paper:') && !action && paperById(ref.slice(6))?.pdfSource) return 'In Grove';
  return 'Source';
}
