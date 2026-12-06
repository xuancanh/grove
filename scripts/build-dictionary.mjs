// Builds the SQL for Grove's dictionary: Open English WordNet (CC BY 4.0, https://en-word.net), one row per word with
// its senses ready to show, in the same D1 database as the book indexes.
//
//   gh release download 2025-edition -R globalwordnet/english-wordnet -p 'english-wordnet-2025-json.zip'
//   unzip english-wordnet-2025-json.zip -d wn
//   node scripts/build-dictionary.mjs --wn wn --out dictionary.sql
//   npx wrangler d1 execute grove-catalog --remote --file dictionary.sql
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const arg = (name) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : undefined; };
const dir = arg('wn');
const out = arg('out') ?? 'dictionary.sql';
const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
const POS = { n: 'noun', v: 'verb', a: 'adjective', s: 'adjective', r: 'adverb' };

const synsets = {};
for (const f of readdirSync(dir).filter((f) => /^(noun|verb|adj|adv)\..*\.json$/.test(f))) Object.assign(synsets, JSON.parse(readFileSync(`${dir}/${f}`, 'utf8')));

const rows = new Map();
for (const f of readdirSync(dir).filter((f) => /^entries-.*\.json$/.test(f))) {
  const entries = JSON.parse(readFileSync(`${dir}/${f}`, 'utf8'));
  for (const [lemma, byPos] of Object.entries(entries)) {
    const key = lemma.toLowerCase();
    const entry = rows.get(key) ?? { word: lemma, groups: [] };
    for (const [pos, info] of Object.entries(byPos)) {
      const senses = (info.sense ?? []).map((s) => synsets[s.synset]).filter(Boolean).slice(0, 8).map((ss) => ({
        def: ss.definition?.[0] ?? '',
        ex: (ss.example ?? []).slice(0, 2).map((e) => (typeof e === 'string' ? e : e.text ?? '')).filter(Boolean),
        syn: (ss.members ?? []).filter((m) => m.toLowerCase() !== key).slice(0, 6),
      })).filter((s) => s.def);
      if (!senses.length) continue;
      const group = { pos: POS[pos] ?? pos, ipa: info.pronunciation?.[0]?.value, senses };
      const same = entry.groups.find((g) => g.pos === group.pos);
      if (same) same.senses.push(...senses.filter((s) => !same.senses.some((x) => x.def === s.def)));
      else entry.groups.push(group);
    }
    if (entry.groups.length) rows.set(key, entry);
  }
}

const lines = ['DROP TABLE IF EXISTS wn_words;', 'CREATE TABLE wn_words (word TEXT PRIMARY KEY, data TEXT NOT NULL);'];
let batch = [], bytes = 0;
const flush = () => { if (batch.length) lines.push(`INSERT INTO wn_words VALUES\n${batch.join(',\n')};`); batch = []; bytes = 0; };
for (const [key, entry] of rows) {
  const row = `(${q(key)},${q(JSON.stringify(entry))})`;
  if (bytes + row.length > 80_000) flush();
  batch.push(row);
  bytes += row.length + 2;
}
flush();
writeFileSync(out, lines.join('\n') + '\n');
console.log(`${rows.size} words written to ${out}`);
