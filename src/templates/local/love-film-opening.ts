import { ease } from '../../core/timeline';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type ScenePhoto, STAGE } from '../contract';
import { coverPhoto, measure } from '../shared/draw';
import { sampleAtVideoFrame } from '../shared/video-timing';

// Measured on the reference at 720 x 1280 and scaled to the stage. The four
// cover frames before the reference's first cut are not part of the opening.
const W = STAGE.width;
const H = STAGE.height;
const PAPER = '#fbeee2';
const CREAM = '#efdac3';
const BLACK = '#040504';

type Box = { x: number; y: number; w: number; h: number };
type Cell = { start: number; column: number; row: number };

/** Three wide frames travel left at one speed for the whole opening. */
const STRIP = { y: 554, h: 810, pitch: 1076, start: 4, speed: 8.53 };
const CELL = { w: 360, h: 472, gap: 4 };
const ROWS = [0, H - CELL.h];
/** Each small frame lands on a beat. The later five replace the earlier ones in place. */
const CELLS: readonly Cell[] = [
  { start: 13, column: 0, row: 0 }, { start: 38, column: 1, row: 0 }, { start: 63, column: 2, row: 0 },
  { start: 79, column: 2, row: 1 }, { start: 104, column: 1, row: 1 }, { start: 129, column: 0, row: 1 },
  { start: 146, column: 0, row: 0 }, { start: 171, column: 1, row: 0 }, { start: 196, column: 2, row: 0 },
  { start: 213, column: 1, row: 1 }, { start: 238, column: 0, row: 1 },
];
const STRIP_PHOTOS = 3;

const TITLE = { y: 826, h: 144, maxWidth: 724, start: 4, span: 14, fade: 3 };
const SUBTITLE = { y: 1024, size: 94, stretch: 1.17, maxWidth: 770, start: 21, span: 57 };

const stripX = (panel: number, frame: number) =>
  panel * STRIP.pitch - Math.max(0, frame - STRIP.start) * STRIP.speed;

/** Fixed variation for worn edges, so preview and export stay identical. */
const jitter = (n: number) => {
  const value = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value) - 0.5;
};

const assigned = new Map<number, readonly number[]>();
/** Photo for each cell, in input order. Small projects reuse photos, but not two at once while avoidable. */
function cellPhotos(count: number): readonly number[] {
  const known = assigned.get(count);
  if (known) return known;
  const result: number[] = [];
  let next = STRIP_PHOTOS;
  CELLS.forEach((cell, index) => {
    const visible = new Set<number>();
    for (let row = 0; row < 2; row++) for (let column = 0; column < 3; column++) {
      if (row === cell.row && column === cell.column) continue;
      const latest = CELLS.findLastIndex((other, i) => i < index && other.row === row && other.column === column);
      if (latest >= 0) visible.add(result[latest]!);
    }
    let offset = 0;
    while (offset < count && visible.has((next + offset) % count)) offset++;
    if (offset === count) offset = 0;
    result.push((next + offset) % count);
    next += offset + 1;
  });
  assigned.set(count, result);
  return result;
}

type Shown = { photo: ScenePhoto; panel?: number; cell?: Cell };

/** Everything on screen: strip frames first, then the newest frame of each cell. */
function shownAt(frame: number, scene: Scene): Shown[] {
  const count = scene.photos.length;
  const shown: Shown[] = [];
  for (let panel = 0; panel < STRIP_PHOTOS; panel++) {
    const x = stripX(panel, frame);
    if (x < W && x + STRIP.pitch > 0) shown.push({ photo: scene.photos[panel % count]!, panel });
  }
  CELLS.forEach((cell, index) => {
    if (frame < cell.start) return;
    if (CELLS.some((next, i) => i > index && next.column === cell.column && next.row === cell.row && frame >= next.start)) return;
    shown.push({ photo: scene.photos[cellPhotos(count)[index]!]!, cell });
  });
  return shown;
}

