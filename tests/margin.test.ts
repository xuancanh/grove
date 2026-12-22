// Writing on the page: opened space, ink, tracing a symbol, matching a cited passage, reading aloud.
import 'fake-indexeddb/auto';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanRow, cutAt, findCut, flatPoint, gapBox, pieces, shownHeight, shownY, type Cut } from '../src/lib/papers/space';
import { bounds, joins, replayPlan, strokePath, thin, touches, type Sketch, type Stroke } from '../src/lib/papers/ink';
import { breaths, sentences, spoken } from '../src/lib/papers/sentences';
import { isSymbol, spells, traceTerm } from '../src/lib/papers/trace';
import { goodMatch, rankPassages } from '../src/lib/papers/passage';
import { _resetPapersDb, addAnnotation, annotationsFor, gapsFor, getState, inkFor, moveAliasedPapers, notesMarkdown, saveMargin, type Gap } from '../src/lib/papers/store';

const near = (a: number, b: number, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test('opened space pushes what is below it down, and every place maps back', () => {
  const cuts: Cut[] = [{ id: 'b', y: 0.6, h: 0.3 }, { id: 'a', y: 0.2, y2: 0.25, h: 0.1 }];
  near(shownHeight(cuts), 1.4);
  near(shownY(cuts, 0.1, 0.1), 0.1);
  near(shownY(cuts, 0.1, 0.22), 0.32);
  near(shownY(cuts, 0.9, 0.22), 0.22);
  near(shownY(cuts, 0.1, 0.9), 1.3);
  for (const x of [0.1, 0.49, 0.5, 0.95]) for (const y of [0, 0.19, 0.21, 0.24, 0.26, 0.59, 0.61, 0.99]) {
    const back = flatPoint(cuts, x, shownY(cuts, x, y));
    assert.equal(back.gap, undefined);
    near(back.y, y);
  }
  const g = gapBox(cuts, 'a');
  near(g.top, 0.25); near(g.height, 0.05);
  assert.equal(flatPoint(cuts, 0.1, 0.27).gap, 'a');
  near(flatPoint(cuts, 0.1, 0.27).by!, 0.02);
  near(gapBox(cuts, 'b').top, 0.7); near(gapBox(cuts, 'b').height, 0.3);
  assert.equal(flatPoint(cuts, 0.9, 0.75).gap, 'b');
});

test('a cut page falls into pieces that cover it once', () => {
  const cuts: Cut[] = [{ id: 'a', y: 0.2, y2: 0.25, h: 0.1 }, { id: 'b', y: 0.6, h: 0.3 }];
  const p = pieces(cuts);
  assert.equal(p.length, 3);
  assert.deepEqual(p.map((k) => k.from), [[0, 0], [0.2, 0.25], [0.6, 0.6]]);
  assert.deepEqual(p.map((k) => k.to), [[0.2, 0.25], [0.6, 0.6], [1, 1]]);
  near(p[2].push[0], 0.4); near(p[1].push[1], 0.1);
  assert.equal(pieces([]).length, 1);
  near(cutAt(cuts[0], 0.7), 0.25);
});

test('the cut lands between lines, not through them', () => {
  // Lines of 8 rows with 4 blank rows between.
  const ink = Array.from({ length: 120 }, (_, i) => (i % 12 < 8 ? 30 : 0));
  const at = cleanRow(ink, 27, 10);
  assert.ok(ink[Math.round(at)] === 0, `row ${at}`);
  near(at, 21.5);
  assert.equal(cleanRow([5, 5, 3, 5, 5, 5], 3, 2), 2);
});

test('two columns are each cut between their own lines', () => {
  const w = 200, h = 240, px = new Uint8ClampedArray(w * h * 4).fill(255);
  const line = (x0: number, x1: number, y0: number) => { for (let y = y0; y < y0 + 5; y++) for (let x = x0; x < x1; x++) px.set([0, 0, 0, 255], (y * w + x) * 4); };
  for (let y = 4; y < 230; y += 9) { line(10, 92, y); line(108, 190, y + 4 > 232 ? y : y + 4); }
  const c = findCut(px, w, h, 0.5, 0.2);
  const blank = (y: number, a: number, b: number) => { const row = Math.round(y * h); for (let x = a; x < b; x++) if (px[(row * w + x) * 4] < 200) return false; return true; };
  assert.ok(c.y2 != null, 'cut in two');
  assert.ok(blank(c.y, 10, 92) && blank(c.y2!, 108, 190));
  assert.ok(Math.abs(c.y - 0.5) < 0.04);
});

const stroke = (points: number[], id = 's'): Stroke => ({ id, tool: 'pen', colour: 'ink', width: 0.002, points, ms: 300 });
test('strokes: thinning, bounds, paths and the eraser', () => {
  const dense = Array.from({ length: 200 }, (_, i) => [i / 10000, 0.5]).flat();
  const t = thin(dense);
  assert.ok(t.length < dense.length / 4);
  near(t[t.length - 2], 0.0199);
  assert.deepEqual(bounds([stroke([0.1, 0.2, 0.3, 0.1])]), { x: 0.1, y: 0.1, w: 0.19999999999999998, h: 0.1 });
  assert.match(strokePath([0.1, 0.1, 0.2, 0.2, 0.3, 0.1, 0.4, 0.2]), /^M100\.0 100\.0Q.*L400\.0 200\.0$/);
  assert.ok(strokePath([0.1, 0.1]).length > 5, 'a dot is drawn');
  assert.ok(touches(stroke([0.1, 0.1, 0.5, 0.1]), 0.3, 0.105, 0.01), 'between two points');
  assert.ok(!touches(stroke([0.1, 0.1, 0.5, 0.1]), 0.3, 0.15, 0.01));
});

const sketch = (over: Partial<Sketch> = {}): Sketch => ({ id: 'k', paperId: 'p', page: 2, strokes: [stroke([0.1, 0.1, 0.2, 0.1])], near: 'the quorum', label: '', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z', ...over });
test('strokes close in time and place make one sketch', () => {
  const now = Date.parse('2026-01-01T00:00:10.000Z');
  assert.ok(joins(sketch(), { page: 2 }, stroke([0.22, 0.12, 0.25, 0.12]), now));
  assert.ok(!joins(sketch(), { page: 2 }, stroke([0.8, 0.9]), now), 'far away');
  assert.ok(!joins(sketch(), { page: 2, gap: 'g' }, stroke([0.22, 0.12]), now), 'in opened space');
  assert.ok(!joins(sketch(), { page: 2 }, stroke([0.22, 0.12]), now + 100_000), 'much later');
  const plan = replayPlan(Array.from({ length: 100 }, () => ({ ms: 2000 })));
  assert.ok(plan[99].at + plan[99].ms <= 12_050);
});

test('sentences keep abbreviations and numbers whole', () => {
  assert.deepEqual(sentences('We follow Lamport et al. [3] here. See Fig. 2 for details, e.g. The Ring. It costs 3.5 ms. Done.'),
    ['We follow Lamport et al. [3] here.', 'See Fig. 2 for details, e.g. The Ring.', 'It costs 3.5 ms.', 'Done.']);
  assert.equal(spoken('Raft [12, 14] is simpler, i.e., easier (see Fig. 3) than Paxos et al. [Lam98].'), 'Raft is simpler, that is, easier (see Figure 3) than Paxos and others.');
  const long = 'one two three, '.repeat(40);
  const b = breaths(long);
  assert.ok(b.every((s) => s.length <= 220));
  assert.equal(b.join(' ').replace(/\s+/g, ' ').trim(), long.trim());
});

test('a symbol is traced to the sentence that defines it', () => {
  const pages = [
    'We study quorums. A write must reach W replicas. Let W be the number of replicas that acknowledge a write, and let R be the read quorum.',
    'When R + W > N the quorums overlap. Workers with W = 1 are fast. WAL entries are flushed.',
  ];
  const t = traceTerm(pages, 'W');
  assert.equal(t.uses.length, 4);
  assert.match(t.definition!.text, /^Let W be/);
  assert.equal(t.definition!.text.slice(t.definition!.from, t.definition!.to), 'W');
  assert.equal(traceTerm(pages, 'θ').uses.length, 0);
});

test('abbreviations are traced to their long form, words in any case', () => {
  const pages = ['LSM trees are common. The Log-Structured Merge (LSM) tree batches writes.', 'An lsm is not matched. Compactions run in the background; compaction is costly.'];
  assert.match(traceTerm(pages, 'LSM').definition!.text, /^The Log-Structured/);
  assert.equal(traceTerm(pages, 'compaction').uses.length, 1);
  assert.ok(spells('low latency queue', 'LLQ') && spells('Quality of Service', 'QoS') && !spells('the system', 'LLQ'));
  assert.equal(traceTerm(['There is a gap. The set a = 3 holds.'], 'a').uses.length, 1);
  const odd = String.fromCharCode(0x1f);
  assert.ok(isSymbol(odd));
  assert.match(traceTerm([`Delays raise ${odd} at times.`, `Define the instantaneous error bound as ${odd}, which is half of the interval.`], odd).definition!.text, /^Define/);
  assert.match(traceTerm(['We refer to these as Paxos writes. It is called Paxos.'], 'Paxos').definition!.text, /^It is called/);
  assert.equal(traceTerm(['Call TT.now() first. TT. now () is slow.'], 'TT.now()').uses.length, 2);
  assert.ok(isSymbol('θ') && isSymbol('k') && isSymbol('x1') && !isSymbol('a') && !isSymbol('the') && !isSymbol('I'));
});

test('the cited passage is the one that shares the rare words', () => {
  const pages = [
    'Bigtable is a distributed storage system. It is used by many products at Google.',
    'Each tablet is assigned to one tablet server at a time. The master keeps track of live tablet servers. Bloom filters reduce the number of disk seeks for reads.',
    'We thank our reviewers for comments on earlier drafts of the text.',
  ];
  const r = rankPassages('Following Bigtable [7], we keep Bloom filters in memory to avoid disk seeks.', pages, { title: 'Bigtable: A Distributed Storage System' });
  assert.equal(r[0].page, 2);
  assert.match(r[0].text, /Bloom filters/);
  assert.ok(goodMatch(r[0]));
  assert.ok(!goodMatch(rankPassages('Others explored galaxies and telescopes.', pages)[0]));
});

test('ink and opened space are kept on the device, move with a merged paper and are exported', async () => {
  await _resetPapersDb();
  const gap: Gap = { id: 'g', paperId: 'old', page: 3, y: 0.4, h: 0.2, folded: false, note: 'So f is monotone.', near: 'Lemma 2 holds.', createdAt: '', updatedAt: '' };
  await saveMargin({ ink: { k: sketch({ paperId: 'old', label: 'quorum picture' }) }, gaps: { g: gap } });
  assert.equal((await getState('old'))?.status, 'reading');
  await moveAliasedPapers({ old: 'new' });
  const ink = await inkFor('new'), gaps = await gapsFor('new');
  assert.equal(ink.length, 1); assert.equal(gaps.length, 1);
  const md = notesMarkdown({ title: 'T', authors: 'A', venue: 'V', year: 2020 }, '', [], { ink, gaps });
  assert.match(md, /## In the margin/); assert.match(md, /So f is monotone/); assert.match(md, /Drawing: quorum picture/);
  await saveMargin({ ink: { k: null }, gaps: { g: null } });
  assert.equal((await inkFor('new')).length + (await gapsFor('new')).length, 0);
});

test('two highlights without rectangles on one page can be listed', async () => {
  await _resetPapersDb();
  for (const text of ['one', 'two']) await addAnnotation({ paperId: 'p', page: 1, rects: [], text, tag: 'key' });
  assert.equal((await annotationsFor('p')).length, 2);
});
