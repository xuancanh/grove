/** Partial (exact-words) book highlights: snapping, merging and drawing ranges inside a sentence. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coversSentence, hlRange, pieces, planApply, rangeText, snapToWords } from '../src/lib/highlight-ranges';

const S = 'It is a truth universally acknowledged, that a single man must be in want of a wife.';
const at = (word: string) => ({ start: S.indexOf(word), end: S.indexOf(word) + word.length });

test('snapToWords trims space and widens to whole words', () => {
  const r = at('truth universally');
  assert.deepEqual(snapToWords(S, r.start - 1, r.end + 1), r); // the spaces either side are dropped
  assert.deepEqual(snapToWords(S, r.start + 2, r.end - 3), r);
  assert.equal(snapToWords(S, 2, 3), null);
});

test('hlRange: no offsets means the whole sentence', () => {
  assert.deepEqual(hlRange({}, S.length), { start: 0, end: S.length });
  assert.deepEqual(hlRange({ start: 3, end: 9 }, S.length), { start: 3, end: 9 });
  assert.deepEqual(hlRange({ start: 3, end: 999 }, S.length), { start: 3, end: S.length });
});

test('rangeText shows verse breaks as slashes', () => {
  const verse = 'Tyger Tyger, burning bright, In the forests of the night; ';
  assert.equal(rangeText(verse, { start: 13, end: 40 }), 'burning bright, / In the fore');
  assert.equal(rangeText(verse, { start: 0, end: verse.length }), 'Tyger Tyger, burning bright, / In the forests of the night;');
  assert.ok(coversSentence(verse, { start: 0, end: verse.length - 1 }));
});

test('planApply: inside one highlight retags it, overlaps merge, whole-sentence results drop offsets', () => {
  const a = { id: 'a', ...at('truth universally acknowledged'), note: 'one' };
  const b = { id: 'b', ...at('single man'), note: '' };
  assert.deepEqual(planApply(S, [a, b], at('universally')), { kind: 'retag', target: a });
  const merged = planApply(S, [a, b], { start: at('acknowledged').start, end: at('single').end });
  assert.equal(merged.kind, 'create');
  if (merged.kind === 'create') {
    assert.deepEqual(merged.range, { start: a.start, end: b.end });
    assert.deepEqual(merged.remove.map((h) => h.id), ['a', 'b']);
    assert.equal(merged.note, 'one');
  }
  const whole = planApply(S, [a], { start: 0, end: S.length });
  assert.equal(whole.kind === 'create' && whole.range, null);
  const fresh = planApply(S, [b], at('wife'));
  assert.deepEqual(fresh, { kind: 'create', range: at('wife'), remove: [], note: '' });
});

test('pieces cuts a sentence into plain, highlighted and pending runs', () => {
  const a = { id: 'a', ...at('truth') };
  const runs = pieces(S, [a], at('single man'));
  assert.deepEqual(runs.map((r) => [S.slice(r.start, r.end), r.hl?.id ?? (r.pending ? 'pending' : '')]), [
    ['It is a ', ''],
    ['truth', 'a'],
    [' universally acknowledged, that a ', ''],
    ['single man', 'pending'],
    [' must be in want of a wife.', ''],
  ]);
  assert.equal(runs.map((r) => S.slice(r.start, r.end)).join(''), S);
});
