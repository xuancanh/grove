import { freeBookPage } from '../books/links';
import { GROVE_ORIGIN } from '../library/contract';
import { paperById } from '../papers/catalog';
import { australianEdition, ebookDetails, fadedPage } from './ebooks';
import { externalAction, externalReading, goodreadsUrl, hasOpenFile } from './links';
import { volumesFor } from './types';
import type { PublicCollection } from './index';

function edition(ref: string) {
  const paper = ref.startsWith('paper:') ? paperById(ref.slice(6)) : undefined;
  const source = ref.startsWith('se:') ? 'Standard Ebooks' : ref.startsWith('pg:') ? 'Project Gutenberg' : paper?.venue;
  return {
    action: externalAction(ref) ?? 'Read in Grove',
    source: ebookDetails(ref) ?? source ?? '',
    url: externalReading(ref) ?? freeBookPage(ref) ?? (paper && GROVE_ORIGIN + '/paper/' + paper.id),
  };
}

/** The export always uses public records, with one row per original position even for multi-volume sets. */
export function publicListsCsv(lists: PublicCollection[]) {
  const rows = [
    ['Selected by', 'Source', 'List', 'Series', 'Coverage', 'Topic', 'Position', 'Section', 'Label', 'Title', 'Author',
      'Access', 'Edition', 'Open EPUB/PDF', 'Reading links', 'Goodreads', 'Source link', 'Free EPUB/PDF in Canada (Faded Page)',
      'Free edition in Australia (Project Gutenberg Australia)', 'Australian format'],
  ];
  for (const list of lists) {
    list.picks.forEach((item, index) => {
      const parts = volumesFor(item.ref) ?? [item];
      const entries = parts.map((part) => edition(part.ref));
      const canadian = parts.map((p) => fadedPage(p.ref)).filter(Boolean).join(' | ');
      const australian = parts.map((p) => australianEdition(p.ref)).filter((file) => file !== undefined);
      rows.push([
        list.credit === list.source ? list.source : 'Grove', list.source, list.title, list.series, list.excerpt ?? list.count, list.topic, String(item.position ?? index + 1),
        item.section ?? '', item.label ?? '', item.startAt || item.title, item.by,
        [...new Set(entries.map((e) => e.action))].join(' | '),
        [...new Set(entries.map((e) => e.source))].join(' | '),
        hasOpenFile(item.ref) ? (canadian && entries.some((e) => e.action === 'Buy ebook') ? 'Canada' : 'Yes') : 'Not confirmed',
        entries.map((e) => e.url).join(' | '), item.goodreadsId ? goodreadsUrl(item.goodreadsId) : '', list.url, canadian,
        australian.map((file) => file.url).join(' | '), australian.map((file) => file.label).join(' | '),
      ]);
    });
  }
  return rows.map((row) => row.map((value) => {
    const safe = /^\s*[=+@-]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n') + '\r\n';
}
