// Builds src/assets/papers.json, the systems-papers catalog, from the interview library's paper critiques.
//
//   node scripts/build-papers-catalog.mjs --library <interview_prep_react>/private/domain/papers \
//     --links <links.json> [--meta <semantic-scholar-cache.json>] [--origin https://library.example]
//
// --library  the critique pages; each has a "papers at a glance" table (one row per paper) and one H2 per paper.
// --links    [{id, pdf, landing, doi, arxiv}] from the PDF search (every pdf was checked to start with %PDF-).
// --alternates optional [{id, alternates: [url]}]: more copies of a PDF, tried in order after the first.
// --abstracts optional {id: abstract} (e.g. from the arXiv API for arXiv copies).
// --meta     optional Semantic Scholar matches keyed "<file>|<short>" (authors, abstract, citations).
// --swp      optional papers from facundoolano/software-papers ("Papers every developer should read", MIT licence):
//            [{id, short, title, authors, venue, year, pdf, landing, doi, arxiv, group, groupTopics, dup}]. Rows with
//            `dup` are already in the library catalog and only join the second collection.
// --open-books optional free and open books: [{id, title, short, authors, year, publisher, topic, format, url, site,
//            licence, licenceChecked, summary, cover}]. PDFs are read in the app; web-only books link out. Books whose
//            licence was checked and allows sharing copies are marked `redistributable`, so the worker may keep them in
//            R2. `cover` is an official cover image (the book's own site, its publisher, or Open Library by ISBN); the
//            worker fetches it once and serves it from R2 at /api/cover/doc/<id>.
// --more     optional papers Grove adds beyond those two lists, for the parts of computer science they leave out:
//            [{id, topic, short, title, authors, venue, year, arxiv, note, pdf, alternates, landing}]. `note` is one
//            sentence of ours on what the paper is; every pdf was opened and its title checked.
// --topics   {subjects, merge, move}: the subjects the library is sorted by and the topics in each. `merge` maps a source
//            list's own group to a topic here; `move` places single papers. Open books keep their own topics.
// --citations optional {id: [cited ids]} from scripts/build-paper-citations.mjs.
// --corrections optional {papers: [{id, title, short, authors, venue, year, pdfRev}], aliases: [{from, to}]}: fixes for
//            entries whose library row or list row describes them wrongly (a PDF that is a different version, a heading
//            the parser misreads), applied last. `pdfRev` goes up when an entry's PDF is replaced, so the app asks for the
//            PDF at a new address and never shows a copy of the old document cached on the device. `aliases` keep old ids
//            working after two entries are merged: the app and the worker resolve `from` to `to`, and citations and
//            guides that name `from` are pointed at `to`.
// --guides   optional folder of reading guides (<id>.json, served from /guides/); marks papers that have one and
//            takes each guide's related papers.
// Only public facts go in: titles, authors, venues, years, abstracts, links. The critiques' own text stays in the
// library, behind its login.
import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const libraryDir = arg('library');
const linksFile = arg('links');
const metaFile = arg('meta');
const alternatesFile = arg('alternates');
const abstractsFile = arg('abstracts');
const swpFile = arg('swp');
const moreFile = arg('more');
const topicsFile = arg('topics');
const citationsFile = arg('citations');
const openBooksFile = arg('open-books');
const guidesDir = arg('guides');
const correctionsFile = arg('corrections');
const origin = arg('origin', 'https://interview.xuancanh.dev');
if (!libraryDir || !topicsFile) throw new Error('--library and --topics are required');

