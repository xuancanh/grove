/** Reflow: figure crops. What counts as drawn, how a crop is fitted to its figure, and a synthetic page end to end. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { drawnBoxes, fitRegion, nearestBlock, reflowPage, type OpsLike, type Region } from '../src/lib/papers/reflow';

// Operator codes for the fake pages (any distinct numbers do; pdf.js passes its own OPS).
const OPS = {
  save: 1, restore: 2, transform: 3, constructPath: 4, endPath: 5, fill: 6, eoFill: 7, stroke: 8, closeStroke: 9, clip: 10, eoClip: 11,
  setGState: 12, setFillRGBColor: 13, setStrokeRGBColor: 14, paintFormXObjectBegin: 15, paintFormXObjectEnd: 16, paintImageXObject: 17,
  paintInlineImageXObject: 18, paintImageMaskXObject: 19, paintImageXObjectRepeat: 20, paintSolidColorImageMask: 21, beginGroup: 22,
  endGroup: 23, beginText: 24, setTextMatrix: 25, moveText: 26, showText: 27, setFillTransparent: 28,
} satisfies OpsLike;
const W = 612, H = 792;
type Op = [number, unknown[] | null];
/** A rectangle in top-left page coordinates as pdf.js gives it: [paint op, path, minMax in PDF space (y up)]. */
const rect = (paint: number, [x0, y0, x1, y1]: Region): Op => [OPS.constructPath, [paint, null, [x0, H - y1, x1, H - y0]]];
const fakePage = (ops: Op[], text: { str: string; x: number; y: number; size: number; font?: string; w?: number }[] = []) => ({
  view: [0, 0, W, H],
  pageNumber: 3,
  getViewport: () => ({ width: W, height: H }),
  getTextContent: async () => ({
    items: text.map((t) => ({ str: t.str, transform: [t.size, 0, 0, t.size, t.x, H - t.y], width: t.w ?? t.str.length * t.size * 0.5, height: t.size, fontName: t.font ?? 'f1' })),
    styles: {},
  }),
  getOperatorList: async () => ({ fnArray: ops.map((o) => o[0]), argsArray: ops.map((o) => o[1]) }),
  commonObjs: { get: (id: string) => ({ name: id === 'fb' ? 'Times-Bold' : id === 'fs' ? 'Helvetica' : 'Times-Roman' }) },
});

test('drawnBoxes: white and transparent paint is not drawn, clips cut boxes, text a clip hides is reported', async () => {
  const page = fakePage([
    [OPS.save, null],
    [OPS.setFillRGBColor, ['#ffffff']], rect(OPS.fill, [0, 0, 612, 300]), // a white background: not drawn
    [OPS.setGState, [[['ca', 0]]]], [OPS.setFillRGBColor, ['#000000']], rect(OPS.eoFill, [10, 10, 50, 50]), // fully transparent
    [OPS.restore, null],
    rect(OPS.stroke, [100, 100, 200, 150]), // drawn
    [OPS.paintFormXObjectBegin, [null, null]], // a chart placed whole
    [OPS.clip, null], rect(OPS.endPath, [300, 300, 400, 400]), // a clip, not drawn
    rect(OPS.fill, [350, 350, 500, 500]), // cut by the clip
    [OPS.beginText, null], [OPS.setTextMatrix, [[1, 0, 0, 1, 450, H - 450]]], [OPS.showText, [['x']]], // outside the clip: hidden
    [OPS.beginText, null], [OPS.setTextMatrix, [[1, 0, 0, 1, 320, H - 320]]], [OPS.showText, [['y']]], // inside: shown
    [OPS.paintFormXObjectEnd, null],
    // A clip the page's own content sets does not hide text (viewers do not all honour it).
    [OPS.save, null], [OPS.clip, null], rect(OPS.endPath, [0, 0, 100, 100]),
    [OPS.beginText, null], [OPS.setTextMatrix, [[1, 0, 0, 1, 300, H - 700]]], [OPS.showText, [['z']]],
    [OPS.restore, null],
    [OPS.setStrokeRGBColor, ['#fefefe']], rect(OPS.stroke, [0, 600, 612, 601]), // a white rule: not drawn
  ]);
  const d = await drawnBoxes(page, OPS, H);
  assert.deepEqual(d.boxes.map((b) => b.map(Math.round)), [[100, 100, 200, 150], [350, 350, 400, 400]]);
  assert.deepEqual(d.hidden.map((p) => p.map(Math.round)), [[450, 450]]);
});

