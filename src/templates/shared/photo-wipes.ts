import { ease } from '../../core/timeline';
import { rng } from '../../core/rng';
import type { Ctx2D } from '../contract';
import { negative, type Paint } from './film-look';

/** Averages copies of `draw` along a line. The first copy is solid, so the result never turns see-through. */
export function smear(ctx: Ctx2D, dx: number, dy: number, draw: Paint, copies = 18) {
  const n = Math.hypot(dx, dy) < 2 ? 1 : copies;
  const alpha = ctx.globalAlpha;
  for (let i = 0; i < n; i++) {
    ctx.save();
    ctx.globalAlpha = alpha / (i + 1);
    if (n > 1) ctx.translate(dx * (i / (n - 1) - 0.5), dy * (i / (n - 1) - 0.5));
    draw(ctx);
    ctx.restore();
  }
}

const SPLIT = [0.022, 0.2, 0.235, 0.265, 0.285, 0.3, 0.325, 0.36, 0.41, 0.48, 0.57, 0.68, 0.8] as const;
export const SPLIT_FRAMES = SPLIT.length;

/** The outgoing photo parts along a steep diagonal and both halves slide off. */
export function diagonalSplit(ctx: Ctx2D, W: number, H: number, k: number, before: Paint, after: Paint) {
  const at = Math.min(k, SPLIT.length - 1);
  const half = SPLIT[at]! * W, speed = (SPLIT[at]! - (SPLIT[at - 1] ?? 0)) * W;
  const angle = Math.atan2(-H, W * 0.92);
  after(ctx);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(W * 0.51, H / 2);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.rect(-H * 1.2, side < 0 ? -H * 1.5 - half : half, H * 2.4, H * 1.5);
    ctx.clip();
    ctx.rotate(-angle);
    ctx.translate(-W * 0.51 + side * half * 0.8, -H / 2);
    // A second copy behind covers the strip the moving half leaves at the outer edge.
    ctx.save(); ctx.translate(-side * W, 0); before(ctx); ctx.restore();
    ctx.save(); ctx.translate(side * W, 0); before(ctx); ctx.restore();
    smear(ctx, speed * 0.55, speed * 0.12, before);
    ctx.restore();
  }
}

export const STRIPS_FRAMES = 11;
/** Three upright strips of the next photo appear one after another, grow to full height and close up. */
export function stripsIn(ctx: Ctx2D, W: number, H: number, k: number, before: Paint, after: Paint) {
  before(ctx);
  const cut = (x0: number, x1: number, tall: boolean) => {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0 * W, tall ? 0 : H * 0.165, (x1 - x0) * W, tall ? H : H * 0.67);
    ctx.clip();
    after(ctx);
    ctx.restore();
  };
  if (k >= 9) return cut(k >= 10 ? 0.06 : 0.15, k >= 10 ? 0.97 : 0.86, true);
  cut(0.17, 0.385, k >= 7);
  if (k >= 2) cut(0.4, 0.61, k >= 5);
  if (k >= 3) cut(0.62, 0.835, k >= 7);
}

export const SLATS_FRAMES = 14;
const SLATS = [[0, 8], [3.4, 10.5], [6, 8]] as const;
/** Three slats of the next photo fly in from the right, blurred while they move. */
export function slatsIn(ctx: Ctx2D, W: number, H: number, k: number, before: Paint, after: Paint) {
  before(ctx);
  const third = W / 3;
  for (let i = 0; i < 3; i++) {
    const [from, length] = SLATS[i]!;
    // Every slat starts just outside the right edge and eases to its own third.
    const offset = (frame: number) => (W - i * third) * (1 - ease.outCubic((frame - from) / length));
    if (k + 1 <= from) continue;
    const x = offset(k + 1), speed = offset(k) - x;
    smear(ctx, Math.min(W * 0.17, speed * 0.7), 0, c => {
      c.translate(x, 0);
      c.beginPath();
      c.rect(i * third, 0, third + 1, H);
      c.clip();
      after(c);
    });
  }
}

