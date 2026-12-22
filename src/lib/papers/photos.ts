/**
 * Photos on dark pages. A dark page is the printed one inverted, which suits text, charts and diagrams but turns a
 * photo into a negative. This finds the pictures on a page that should keep their own colours, by looking at where
 * images are placed (drawnBoxes) and at their pixels once the page has been drawn.
 */
import { drawnBoxes, type OpsLike, type PageLike, type Region } from './reflow';

/** What a picture's pixels look like, all as shares of the picture. */
export interface Look { light: number; pale: number; dark: number; flat: number; colours: number }

/** Reads a picture on a grid of points: how much is white, how much is dark, how much is one flat colour. */
export function lookOf(px: Uint8ClampedArray, w: number, h: number): Look {
  const step = Math.max(1, Math.floor(Math.sqrt((w * h) / 12000)));
  let n = 0, light = 0, pale = 0, dark = 0, flat = 0;
  const seen = new Map<number, number>();
  for (let y = 0; y < h - 2; y += step) {
    for (let x = 0; x < w - 2; x += step) {
      const i = (y * w + x) * 4;
      const r = px[i], g = px[i + 1], b = px[i + 2];
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      n++;
      if (Math.min(r, g, b) >= 236) light++;
      if (lum >= 185) pale++;
      if (lum < 90) dark++;
      const same = (j: number) => Math.abs(px[j] - r) + Math.abs(px[j + 1] - g) + Math.abs(px[j + 2] - b) <= 2;
      if (same(i + 8) && same(i + w * 8)) flat++;
      const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
      seen.set(key, (seen.get(key) ?? 0) + 1);
    }
  }
  if (!n) return { light: 1, pale: 1, dark: 0, flat: 1, colours: 0 };
  // How many different colours it takes to cover 80% of the picture.
  let sum = 0, colours = 0;
  for (const c of [...seen.values()].sort((a, b) => b - a)) { if (sum >= n * 0.8) break; sum += c; colours++; }
  return { light: light / n, pale: pale / n, dark: dark / n, flat: flat / n, colours };
}

/** Smallest side of a picture worth a look, in points: icons and rules are left inverted. */
const MIN_SIDE = 24;

/** The pictures on a page, in points: strips and tiles of one picture joined back together. */
export function joinTiles(images: Iterable<Region>): Region[] {
  const near = (a: number, b: number) => Math.abs(a - b) <= 1.5;
  const out = [...images].map((r) => [...r] as Region).filter((r) => r[2] - r[0] > 0.5 && r[3] - r[1] > 0.5);
  for (let again = out.length < 400; again;) {
    again = false;
    for (let i = 0; i < out.length; i++) {
      for (let j = out.length - 1; j > i; j--) {
        const a = out[i], b = out[j];
        const stacked = near(a[0], b[0]) && near(a[2], b[2]) && (near(a[3], b[1]) || near(b[3], a[1]));
        const beside = near(a[1], b[1]) && near(a[3], b[3]) && (near(a[2], b[0]) || near(b[2], a[0]));
        const same = near(a[0], b[0]) && near(a[1], b[1]) && near(a[2], b[2]) && near(a[3], b[3]);
        if (!stacked && !beside && !same) continue;
        out[i] = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
        out.splice(j, 1);
        again = true;
      }
    }
  }
  return out.filter((r) => r[2] - r[0] >= MIN_SIDE && r[3] - r[1] >= MIN_SIDE);
}

/**
 * Whether a picture keeps its colours on a dark page. Photos and renders have hardly any flat colour, or a great many
 * colours; dark screenshots would glare when inverted. Diagrams and charts sit on white or in flat boxes, and a scan
 * of text is pale all over with specks of ink. (Shares set by looking at some 200 pictures from the catalogue.)
 */
export function keepsColours(look: Look): boolean {
  const { light, pale, dark, flat, colours } = look;
  if (light >= 0.55 || pale >= 0.8) return false;
  if (dark > 0.55 || colours >= 40 || (dark > 0.3 && colours >= 12)) return true;
  return light < 0.3 && ((flat < 0.2 && dark >= 0.05) || (flat < 0.25 && colours >= 12 && pale < 0.6));
}

/**
 * Photos set inside a larger picture (a figure pasted as one image, half photos and half diagram), in its pixels.
 * The picture is cut into small cells; cells with neither white paper nor flat colour are gathered into rectangles,
 * and a rectangle that is well filled and passes for a photo by itself is one.
 */