test('fitRegion: completes a drawing the edge cuts, but never grows over prose', () => {
  const parts = { drawn: [[100, 100, 300, 200], [290, 120, 330, 160]] as Region[], soft: [[95, 195, 180, 212]] as Region[], hard: [[60, 220, 540, 230]] as Region[], body: 10, W, H };
  // The second drawing and the label the bottom edge cuts are taken in; the prose line under them is not.
  const r = fitRegion([100, 100, 300, 200], parts)!;
  assert.ok(r[2] >= 330 && r[3] >= 212 && r[3] < 220, `completed: ${r}`);
  assert.ok(r[0] <= 95 && r[0] >= 90, `label at the left: ${r}`);
});

test('fitRegion: cuts away prose at its edge, keeps a sentence the figure surrounds, and shrinks to its content', () => {
  // A crop that ran over a line of prose above the figure, and a white margin under it.
  const parts = {
    drawn: [[100, 120, 400, 300], [100, 120, 101, 300]] as Region[],
    soft: [] as Region[],
    hard: [[60, 90, 540, 100], [150, 200, 350, 210]] as Region[], // prose above; a sentence inside the drawing
    body: 10, W, H,
  };
  const r = fitRegion([60, 80, 540, 360], parts)!;
  assert.ok(r[1] > 100 && r[1] <= 120, `prose above cut away: ${r}`);
  assert.ok(r[3] < 305 && r[2] < 405 && r[0] > 95, `tight: ${r}`);
  // Nothing inside: no crop.
  assert.equal(fitRegion([10, 10, 50, 50], { drawn: [], soft: [], hard: [], body: 10, W, H }), null);
});

test('nearestBlock: takes the content next to a caption and stops at a wide gap', () => {
  const pieces: Region[] = [[100, 300, 400, 310], [100, 312, 400, 322], [100, 324, 400, 334], [100, 400, 400, 410]];
  // Under a caption at y = 295: the three close rows, not the line after the gap.
  assert.deepEqual(nearestBlock([90, 296, 410, 500], pieces, 'top', 10), [100, 300, 400, 334]);
  // Over a caption at y = 340: the same rows, stepping up from it.
  assert.deepEqual(nearestBlock([90, 250, 410, 340], pieces, 'bottom', 10), [100, 300, 400, 334]);
  // Over a caption far below the rows: nothing near enough.
  assert.equal(nearestBlock([90, 250, 410, 395], pieces, 'bottom', 10), null);
  assert.equal(nearestBlock([90, 600, 410, 700], pieces, 'top', 10), null);
});

test('reflowPage: a chart on a white background gets a tight crop with its labels, and the prose around it stays text', async () => {
  const prose = 'the quick brown fox jumps over the lazy dog and then keeps running along the river bank for a while';
  const text = [
    ...Array.from({ length: 8 }, (_, k) => ({ str: prose, x: 72, y: 100 + k * 12, size: 10, w: 468 })),
    // The chart's labels: tick values under the axis and its title.
    { str: '0', x: 150, y: 372, size: 7, font: 'fs' }, { str: '10', x: 300, y: 372, size: 7, font: 'fs' }, { str: '20', x: 450, y: 372, size: 7, font: 'fs' },
    { str: 'Time (s)', x: 280, y: 384, size: 8, font: 'fs' },
    { str: 'Figure 1: Latency over time.', x: 230, y: 404, size: 9, font: 'fb', w: 150 },
    ...Array.from({ length: 8 }, (_, k) => ({ str: prose, x: 72, y: 430 + k * 12, size: 10, w: 468 })),
  ];
  const ops: Op[] = [
    // A chart pasted with a white background far larger than the chart.
    [OPS.save, null], [OPS.setFillRGBColor, ['#ffffff']], rect(OPS.fill, [60, 190, 552, 398]), [OPS.restore, null],
    rect(OPS.stroke, [150, 240, 460, 362]), rect(OPS.fill, [180, 300, 200, 362]), rect(OPS.fill, [260, 280, 280, 362]),
  ];
  const blocks = await reflowPage(fakePage(ops, text), OPS, { body: 10 });
  const cap = blocks.find((b) => b.type === 'caption');
  assert.ok(cap?.region, 'the caption has a picture');
  const [x0, y0, x1, y1] = cap.region;
  assert.ok(y0 > 225 && y0 < 240 && x0 > 140 && x1 < 470, `not the white background: ${cap.region}`);
  assert.ok(y1 >= 386 && y1 < 396, `takes the labels, stops before the caption: ${cap.region}`);
  const paras = blocks.filter((b) => b.type === 'p');
  assert.ok(paras.length >= 2 && paras.every((b) => !/Time \(s\)|\b20\b/.test(b.text)), 'labels are not text');
  assert.ok(paras.reduce((n, b) => n + b.text.length, 0) > prose.length * 15, 'the prose is all there');
});

