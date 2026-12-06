// Finds which catalog papers each paper cites, from the reference lists in the PDFs' text.
//
//   node scripts/build-paper-citations.mjs --text <dir of <id>.json page texts> [--out papers-sources/citations.json]
//
// A citation counts when a cited paper's title (or its title after "Name:") appears in the citing paper's reference
// section. Titles shorter than 18 letters are skipped to avoid false matches, and a paper cannot cite a later one.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const textDir = arg('text');
const outFile = arg('out', new URL('../papers-sources/citations.json', import.meta.url).pathname);
if (!textDir) throw new Error('--text is required');

const norm = (s) => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]/g, '');
const { papers } = JSON.parse(readFileSync(new URL('../src/assets/papers.json', import.meta.url), 'utf8'));

const variants = new Map(papers.map((p) => {
  const v = new Set([norm(p.title)]);
  const after = p.title.split(/:\s+/).slice(1).join(' ');
  if (after) v.add(norm(after));
  return [p.id, [...v].filter((t) => t.length >= 18)];
}));

const references = (pages) => {
  const text = pages.map((p) => p.text).join('\n');
  const re = /(^|\n)\s*(\d+\.?\s*|[IVX]+\.?\s*)?(references|bibliography|works cited|literature cited)\s*(\n|$)/gi;
  let at = -1;
  for (let m; (m = re.exec(text)); ) at = m.index;
  return norm(at >= 0 ? text.slice(at) : text.slice(Math.floor(text.length * 0.8)));
};

const out = {};
let edges = 0;
for (const p of papers) {
  const file = `${textDir}/${p.id}.json`;
  if (!existsSync(file)) continue;
  const refs = references(JSON.parse(readFileSync(file, 'utf8')).pages);
  const cites = papers
    .filter((q) => q.id !== p.id && (!p.year || !q.year || q.year <= p.year + 1))
    .filter((q) => variants.get(q.id).some((t) => refs.includes(t)))
    .map((q) => q.id);
  if (cites.length) { out[p.id] = cites; edges += cites.length; }
}
writeFileSync(outFile, JSON.stringify(out, null, 1) + '\n');
console.log(`${edges} citations among ${papers.length} papers; ${Object.keys(out).length} papers cite another catalog paper.`);