export function photosWithin(px: Uint8ClampedArray, w: number, h: number, cell: number, min: number): Region[] {
  const cols = Math.floor(w / cell), rows = Math.floor(h / cell);
  if (cols < 3 || rows < 3) return [];
  const busy = new Uint8Array(cols * rows);
  for (let cy = 0; cy < rows; cy++) {
    for (let cx = 0; cx < cols; cx++) {
      let n = 0, rough = 0, white = 0;
      for (let y = cy * cell; y < (cy + 1) * cell - 1; y += 2) {
        for (let x = cx * cell; x < (cx + 1) * cell - 1; x += 2) {
          const i = (y * w + x) * 4, j = i + 4, k = i + w * 4;
          const d = Math.abs(px[i] - px[j]) + Math.abs(px[i + 1] - px[j + 1]) + Math.abs(px[i + 2] - px[j + 2])
            + Math.abs(px[i] - px[k]) + Math.abs(px[i + 1] - px[k + 1]) + Math.abs(px[i + 2] - px[k + 2]);
          n++;
          if (d > 2) rough++;
          if (Math.min(px[i], px[i + 1], px[i + 2]) >= 236) white++;
        }
      }
      if (rough > n * 0.6 && white < n * 0.35) busy[cy * cols + cx] = 1;
    }
  }
  const out: Region[] = [];
  for (let s = 0; s < busy.length; s++) {
    if (busy[s] !== 1) continue;
    let count = 0, x0 = cols, y0 = rows, x1 = 0, y1 = 0;
    const queue = [s];
    busy[s] = 2;
    while (queue.length) {
      const c = queue.pop()!, x = c % cols, y = (c - x) / cols;
      count++;
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x + 1); y1 = Math.max(y1, y + 1);
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || busy[ny * cols + nx] !== 1) continue;
        busy[ny * cols + nx] = 2;
        queue.push(ny * cols + nx);
      }
    }
    if ((x1 - x0) * cell < min || (y1 - y0) * cell < min || count < (x1 - x0) * (y1 - y0) * 0.65) continue;
    const r: Region = [x0 * cell, y0 * cell, x1 * cell, y1 * cell];
    const cw = r[2] - r[0], ch = r[3] - r[1], part = new Uint8ClampedArray(cw * ch * 4);
    for (let y = 0; y < ch; y++) part.set(px.subarray(((r[1] + y) * w + r[0]) * 4, ((r[1] + y) * w + r[2]) * 4), y * cw * 4);
    const look = lookOf(part, cw, ch);
    if (look.colours >= 12 && look.flat < 0.3 && look.dark >= 0.05 && keepsColours(look)) out.push(r);
  }
  return out;
}

/** Where the photos are on a page, in points from its top left corner. `ops` is pdfjs.OPS; `canvas` holds the page
 *  drawn upright at `scale` pixels to the point, from `origin` (the corner of a figure cut from it). */
export async function photosOn(page: PageLike, ops: OpsLike, canvas: HTMLCanvasElement, scale: number, origin: [number, number] = [0, 0]): Promise<Region[]> {
  const vp = page.getViewport({ scale: 1 });
  const pictures = joinTiles((await drawnBoxes(page, ops, vp.height)).images);
  const ctx = pictures.length ? canvas.getContext('2d') : null;
  if (!ctx) return [];
  return pictures.flatMap((r) => {
    const x = Math.max(0, Math.round((r[0] - origin[0]) * scale)), y = Math.max(0, Math.round((r[1] - origin[1]) * scale));
    const w = Math.min(canvas.width, Math.round((r[2] - origin[0]) * scale)) - x, h = Math.min(canvas.height, Math.round((r[3] - origin[1]) * scale)) - y;
    if (w < 8 || h < 8) return [];
    const px = ctx.getImageData(x, y, w, h).data;
    const look = lookOf(px, w, h);
    // A picture the size of the page is the page, scanned: it stays inverted unless it really is dark.
    if ((r[2] - r[0]) * (r[3] - r[1]) > vp.width * vp.height * 0.6) return look.dark > 0.55 ? [r] : [];
    if (keepsColours(look)) return [r];
    const at = (v: number, side: 0 | 1) => origin[side] + v / scale;
    return photosWithin(px, w, h, Math.max(4, Math.round(3 * scale)), 30 * scale)
      .map(([a, b, c, d]): Region => [at(x + a, 0), at(y + b, 1), at(x + c, 0), at(y + d, 1)]);
  });
}

/** The dark page itself, and the photos laid over it in their own colours, a little dimmed. */
export const DARK_PAGE = 'invert(0.9) hue-rotate(180deg)';
export const DARK_PHOTO = 'brightness(0.85)';

/** Copies the photos from a drawn page to the clear canvas that lies over it. Returns whether there were any. */
export async function layPhotos(over: HTMLCanvasElement, page: PageLike, ops: OpsLike, canvas: HTMLCanvasElement, scale: number, origin: [number, number] = [0, 0]): Promise<boolean> {
  const photos = await photosOn(page, ops, canvas, scale, origin);
  over.width = photos.length ? canvas.width : 1; // (setting the size also clears it)
  over.height = photos.length ? canvas.height : 1;
  const ctx = over.getContext('2d');
  for (const r of photos) {
    const x = (r[0] - origin[0]) * scale, y = (r[1] - origin[1]) * scale, w = (r[2] - r[0]) * scale, h = (r[3] - r[1]) * scale;
    ctx?.save();
    ctx?.beginPath();
    ctx?.rect(x, y, w, h);
    ctx?.clip();
    ctx?.drawImage(canvas, 0, 0);
    ctx?.restore();
  }
  return photos.length > 0;
}