/** A clip starts when its photo first appears, and keeps one clock if a small project repeats it. */
function sampleAt(photo: ScenePhoto, frame: number, scene: Scene) {
  if (!photo.samples) return undefined;
  const count = scene.photos.length;
  const starts: number[] = [];
  for (let panel = 0; panel < STRIP_PHOTOS; panel++) {
    if (scene.photos[panel % count]!.id === photo.id)
      starts.push(Math.max(0, Math.ceil(STRIP.start + (panel * STRIP.pitch - W) / STRIP.speed)));
  }
  CELLS.forEach((cell, index) => {
    if (scene.photos[cellPhotos(count)[index]!]!.id === photo.id) starts.push(cell.start);
  });
  return sampleAtVideoFrame(photo, frame - Math.min(...starts));
}

export function openingAssets(frame: number, scene: Scene): AssetReq[] {
  if (!scene.photos.length) return [];
  return [...new Map(shownAt(frame, scene).map(({ photo }) => {
    const sample = sampleAt(photo, frame, scene);
    return [photo.id, { id: photo.id, tier: 'L' as const, ...(sample === undefined ? {} : { sample }) }];
  })).values()];
}

/** Worn film stock. The picture carries on behind the paper and shows through each sprocket hole. */
function filmFrame(ctx: Ctx2D, box: Box, inner: Box, radius: number, hole: { w: number; h: number; inset: number; ys: readonly number[] }, seed: number) {
  const holes = hole.ys.flatMap((y, row) => [hole.inset, box.w - hole.inset - hole.w].map((x, side) => {
    const n = seed + row * 2 + side;
    return { x: box.x + x + 3 * jitter(n), y: box.y + y - hole.h / 2 + 5 * jitter(n + 40), w: hole.w + 6 * jitter(n + 80), h: hole.h + 6 * jitter(n + 120) };
  }));
  // Each hole is torn a little differently, never a clean rounded rectangle.
  const holePath = (grow: number) => holes.forEach((one, index) => {
    for (let i = 0; i <= 14; i++) {
      const angle = i % 14 / 14 * Math.PI * 2;
      const reach = 1 + 0.16 * jitter(seed + index * 15 + i % 14);
      const corner = Math.max(Math.abs(Math.cos(angle)), Math.abs(Math.sin(angle))) ** 0.7;
      const x = one.x + one.w / 2 + Math.cos(angle) * (one.w / 2 + grow) * reach / corner;
      const y = one.y + one.h / 2 + Math.sin(angle) * (one.h / 2 + grow) * reach / corner;
      if (i) ctx.lineTo(x, y); else ctx.moveTo(x, y);
    }
  });
  ctx.fillStyle = 'rgba(16,14,13,.42)';
  ctx.fillRect(box.x, box.y, inner.x - box.x, box.h);
  ctx.fillRect(inner.x + inner.w, box.y, box.x + box.w - inner.x - inner.w, box.h);

  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.roundRect(inner.x, inner.y, inner.w, inner.h, radius);
  holePath(0);
  ctx.fillStyle = PAPER;
  ctx.fill('evenodd');
  const unit = box.w > 600 ? 1.5 : 1;
  ctx.beginPath(); holePath(-4 * unit);
  ctx.strokeStyle = 'rgba(251,238,226,.8)'; ctx.lineWidth = 1.4 * unit; ctx.stroke();

  // Broken ink along the window, the outer edges and the perforations.
  ctx.fillStyle = 'rgba(44,37,33,.78)';
  ctx.beginPath();
  const smear = (x: number, y: number, w: number, h: number, n: number) => {
    ctx.moveTo(x, y + h * jitter(n));
    ctx.lineTo(x + w * 0.35, y - h * 0.5); ctx.lineTo(x + w, y + h * jitter(n + 1));
    ctx.lineTo(x + w * 0.7, y + h * 0.5); ctx.lineTo(x + w * 0.2, y + h * (0.3 + jitter(n + 2) * 0.4));
    ctx.closePath();
  };
  for (let i = 0; i < 64; i++) {
    const n = seed * 3 + i * 7;
    const along = jitter(n) + 0.5;
    const length = (6 + 26 * (jitter(n + 1) + 0.5)) * unit;
    const thick = (2 + 5 * (jitter(n + 4) + 0.5) ** 2) * unit;
    const off = 7 * jitter(n + 2) * unit;
    const edge = i % 8;
    if (edge < 4) {
      const y = [inner.y - 5 * unit, inner.y + inner.h + 6 * unit, box.y + 7 * unit, box.y + box.h - 8 * unit][edge]!;
      smear(inner.x + along * (inner.w - length), y + off, length, thick, n);
    } else if (edge < 6) {
      const x = edge === 4 ? inner.x - 4 * unit : inner.x + inner.w + 3 * unit;
      smear(x + off * 0.5, inner.y + along * inner.h, thick, length * 0.6, n);
    } else {
      const one = holes[Math.floor(along * holes.length) % holes.length]!;
      smear(one.x + one.w * jitter(n + 5) * 0.9 + one.w * 0.2, i % 16 < 8 ? one.y - 3 * unit : one.y + one.h + 3 * unit, length * 0.7, thick * 1.3, n);
    }
  }
  ctx.fill();
}