type Stroke = readonly (readonly [number, number])[];
const LOOP: Stroke = [[-0.05, 0.7], [0.45, 0.42], [0.72, 0.22], [0.5, 0.1], [0.22, 0.2], [0.24, 0.45], [0.5, 0.65], [0.72, 0.76]];
const ZIGZAG: Stroke = [[-0.05, 0.12], [0.35, 0.3], [1.04, 0.52], [0.6, 0.62], [-0.05, 0.68]];
const BASE: Stroke = [[-0.05, 0.79], [0.4, 0.75], [1.05, 0.73]];
const HOOK: Stroke = [[0.62, -0.05], [0.8, 0.18], [1.0, 0.45], [0.82, 0.7], [0.5, 0.7], [-0.05, 0.52]];
const SLASH: Stroke = [[-0.05, 0.24], [0.4, 0.33], [1.05, 0.42]];
const SWEEP: Stroke = [[1.05, 0.52], [0.5, 0.42], [0.02, 0.46], [0.3, 0.6], [0.7, 0.72], [1.05, 0.87]];
const FINGERS: readonly Stroke[] = [[[0.05, 0.02], [0.2, 0.4], [0.42, 0.72]], [[0.6, 0.02], [0.5, 0.3], [0.62, 0.7]], [[0.98, 0.1], [0.5, 0.2], [0.1, 0.42]], [[0.98, 0.52], [0.86, 0.62], [0.92, 0.66]]];
const RINGS: readonly Stroke[] = [[[0.6, 0.62], [0.75, 0.58], [0.84, 0.66], [0.72, 0.76], [0.6, 0.7]], [[1.02, 0.68], [0.86, 0.72], [0.9, 0.86], [1.03, 0.86]]];
const ARCS: readonly Stroke[] = [[[0.7, 0.12], [0.56, 0.22], [0.58, 0.36], [0.78, 0.42]], [[1.0, 0.2], [0.88, 0.3], [0.84, 0.42]]];

/** A loaded brush: a solid core, with bristles that run dry towards the edges. */
function brush(ctx: Ctx2D, W: number, H: number, stroke: Stroke, width: number, color: string, seed: number, bristles = 26) {
  const random = rng(seed);
  const run = (dx: number, dy: number) => {
    const at = (i: number) => [stroke[i]![0] * W + dx, stroke[i]![1] * H + dy] as const;
    ctx.beginPath();
    ctx.moveTo(...at(0));
    for (let i = 1; i < stroke.length - 1; i++) {
      const [x, y] = at(i), [nx, ny] = at(i + 1), last = i === stroke.length - 2;
      ctx.quadraticCurveTo(x, y, last ? nx : (x + nx) / 2, last ? ny : (y + ny) / 2);
    }
    ctx.stroke();
  };
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = width * W * 0.62;
  run(0, 0);
  for (let i = 0; i < bristles; i++) {
    const off = (random() * 2 - 1) * width * W * 0.62;
    ctx.lineWidth = 2 + random() * 7;
    ctx.setLineDash([(0.1 + random() * 0.6) * W, (0.02 + random() * 0.25) * W]);
    ctx.lineDashOffset = random() * W;
    run(off * 0.5, off);
  }
  ctx.restore();
}

