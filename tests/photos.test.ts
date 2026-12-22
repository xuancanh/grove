// Which pictures keep their colours on a dark page. The numbers are read from real figures in the catalogue.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinTiles, keepsColours, lookOf, photosWithin } from '../src/lib/papers/photos';
import type { Region } from '../src/lib/papers/reflow';

const look = (light: number, pale: number, dark: number, flat: number, colours: number) => ({ light, pale, dark, flat, colours });

test('photos and dark pictures keep their colours', () => {
  assert.ok(keepsColours(look(0.07, 0.20, 0.43, 0.05, 63)), 'a circuit board');
  assert.ok(keepsColours(look(0.38, 0.53, 0.13, 0.29, 46)), 'photos of racks set on white');
  assert.ok(keepsColours(look(0.00, 0.17, 0.12, 0.07, 8)), 'grey faces');
  assert.ok(keepsColours(look(0.06, 0.12, 0.69, 0.32, 47)), 'a dark rack');
  assert.ok(keepsColours(look(0.01, 0.05, 0.69, 0.70, 10)), 'a dark screenshot');
});

test('diagrams, charts, badges and scanned text are inverted', () => {
  assert.ok(!keepsColours(look(0.71, 0.80, 0.06, 0.68, 3)), 'a diagram on white');
  assert.ok(!keepsColours(look(0.00, 0.76, 0.11, 0.52, 9)), 'nested coloured boxes');
  assert.ok(!keepsColours(look(0.51, 0.54, 0.11, 0.77, 7)), 'a pie chart');
  assert.ok(!keepsColours(look(0.26, 0.32, 0.51, 0.37, 8)), 'a round badge');
  assert.ok(!keepsColours(look(0.05, 0.66, 0.02, 0.12, 13)), 'a shaded pale shape in a diagram');
  assert.ok(!keepsColours(look(0.02, 0.88, 0.08, 0.12, 6)), 'text scanned on grey paper');
});

test('pixels: a flat white page and a noisy picture', () => {
  const w = 64, h = 64, white = new Uint8ClampedArray(w * h * 4).fill(255), noise = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < noise.length; i++) noise[i] = (i * 7919 + (i >> 5) * 104729) % 256;
  assert.deepEqual(lookOf(white, w, h), { light: 1, pale: 1, dark: 0, flat: 1, colours: 1 });
  assert.ok(keepsColours(lookOf(noise, w, h)));
});

test('strips of one picture are joined, separate pictures are not, and icons are dropped', () => {
  const strips: Region[] = [[10, 10, 110, 40], [10, 40, 110, 70], [10, 70, 110, 100]];
  assert.deepEqual(joinTiles(strips), [[10, 10, 110, 100]]);
  assert.equal(joinTiles([[10, 10, 60, 60], [100, 10, 150, 60]]).length, 2);
  assert.equal(joinTiles([[10, 10, 20, 20]]).length, 0);
});

test('a photo pasted into a white figure is found, and flat boxes beside it are not', () => {
  const w = 200, h = 120, px = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 24; y < 96; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (x >= 16 && x < 96) for (let c = 0; c < 3; c++) px[i + c] = (x * (37 + c * 11) + y * (53 + c * 7)) % 200;
      if (x >= 120 && x < 184) { px[i] = 180; px[i + 1] = 200; px[i + 2] = 240; }
    }
  }
  assert.deepEqual(photosWithin(px, w, h, 8, 40), [[16, 24, 96, 96]]);
});