function polaroid(ctx: Ctx2D, box: Box, inner: Box) {
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.rect(inner.x, inner.y, inner.w, inner.h);
  const paper = ctx.createLinearGradient(box.x, 0, box.x + box.w, 0);
  paper.addColorStop(0, '#dcc4ab'); paper.addColorStop(0.03, CREAM); paper.addColorStop(0.86, '#f1dfca');
  paper.addColorStop(0.87, '#e4cdb4'); paper.addColorStop(0.9, CREAM); paper.addColorStop(1, '#dfc8b0');
  ctx.fillStyle = paper;
  ctx.fill('evenodd');
  ctx.strokeStyle = 'rgba(70,48,34,.45)'; ctx.lineWidth = 3;
  ctx.strokeRect(inner.x, inner.y, inner.w, inner.h);
}

function festive(ctx: Ctx2D, box: Box, inner: Box) {
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.w, box.h);
  ctx.rect(inner.x, inner.y, inner.w, inner.h);
  ctx.fillStyle = '#a5191b';
  ctx.fill('evenodd');
  ctx.fillStyle = 'rgba(255,230,220,.8)';
  for (let i = 0; i < 26; i++) {
    const side = i % 3;
    const x = side === 0 ? box.x + 6 + 40 * (jitter(i) + 0.5) : side === 1 ? inner.x + inner.w + 24 + 60 * (jitter(i) + 0.5) : box.x + box.w * (jitter(i) + 0.5);
    const y = side === 2 ? box.y + box.h - 8 - 20 * (jitter(i + 60) + 0.5) : box.y + box.h * (jitter(i + 60) + 0.5);
    ctx.beginPath(); ctx.arc(x, y, 1.5 + 1.8 * (jitter(i + 90) + 0.5), 0, Math.PI * 2); ctx.fill();
  }
  // Candy cane down both sides and along the bottom, clear of the picture.
  const cane: Box = { x: inner.x - 15, y: box.y + 22, w: inner.w + 30, h: box.h - 36 };
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cane.x, cane.y, cane.w, cane.h, 12);
  ctx.roundRect(cane.x + 13, cane.y + 13, cane.w - 26, cane.h - 26, 6);
  ctx.clip('evenodd');
  ctx.fillStyle = '#f6efe6'; ctx.fillRect(cane.x, cane.y, cane.w, cane.h);
  ctx.lineWidth = 9;
  for (const [offset, colour] of [[0, '#b51d1f'], [23, '#2f7a45']] as const) {
    ctx.beginPath();
    for (let x = cane.x + offset - cane.h; x < cane.x + cane.w; x += 46) {
      ctx.moveTo(x, cane.y + cane.h); ctx.lineTo(x + cane.h, cane.y);
    }
    ctx.strokeStyle = colour; ctx.stroke();
  }
  ctx.restore();
  // Snow resting on the top edge.
  const top = box.y + 16, left = inner.x - 34, right = inner.x + inner.w + 26, steps = 11;
  ctx.beginPath();
  ctx.moveTo(left, top + 34);
  ctx.quadraticCurveTo(left + 6, top + 4, left + 60, top + 6);
  ctx.lineTo(right - 30, top);
  ctx.quadraticCurveTo(right, top + 4, right, top + 36);
  const step = (right - left) / steps;
  for (let i = 0; i < steps; i++) {
    const x = right - i * step;
    ctx.quadraticCurveTo(x - step * 0.5, top + 58 + 26 * jitter(i + 200), x - step, top + 36 + 8 * jitter(i + 230));
  }
  ctx.closePath(); ctx.fillStyle = '#fbf5ef'; ctx.fill();
  // Gift on the lower corner.
  ctx.save();
  ctx.translate(inner.x + inner.w - 6, box.y + box.h - 48); ctx.rotate(-0.28);
  ctx.fillStyle = '#1f6a3c'; ctx.fillRect(-68, -40, 136, 84);
  ctx.strokeStyle = '#e3a04c'; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.moveTo(-68, 4); ctx.lineTo(68, 4); ctx.moveTo(-14, -40); ctx.lineTo(-14, 44); ctx.stroke();
  ctx.lineWidth = 6; ctx.beginPath();
  ctx.ellipse(-34, -10, 22, 11, 0.5, 0, Math.PI * 2); ctx.ellipse(8, -10, 22, 11, -0.5, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}

