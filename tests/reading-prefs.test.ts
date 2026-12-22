/** Reading settings: contrast of every page colour, and choices carried over from the separate book and paper settings. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_PREFS, PALETTES, resolvePrefs } from '../src/lib/reading-prefs';
import { tapZone } from '../src/hooks/useSwipe';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

test('every reading theme: text at 7:1 or more, quiet labels at 4.5:1 or more', () => {
  for (const [name, p] of Object.entries(PALETTES)) {
    assert.ok(contrast(p.ink, p.page) >= 7, `${name} ink ${contrast(p.ink, p.page).toFixed(2)}`);
    for (const on of [p.page, p.surface]) for (const ink of [p.ink2, p.ink3]) assert.ok(contrast(ink, on) >= 4.5, `${name} ${ink} on ${on}: ${contrast(ink, on).toFixed(2)}`);
  }
});

test('every app theme: labels at 4.5:1 or more on its backgrounds', () => {
  const css = readFileSync('src/index.css', 'utf8');
  const themes = [...css.matchAll(/data-theme="(\w+)"\] \{\s*--bg([\s\S]*?)\n\}/g)];
  assert.equal(themes.length, 5);
  for (const [, name, body] of themes) {
    const v = Object.fromEntries([...`--bg${body}`.matchAll(/(--[\w-]+): (#[0-9A-Fa-f]{6})/g)].map((m) => [m[1], m[2]]));
    for (const on of ['--bg', '--surface', '--page']) for (const ink of ['--ink', '--ink-2', '--ink-3']) assert.ok(contrast(v[ink], v[on]) >= 4.5, `${name} ${ink} on ${on}: ${contrast(v[ink], v[on]).toFixed(2)}`);
  }
});

test('older book and paper settings carry over, and bad values fall back', () => {
  assert.deepEqual(resolvePrefs(null, null, null), DEFAULT_PREFS);
  const both = resolvePrefs(null, { theme: 'night', font: 'serif', size: 1.2, layout: 'spread' }, { theme: 'sepia', font: 'lora', size: 1, justify: true });
  assert.equal(both.theme, 'night');
  assert.equal(both.font, 'lora');
  assert.equal(both.size, 1.2);
  assert.equal(both.layout, 'spread');
  assert.equal(both.justify, true);
  assert.equal(resolvePrefs(null, { font: 'sans', size: 19 }, null).font, 'hanken');
  assert.equal(resolvePrefs(null, { size: 19 }, null).size, 1);
  assert.deepEqual(resolvePrefs({ font: 'comic', size: 40, theme: 3, width: 'x', lineHeight: -1 }, null, null), { ...DEFAULT_PREFS, size: 2 });
  assert.equal(resolvePrefs({ theme: 'black' }, { theme: 'white' }, null).theme, 'black');
});

test('taps turn the page at the sides only', () => {
  assert.equal(tapZone(20, 390), -1);
  assert.equal(tapZone(195, 390), 0);
  assert.equal(tapZone(360, 390), 1);
});
