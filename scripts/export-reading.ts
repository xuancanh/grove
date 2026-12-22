/** Run with node --import tsx scripts/export-reading.ts [--csv]. Writes to stdout. */
import { curated, topics } from '../src/lib/curated/index';
import { publicListsCsv } from '../src/lib/curated/export';

function sourceIndex() {
  const lists = [...curated].sort((a, b) =>
    a.topic.localeCompare(b.topic, 'en') || a.title.localeCompare(b.title, 'en'));
  const total = lists.reduce((n, list) => n + list.picks.length, 0);
  return [
    '# Grove reading lists',
    '',
    `${lists.length} public lists across ${topics.length} topics with ${total} entries. ${lists.filter((c) => c.credit === c.source).length} follow a list or syllabus someone published. Grove selected the other ${lists.filter((c) => c.credit !== c.source).length}.`,
    'A work can appear on more than one published list. A multi-volume work uses one position when the source lists it as a set.',
    '',
    'A title links to the original list, or for a Grove selection to the venue or library its subject comes from. Use the path in the last column to open the list in Grove.',
    'Editions outside Grove link directly to DRM-free or watermarked stores where available, alongside regional public-domain archives.',
    '',
    '| Topic | List | Selected by | Source | Series | Coverage | In Grove | Grove path |',
    '| --- | --- | --- | --- | --- | --- | ---: | --- |',
    ...lists.map((c) =>
      `| ${c.topic} | [${c.title}](${c.url}) | ${c.credit === c.source ? c.source : 'Grove'} | ${c.source} | ${c.series} | ${c.excerpt ?? c.count} | ${c.inGrove} | \`/c/${c.id}\` |`),
    '',
    '## How to read the catalog',
    '',
    '- **In Grove** counts complete entries available through the built-in readers. Personal uploads stay private.',
    '- **Open EPUB/PDF** includes free files, DRM-free exports and watermarked downloads. For a set, every volume has to qualify.',
    '- **Free in Canada** links to [Faded Page](https://www.fadedpage.com/) alongside a store edition. Readers elsewhere should check local copyright rules before downloading. The CSV marks these entries as Canada.',
    '- **Project Gutenberg Australia** links to the available Australian edition. The CSV lists its format separately. A web page or plain text file does not count as an open EPUB or PDF.',
    '- **All free** finds lists with no purchase or loan required. Some publishers offer free reading on the web.',
    '- **Ebook stores** includes protected editions and preorders. Check the regional store listing for current terms.',
    '',
    '## Maintaining the lists',
    '',
    'Edit the published sequences in [src/lib/curated](../src/lib/curated). Keep source order, identify excerpts, and preserve list IDs used in shared links. Keep the Goodreads record ID separate from the edition readers can open.',
    '',
    'The local cover thumbnails come from [Standard Ebooks](https://standardebooks.org/about/standard-ebooks-and-the-public-domain). Other titles can use the cover service or a typographic cover generated in Grove.',
    '',
    'Run `npm test` to check coverage and references. Refresh this index or export the full catalog with the commands below.',
    '',
    '```sh',
    'node --import tsx scripts/export-reading.ts > docs/reading-lists.md',
    'node --import tsx scripts/export-reading.ts --csv > reading-lists.csv',
    '```',
    '',
  ].join('\n');
}

process.stdout.write(process.argv.includes('--csv') ? '\uFEFF' + publicListsCsv(curated) : sourceIndex());