test('reflowPage: panels side by side under one caption make one figure; a caption takes its own figure, not its neighbour\'s', async () => {
  const prose = 'the quick brown fox jumps over the lazy dog and then keeps running along the river bank for a while';
  const text = [
    ...Array.from({ length: 6 }, (_, k) => ({ str: prose, x: 72, y: 100 + k * 12, size: 10, w: 468 })),
    { str: '(a) Reads', x: 150, y: 330, size: 8, font: 'fs' }, { str: '(b) Writes', x: 400, y: 330, size: 8, font: 'fs' },
    { str: 'Figure 2: Throughput of reads and writes.', x: 200, y: 350, size: 9, font: 'fb', w: 210 },
    ...Array.from({ length: 4 }, (_, k) => ({ str: prose, x: 72, y: 380 + k * 12, size: 10, w: 468 })),
    { str: 'Figure 3: A second chart under the text.', x: 200, y: 640, size: 9, font: 'fb', w: 210 },
  ];
  const ops: Op[] = [
    rect(OPS.stroke, [72, 200, 290, 320]), rect(OPS.fill, [100, 250, 130, 320]),
    rect(OPS.stroke, [322, 200, 540, 320]), rect(OPS.fill, [350, 260, 380, 320]),
    rect(OPS.stroke, [150, 470, 460, 625]),
  ];
  const blocks = await reflowPage(fakePage(ops, text), OPS, { body: 10 });
  const caps = blocks.filter((b) => b.type === 'caption');
  assert.equal(caps.length, 2);
  const [f2, f3] = caps.map((c) => c.region!);
  assert.ok(f2[0] < 75 && f2[2] > 537 && f2[3] >= 330 && f2[3] < 342, `both panels and their labels: ${f2}`);
  assert.ok(f3[1] > 465 && f3[1] < 472 && f3[3] < 632, `figure 3 is the chart above its caption: ${f3}`);
  assert.equal(blocks.filter((b) => b.type === 'figure').length, 0, 'no panel left over as a figure of its own');
});

test('reflowPage: a table set without rules under its caption is cropped to its rows, and a long cell does not end it', async () => {
  const prose = 'the quick brown fox jumps over the lazy dog and then keeps running along the river bank for a while';
  const row = (y: number, cells: string[]) => cells.map((str, k) => ({ str, x: 100 + k * 150, y, size: 8, w: str.length * 4 }));
  const text = [
    ...Array.from({ length: 6 }, (_, k) => ({ str: prose, x: 72, y: 100 + k * 12, size: 10, w: 468 })),
    { str: 'Table 1: Systems compared.', x: 240, y: 190, size: 9, font: 'fb', w: 130 },
    ...row(210, ['System', 'Latency', 'Notes']),
    ...row(222, ['Alpha', '12 ms', 'fast']),
    ...row(234, ['Beta', '30 ms', 'the slowest of all the systems we tried']),
    ...row(246, ['Gamma', '18 ms', 'n/a']),
    ...Array.from({ length: 6 }, (_, k) => ({ str: prose, x: 72, y: 280 + k * 12, size: 10, w: 468 })),
  ];
  const blocks = await reflowPage(fakePage([], text), OPS, { body: 10 });
  const cap = blocks.find((b) => b.type === 'caption');
  assert.ok(cap?.region, 'the table has a picture');
  const [, y0, , y1] = cap.region;
  assert.ok(y0 > 192 && y0 < 205 && y1 >= 248 && y1 < 265, `the rows only: ${cap.region}`);
  assert.ok(blocks.filter((b) => b.type === 'p').every((b) => !/Gamma|12 ms/.test(b.text)), 'cells are not text');
});
