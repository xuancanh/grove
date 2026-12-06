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
const origin = arg('origin', 'https://interview.xuancanh.dev');
if (!libraryDir) throw new Error('--library is required');

const cells = (l) => l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((s) => s.trim());
const strip = (s) => s.replace(/\*\*|`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');
// Same rule as the library's heading ids (src/shared/lib/slug.ts there).
const headingId = (s) => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z]+;/g, '').replace(/[^a-z0-9\s-]/g, '').trim().replace(/\s+/g, '-');
const idSlug = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48).replace(/-$/, '');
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
  topics.push({ id: topicId, label: lines[0].replace(/^#\s*/, '').split(':')[0].trim() });
  const h2s = lines.filter((l) => /^## /.test(l)).map((l) => l.slice(3).trim()).filter((h) => /\(.*\d{4}\)\s*$/.test(h));
  const at = lines.findIndex((l) => /^## The papers at a glance/.test(l));
  let i = lines.findIndex((l, k) => k > at && l.startsWith('| Paper')) + 2;
  for (; i < lines.length && lines[i].startsWith('|'); i++) {
    const m = strip(cells(lines[i])[0]).match(/^(.*?)\s*\((.*)\)\s*$/);
    if (!m) continue;
    const [, short, cite] = m;
    // A row can name two works ("Melnik et al., VLDB 2010; retrospective VLDB 2020"): describe the first.
    const first = cite.match(/([A-Za-z][A-Za-z.\/&' -]*?)\s+(\d{4})/);
    const venue = first?.[1].trim() ?? '';
    const year = first ? +first[2] : null;
    const tableAuthors = first ? cite.slice(0, first.index).replace(/[;,]\s*$/, '').trim() : '';
    // Ids use the row's last year (stable since the first catalog; the PDF search is keyed by them).
    const idYear = +(cite.match(/(\d{4})(?!.*\d{4})/)?.[1] ?? 0) || '';
    const key = short.toLowerCase().split(/[:(]/)[0].trim();
    const heading = h2s.find((h) => h.toLowerCase().startsWith(key)) || h2s.find((h) => h.toLowerCase().includes(key));

    let id = `${idSlug(short)}-${idYear}`;
    const n = seen.get(id) ?? 0;
    seen.set(id, n + 1);
    if (n) id += `-${n + 1}`;

    // Title: the library heading without its "(VENUE YEAR)" (and without a second work joined by "and").
    let title = (heading ?? short).replace(/\s*\([^()]*\d{4}\)\s+and\s+.*$/, '').replace(/\s*\([^()]*\d{4}\)\s*$/, '');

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
      id, short, title, authors, venue, year, topicId,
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

const out = new URL('../src/assets/papers.json', import.meta.url);
writeFileSync(out, JSON.stringify({ generatedAt: new Date().toISOString().slice(0, 10), libraryOrigin: origin, topics, papers }, null, 1) + '\n');
const withPdf = papers.filter((p) => p.pdfSource).length;
console.log(`${papers.length} papers in ${topics.length} topics; ${withPdf} with a PDF, ${papers.filter((p) => p.abstract).length} with an abstract.`);