const STRIP_WINDOWS: readonly Box[] = [
  { x: 123, y: 54, w: 819, h: 694 },
  { x: 108, y: 58, w: 714, h: 712 },
  { x: 123, y: 84, w: 848, h: 648 },
];

function stripPanel(ctx: Ctx2D, panel: number, x: number, photo: ScenePhoto, image: CanvasImageSource) {
  const box = { x, y: STRIP.y, w: STRIP.pitch, h: STRIP.h };
  const window = STRIP_WINDOWS[panel]!;
  const inner = { x: x + window.x, y: STRIP.y + window.y, w: window.w, h: window.h };
  if (panel === 0) {
    coverPhoto(ctx, image, photo, box.x, box.y, box.w, box.h);
    filmFrame(ctx, box, inner, 34, { w: 76, h: 46, inset: 18, ys: [106, 251, 413, 592, 737] }, 11);
    return;
  }
  coverPhoto(ctx, image, photo, inner.x, inner.y, inner.w, inner.h);
  if (panel === 1) polaroid(ctx, box, inner);
  else festive(ctx, box, inner);
}

function smallPanel(ctx: Ctx2D, cell: Cell, photo: ScenePhoto, image: CanvasImageSource) {
  const box = { x: cell.column * CELL.w, y: ROWS[cell.row]!, w: CELL.w - CELL.gap, h: CELL.h };
  coverPhoto(ctx, image, photo, box.x, box.y, box.w, box.h);
  filmFrame(ctx, box, { x: box.x + 42, y: box.y + 30, w: 270, h: 408 }, 26,
    { w: 24, h: 27, inset: 8, ys: [58, 142, 244, 350, 426] }, 31 + cell.column * 17 + cell.row * 53);
}

const layers = new WeakMap<Ctx2D, OffscreenCanvas | HTMLCanvasElement>();
const LAYER = { y: TITLE.y - 40, h: TITLE.h + 80 };