/** Uneven translucent bands of ink over an inverted photo. */
function inkWash(ctx: Ctx2D, W: number, H: number, colors: readonly string[], seed: number) {
  const random = rng(seed);
  negative(ctx, W, H);
  ctx.save();
  // Tint first and deepen, or the inverted shadows turn the whole frame milky.
  ctx.globalCompositeOperation = 'color';
  ctx.fillStyle = colors[0]!;
  ctx.globalAlpha = 0.6;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = colors[1]!;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'hard-light';
  for (let i = 0; i < 9; i++) {
    const y = i / 8 * H, tilt = (random() - 0.5) * 0.12 * H, h = (0.1 + random() * 0.12) * H;
    ctx.globalAlpha = 0.25 + random() * 0.45;
    ctx.fillStyle = colors[i % colors.length]!;
    ctx.beginPath();
    ctx.moveTo(0, y - h / 2);
    ctx.bezierCurveTo(W * 0.3, y - h / 2 + tilt, W * 0.6, y - h / 2 - tilt, W, y - h / 2 + tilt);
    ctx.lineTo(W, y + h / 2 + tilt);
    ctx.bezierCurveTo(W * 0.6, y + h / 2 - tilt, W * 0.3, y + h / 2 + tilt, 0, y + h / 2);
    ctx.fill();
  }
  // Thin bright rims where one wash dried over another.
  ctx.globalCompositeOperation = 'screen';
  ctx.strokeStyle = '#35d0e6';
  for (let i = 0; i < 9; i++) {
    const y = random() * H, bend = (random() - 0.5) * 0.12 * H;
    ctx.globalAlpha = 0.3 + random() * 0.5;
    ctx.lineWidth = 1.5 + random() * 5;
    ctx.beginPath();
    ctx.moveTo(random() * W * 0.4, y);
    ctx.bezierCurveTo(W * 0.4, y + bend, W * 0.6, y - bend, W * (0.7 + random() * 0.35), y + bend);
    ctx.stroke();
  }
  ctx.restore();
}

export const BRUSH_FRAMES = 13;
/** Overexposed strokes burn the outgoing photo to a white frame, then run backwards off the next one. */
export function brushFlash(ctx: Ctx2D, W: number, H: number, k: number, before: Paint, after: Paint) {
  const burn = (strokes: readonly Stroke[], width: number) => {
    ctx.save();
    ctx.globalCompositeOperation = 'color-dodge';
    // Several soft passes, so the photo burns out towards the middle of the stroke instead of ending at a hard edge.
    for (const [spread, color] of [[1.25, '#4a3a22'], [1, '#6b5532'], [0.72, '#8a7048']] as const)
      strokes.forEach((stroke, i) => brush(ctx, W, H, stroke, width * spread, color, 40 + i, 5));
    ctx.restore();
  };
  const paint = (stroke: Stroke, width: number, color = '#fdfcf8') => brush(ctx, W, H, stroke, width, color, Math.round(width * 1000));
  if (k === 6) {
    ctx.fillStyle = '#e6e4e2';
    ctx.fillRect(0, 0, W, H);
    // What is left of the picture, in the top corner.
    ([['#8fdcf0', 0.72, 0.05], ['#a77bea', 0.87, 0.09], ['#38c6e4', 0.93, 0.15], ['#2f8fe0', 0.98, 0.06]] as const).forEach(([color, x, y], i) =>
      brush(ctx, W, H, [[x - 0.22, y - 0.05], [x, y], [x + 0.2, y + 0.06]], 0.17, color, 90 + i, 60));
    brush(ctx, W, H, [[0.86, -0.02], [0.88, 0.06], [1.02, 0.13]], 0.12, '#f4f3f0', 99);
    return;
  }
  (k < 6 ? before : after)(ctx);
  if (k < 2) burn(ARCS, 0.09);
  else if (k === 2) burn(RINGS.slice(0, 1), 0.08);
  else if (k === 3) { inkWash(ctx, W, H, ['#0d4a5c', '#12808e', '#0b2f45'], 3); paint(LOOP, 0.13); paint(BASE, 0.05, '#f7d84a'); }
  else if (k < 6) { inkWash(ctx, W, H, ['#8f2a12', '#e2701c', '#a53a14', '#1b6a8a'], 4); paint(ZIGZAG, 0.14); paint(BASE, 0.1); paint(SLASH, 0.03, '#f9dd55'); }
  else if (k < 9) { inkWash(ctx, W, H, ['#0f7f8e', '#0c4c63', '#9c2413', '#13a0ab'], 5); paint(HOOK, 0.09); paint(SLASH, 0.11, '#f8d53e'); paint(SLASH, 0.05); }
  else if (k === 9) { inkWash(ctx, W, H, ['#118796', '#0c3a5c', '#19b0bd'], 6); paint(SWEEP, 0.14); }
  else if (k === 10) burn(FINGERS, 0.13);
  else burn(RINGS, 0.08);
}