const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((s) => s.trim());
const strip = (s) => s.replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
// Same rule as the library's heading ids (src/shared/lib/slug.ts there).
const headingId = (s) => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '').replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-');
const idSlug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48).replace(/-$/, '');
// Library tables abbreviate some titles ("Relational DBMS") that the paper's heading spells out.
const matchable = (s) => s.toLowerCase().replace(/\bdbms\b/g, 'database management system');
const words = (s) => new Set(s.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').split(/\s+/).filter((w) => w.length > 2));

const links = new Map((linksFile ? JSON.parse(readFileSync(linksFile, 'utf8')) : []).map((r) => [r.id, r]));
const alternates = new Map((alternatesFile && existsSync(alternatesFile) ? JSON.parse(readFileSync(alternatesFile, 'utf8')) : []).map((r) => [r.id, r.alternates ?? []]));
const abstracts = abstractsFile && existsSync(abstractsFile) ? JSON.parse(readFileSync(abstractsFile, 'utf8')) : {};
const meta = metaFile && existsSync(metaFile) ? JSON.parse(readFileSync(metaFile, 'utf8')) : {};

const topics = [];
const papers = [];
const seen = new Map();
for (const f of readdirSync(libraryDir).filter((f) => f.endsWith('.md') && f !== 'papers_overview.md').sort()) {
  const lines = readFileSync(`${libraryDir}/${f}`, 'utf8').split('\n');
  const topicId = f.replace(/\.md$/, '');
  const h2s = lines.filter((l) => /^## /.test(l)).map((l) => l.slice(3).trim()).filter((h) => /\(.*\d{4}[^()]*\)\s*$/.test(h));
  const at = lines.findIndex((l) => /^## The papers at a glance/.test(l));
  let i = lines.findIndex((l, k) => k > at && l.startsWith('| Paper')) + 2;
  for (; i < lines.length && lines[i].startsWith('|'); i++) {
    const m = strip(cells(lines[i])[0]).match(/^(.*?)\s*\((.*)\)\s*$/);
    if (!m) continue;
    const [, short, cite] = m;
    // Some tables write "ICDE, 2012", most "ICDE 2012".
    // A row can name two works ("Melnik et al., VLDB 2010; retrospective VLDB 2020"): describe the first.
    const first = cite.match(/([A-Za-z][A-Za-z.\/&' -]*?),?\s+(\d{4})/);
    const venue = first?.[1].trim() ?? '';
    const year = first ? +first[2] : null;
    const tableAuthors = first ? cite.slice(0, first.index).replace(/[;,]\s*$/, '').trim() : '';
    // Ids use the row's last year (stable since the first catalog; the PDF search is keyed by them).
    const idYear = +(cite.match(/(\d{4})(?!.*\d{4})/)?.[1] ?? 0) || '';
    const key = matchable(short).split(/[:(]/)[0].trim();
    const heading = h2s.find((h) => matchable(h).startsWith(key)) || h2s.find((h) => matchable(h).includes(key));

    let id = `${idSlug(short)}-${idYear}`;
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    if (n) id += `-${n + 1}`;

    // Title: the library heading without its "(VENUE YEAR)" (and without a second work joined by "and").
    let title = (heading ?? short).replace(/\s*\([^()]*\d{4}[^()]*\)\s+and\s+.*$/, '').replace(/\s*\([^()]*\d{4}[^()]*\)\s*$/, '');

    // Semantic Scholar: only trusted when the titles share most words and the years agree.
    const hit = meta[`${topicId}|${short}`]?.hit;
    const q = words(title), h = hit ? words(hit.title) : new Set();
    const shared = [...q].filter((w) => h.has(w)).length;
    const good = hit && shared / Math.max(1, Math.min(q.size, h.size)) >= 0.7 && (!year || !hit.year || Math.abs(hit.year - year) <= 2);
    if (!heading && good) title = hit.title;
    const names = good ? (hit.authors ?? []).map((a) => a.name) : [];
    const authors = names.length ? (names.length > 6 ? `${names.slice(0, 5).join(', ')} et al.` : names.join(', ')) : tableAuthors;

    const link = links.get(id) ?? {};
    // Sources in the order the worker tries them: the first find, then copies on other hosts (some hosts refuse
    // Cloudflare's fetches; --alternates lists other copies for those).
    const sources = [...new Set([link.pdf, ...(alternates.get(id) ?? [])].filter(Boolean))];
    const doi = link.doi || (good ? hit.externalIds?.DOI : undefined);
    const arxiv = link.arxiv || (good ? hit.externalIds?.ArXiv : undefined);
    papers.push(Object.fromEntries(Object.entries({
      id, short, title, authors, venue, year, topicId, collections: ['library'],
      abstract: abstracts[id] || (good && hit.abstract ? hit.abstract.replace(/\s+/g, ' ').trim() : undefined),
      pdfSource: sources[0],
      pdfAlternates: sources.length > 1 ? sources.slice(1) : undefined,
      landing: link.landing || (doi ? `https://doi.org/${doi}` : arxiv ? `https://arxiv.org/abs/${arxiv}` : undefined),
      doi, arxiv,
      critique: `${origin}/library/domain/papers/${topicId}${heading ? `#${headingId(heading)}` : ''}`,
      citations: good ? hit.citationCount : undefined,
    }).filter(([, v]) => v !== undefined && v !== '')));
  }
}

// Classic papers from the software-papers list, grouped as the list groups them.
if (swpFile) {
  const rows = JSON.parse(readFileSync(swpFile, 'utf8'));
  for (const r of rows) {
    const topicId = `swp-${String(r.group).padStart(2, '0')}`;
    const known = r.dup && papers.find((p) => p.id === r.dup);
    if (known) { if (!known.collections.includes('swp')) known.collections.push('swp'); continue; }
    papers.push(Object.fromEntries(Object.entries({
      id: r.id, short: r.short || r.title, title: r.title, authors: r.authors, venue: r.venue, year: r.year, topicId,
      collections: ['swp'], pdfSource: r.pdf || undefined, pdfAlternates: r.alternates?.length ? r.alternates : undefined,
      landing: r.landing || (r.doi ? `https://doi.org/${r.doi}` : undefined), doi: r.doi || undefined, arxiv: r.arxiv || undefined,
      listLink: r.pdf ? undefined : r.link,
    }).filter(([, v]) => v !== undefined && v !== '')));
  }
}

// Papers Grove adds itself. They name their topic directly.
if (moreFile) {
  for (const r of JSON.parse(readFileSync(moreFile, 'utf8'))) {
    if (papers.some((p) => p.id === r.id)) throw new Error(`more: ${r.id} is already in the catalog`);
    papers.push(Object.fromEntries(Object.entries({
      id: r.id, short: r.short, title: r.title, authors: r.authors, venue: r.venue, year: r.year, topicId: r.topic,
      collections: ['more'], note: r.note, pdfSource: r.pdf, pdfAlternates: r.alternates,
      landing: r.landing || (r.arxiv ? `https://arxiv.org/abs/${r.arxiv}` : undefined), arxiv: r.arxiv,
    }).filter(([, v]) => v !== undefined && v !== '')));
  }
}

// Sort every paper into the library's subjects.
const { subjects: subjectRows, merge, move } = JSON.parse(readFileSync(topicsFile, 'utf8'));
const subjects = subjectRows.map(({ topics: rows, ...subject }) => {
  topics.push(...rows.map((t) => ({ ...t, subject: subject.id })));
  return subject;
});
for (const id of Object.keys(move)) if (!papers.some((p) => p.id === id)) throw new Error(`topics: no paper ${id}`);
for (const p of papers) {
  p.topicId = move[p.id] ?? merge[p.topicId] ?? p.topicId;
  if (!topics.some((t) => t.id === p.topicId)) throw new Error(`topics: ${p.id} has unknown topic ${p.topicId}`);
}
for (const t of topics) if (!papers.some((p) => p.topicId === t.id)) throw new Error(`topics: ${t.id} is empty`);
for (const s of subjects) for (const id of s.samples) if (!papers.some((p) => p.id === id)) throw new Error(`topics: ${s.id} shows unknown ${id}`);

// Free and open books.
const OPEN_TOPICS = {
  'operating-systems': 'Operating systems', 'distributed-systems': 'Distributed systems', databases: 'Databases',
  networking: 'Networking', algorithms: 'Algorithms and data structures', 'languages-compilers': 'Languages and compilers',
  'software-engineering': 'Software engineering', 'sre-operations': 'Reliability and operations', security: 'Security',
  'ml-systems': 'Machine learning', mathematics: 'Mathematics', programming: 'Programming', architecture: 'Computer architecture',
};
const OPEN_LICENCE = /^(CC[ -]|Creative Commons|MIT|Apache|ISC|GFDL|GNU Free|public domain|Open Publication|Open Software)/i;
if (openBooksFile && existsSync(openBooksFile)) {
  for (const b of JSON.parse(readFileSync(openBooksFile, 'utf8'))) {
    const topicId = `ob-${b.topic in OPEN_TOPICS ? b.topic : 'programming'}`;
    if (!topics.some((t) => t.id === topicId)) topics.push({ id: topicId, label: OPEN_TOPICS[topicId.slice(3)] });
    const pdf = b.format === 'pdf' ? b.url : undefined;
    papers.push(Object.fromEntries(Object.entries({
      id: `book-${b.id}`, short: b.short || b.title, title: b.title, authors: b.authors, venue: b.publisher || 'Open book',
      year: b.year ?? null, topicId, collections: ['open'], kind: 'book', abstract: b.summary,
      pdfSource: pdf, readUrl: pdf ? undefined : b.url, landing: b.site || b.url, format: b.format, cover: b.cover,
      licence: b.licence, redistributable: !!(pdf && b.licenceChecked && OPEN_LICENCE.test(b.licence ?? '')) || undefined,
    }).filter(([, v]) => v !== undefined && v !== '')));
  }
}

// Corrections: metadata the library or list rows get wrong, and ids kept alive after a merge.
const corrections = correctionsFile && existsSync(correctionsFile) ? JSON.parse(readFileSync(correctionsFile, 'utf8')) : {};
const FIXABLE = ['title', 'short', 'authors', 'venue', 'year', 'pdfRev'];
for (const c of corrections.papers ?? []) {
  const p = papers.find((x) => x.id === c.id);
  if (!p) throw new Error(`corrections: no paper ${c.id}`);
  for (const k of FIXABLE) if (c[k] !== undefined) p[k] = c[k];
}
const aliases = Object.fromEntries((corrections.aliases ?? []).map((a) => [a.from, a.to]));
for (const [from, to] of Object.entries(aliases)) {
  if (papers.some((p) => p.id === from)) throw new Error(`corrections: alias ${from} is still a catalog id`);
  if (!papers.some((p) => p.id === to)) throw new Error(`corrections: alias ${from} points at unknown ${to}`);
}
const canonical = (id) => aliases[id] ?? id;

// Links between papers: citations found in the PDFs, and the related papers each reading guide names.
const ids = new Set(papers.map((p) => p.id));
const citations = {};
for (const [id, cited] of Object.entries(citationsFile && existsSync(citationsFile) ? JSON.parse(readFileSync(citationsFile, 'utf8')) : {})) {
  const key = canonical(id);
  citations[key] = [...new Set([...(citations[key] ?? []), ...cited.map(canonical)])];
}
for (const p of papers) {
  const cites = (citations[p.id] ?? []).filter((c) => ids.has(c) && c !== p.id);
  if (cites.length) p.cites = cites;
  const file = guidesDir && `${guidesDir}/${p.id}.json`;
  if (file && existsSync(file)) {
    p.guide = true;
    const related = [...new Set((JSON.parse(readFileSync(file, 'utf8')).related ?? []).map((r) => canonical(r.id)))].filter((r) => ids.has(r) && r !== p.id);
    if (related.length) p.related = related;
  }
}

// The glossary: every guide's key terms, grouped by term, so a term can be looked up across papers.
if (guidesDir) {
  const norm = (t) => t.toLowerCase().replace(/\([^)]*\)/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  const byTerm = new Map();
  for (const p of papers.filter((x) => x.guide)) {
    for (const t of JSON.parse(readFileSync(`${guidesDir}/${p.id}.json`, 'utf8')).terms ?? []) {
      const key = norm(t.term);
      if (!key || !t.meaning) continue;
      const row = byTerm.get(key) ?? { term: t.term, key, uses: [] };
      row.uses.push({ id: p.id, meaning: t.meaning });
      byTerm.set(key, row);
    }
  }
  const glossary = [...byTerm.values()].sort((a, b) => a.key.localeCompare(b.key));
  writeFileSync(new URL('../public/glossary.json', import.meta.url), JSON.stringify(glossary) + '\n');
  console.log(`glossary: ${glossary.length} terms from ${papers.filter((x) => x.guide).length} guides`);
}

const out = new URL('../src/assets/papers.json', import.meta.url);
writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString().slice(0, 10), libraryOrigin: origin, subjects, topics, papers, aliases }, null, 1) + '\n');
const withPdf = papers.filter((p) => p.pdfSource).length;
console.log(`${papers.length} papers in ${topics.length} topics; ${withPdf} with a PDF, ${papers.filter((p) => p.abstract).length} with an abstract, ${papers.filter((p) => p.guide).length} with a guide, ${papers.reduce((n, p) => n + (p.cites?.length ?? 0), 0)} citations.`);