function titleLayer(ctx: Ctx2D, outputScale: number) {
  const scale = Math.max(1, outputScale);
  let layer = layers.get(ctx);
  if (!layer) {
    layer = typeof OffscreenCanvas === 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1, 1);
    layers.set(ctx, layer);
  }
  const width = Math.round(W * scale), height = Math.round(LAYER.h * scale);
  if (layer.width !== width || layer.height !== height) { layer.width = width; layer.height = height; }
  const mask = layer.getContext('2d') as Ctx2D | null;
  if (!mask) return undefined;
  mask.setTransform(scale, 0, 0, scale, 0, -LAYER.y * scale);
  mask.clearRect(0, LAYER.y, W, LAYER.h);
  return { layer, mask, scale };
}

/** Torn white tiles with the letters cut out, so the strip keeps moving inside the type. */
function cutoutTitle(ctx: Ctx2D, frame: number, text: string, fallback: string, outputScale: number) {
  const letters = Array.from(text);
  if (!text.trim() || frame < TITLE.start) return;
  const surface = titleLayer(ctx, outputScale);
  if (!surface) return;
  const { layer, mask, scale } = surface;
  const CAP = 110, PAD = 6, EDGE = 11, SPACE = 22;
  const font = (size: number) => `400 ${size}px Anton, ${fallback}`;
  mask.font = font(100);
  mask.font = font(Math.round(100 * CAP / measure(mask, 'H').actualBoundingBoxAscent));
  mask.textAlign = 'center';
  mask.textBaseline = 'alphabetic';
  // Words keep a wider margin at both ends than between their letters.
  const margins = letters.map((_, i) => [letters[i - 1]?.trim() ? 0 : EDGE, letters[i + 1]?.trim() ? 0 : EDGE] as const);
  const glyphs = letters.map(letter => letter.trim() ? measure(mask, letter).width : 0);
  const fixed = letters.map((letter, i) => letter.trim() ? PAD * 2 + margins[i]![0] + margins[i]![1] : SPACE);
  const sum = (values: number[]) => values.reduce((left, right) => left + right, 0);
  // Longer names get narrower letters before the whole line gets smaller.
  const stretch = Math.max(0.8, Math.min(1.5, (TITLE.maxWidth - sum(fixed)) / sum(glyphs)));
  const widths = letters.map((_, i) => glyphs[i]! * stretch + fixed[i]!);
  const total = sum(widths);
  const fit = Math.min(1, TITLE.maxWidth / total);
  const middle = TITLE.y + TITLE.h / 2;
  let x = -total / 2;
  const tiles = letters.map((letter, index) => {
    const tile = { letter, index, x, w: widths[index]!, centre: x + (widths[index]! + margins[index]![0] - margins[index]![1]) / 2, lift: index % 7 === 3 ? -13 : 5 * jitter(index + 5) };
    x += widths[index]!;
    return tile;
  });
  mask.save();
  mask.translate(W / 2, middle); mask.scale(fit, fit);
  mask.fillStyle = '#fff';
  for (const { letter, index, x: left, w, lift } of tiles) {
    if (!letter.trim()) continue;
    const topY = -TITLE.h / 2 + lift, bottomY = TITLE.h / 2 + lift;
    mask.beginPath();
    mask.moveTo(left - 1, topY + 7 * jitter(index * 9));
    for (let i = 1; i <= 5; i++) mask.lineTo(left + w * i / 5 + 1, topY + 5 * jitter(index * 9 + i));
    for (let i = 5; i >= 0; i--) mask.lineTo(left + w * i / 5 + (i ? 1 : -1), bottomY + 6 * jitter(index * 9 + i + 50));
    mask.closePath(); mask.fill();
  }
  mask.globalCompositeOperation = 'destination-out';
  for (const { letter, centre, lift } of tiles) {
    if (!letter.trim()) continue;
    mask.save(); mask.translate(centre, 55 + lift); mask.scale(stretch, 1);
    mask.fillText(letter, 0, 0);
    mask.restore();
  }
  // Specks of paper left inside the letters.
  mask.globalCompositeOperation = 'source-over';
  mask.beginPath();
  for (const { letter, index, x: left, w, lift } of tiles) {
    if (!letter.trim()) continue;
    for (let i = 0; i < 16; i++) {
      const n = index * 31 + i * 3;
      const px = left + w * (0.12 + 0.76 * (jitter(n) + 0.5)), py = lift - 52 + 104 * (jitter(n + 1) + 0.5);
      mask.moveTo(px, py); mask.arc(px, py, 0.7 + 1.5 * (jitter(n + 2) + 0.5) ** 2, 0, Math.PI * 2);
    }
  }
  mask.fill();
  mask.restore();

  const step = TITLE.span / Math.max(1, letters.length - 1);
  if (frame >= TITLE.start + TITLE.span + TITLE.fade) {
    ctx.drawImage(layer, 0, LAYER.y, W, LAYER.h);
    return;
  }
  for (const { index, x: left, w } of tiles) {
    const alpha = Math.max(0, Math.min(1, (frame + 1 - TITLE.start - index * step) / TITLE.fade));
    if (!alpha) continue;
    // Whole output pixels keep neighbouring letters free of seams while they fade.
    const from = Math.round((W / 2 + left * fit - (index ? 0 : 3)) * scale);
    const to = Math.round((W / 2 + (left + w) * fit + (index === tiles.length - 1 ? 3 : 0)) * scale);
    ctx.save(); ctx.globalAlpha *= alpha;
    ctx.drawImage(layer, from, 0, to - from, layer.height, from / scale, LAYER.y, (to - from) / scale, LAYER.h);
    ctx.restore();
  }
}

/** The handwritten line types itself from a fixed left edge. */
function typedSubtitle(ctx: Ctx2D, frame: number, text: string, fallback: string) {
  const letters = Array.from(text.trim());
  if (!letters.length || frame < SUBTITLE.start) return;
  const step = SUBTITLE.span / Math.max(1, letters.length - 1);
  const count = Math.min(letters.length, 1 + Math.floor((frame - SUBTITLE.start) / step));
  const font = (size: number) => `400 ${size}px SignPainter, "Snell Roundhand", "Segoe Script", "Brush Script MT", ${fallback}`;
  ctx.save();
  ctx.font = font(SUBTITLE.size);
  const full = measure(ctx, letters.join('')).width * SUBTITLE.stretch;
  const fit = Math.min(1, SUBTITLE.maxWidth / full);
  ctx.translate(W / 2 - full * fit / 2, SUBTITLE.y);
  ctx.scale(fit * SUBTITLE.stretch, fit);
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff';
  ctx.fillText(letters.slice(0, count).join(''), 0, 0);
  ctx.restore();
}

export function drawOpening(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup, outputScale = 1) {
  ctx.fillStyle = BLACK; ctx.fillRect(0, 0, W, H);
  const image = (photo: ScenePhoto) => get(photo.id, 'L', sampleAt(photo, frame, scene));
  for (const { photo, panel, cell } of shownAt(frame, scene)) {
    if (panel !== undefined) stripPanel(ctx, panel, stripX(panel, frame), photo, image(photo));
    else if (cell) smallPanel(ctx, cell, photo, image(photo));
  }
  // The next frame's blank margin follows the last one in before the cut.
  const tail = stripX(STRIP_PHOTOS, frame);
  if (tail < W) { ctx.fillStyle = CREAM; ctx.fillRect(tail, STRIP.y, W - tail, STRIP.h); }
  cutoutTitle(ctx, frame, scene.title, scene.fontStack, outputScale);
  typedSubtitle(ctx, frame, scene.subtitle, scene.fontStack);
}

/** Brightness of the first full-screen shot as it comes up from black. */
export const fadeFromBlack = (elapsed: number) => ease.smooth(elapsed / 24) ** 1.6;
