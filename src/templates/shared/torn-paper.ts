import { rng } from '../../core/rng';
import type { Ctx2D } from '../contract';
import { grain, makeCanvas, type Paint } from './film-look';

type Point = readonly [x: number, y: number];
const PAPER = '#e4e0d9';

/** A ragged line of `n` values in about [-1, 1]: slow drift with fine fibres on top. */
function ragged(seed: number, n: number): number[] {
  const random = rng(seed);
  const octave = (step: number) => {
    const knots = Array.from({ length: Math.ceil(n / step) + 2 }, () => random() * 2 - 1);
    return (i: number) => {
      const at = Math.floor(i / step), t = i / step - at;
      return knots[at]! * (1 - t) + knots[at + 1]! * t;
    };
  };
  const slow = octave(n / 4.5), middle = octave(n / 15), small = octave(n / 50), fine = octave(1);
  return Array.from({ length: n }, (_, i) => slow(i) * 0.6 + middle(i) * 0.2 + small(i) * 0.15 + fine(i) * 0.05);
}

function trace(ctx: Ctx2D, points: readonly Point[]) {
  ctx.beginPath();
  points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
}

/** Soft dark lines along an edge, as the shadow the paper drops on what is behind it. */
function shade(ctx: Ctx2D, points: readonly Point[], width: number) {
  ctx.save();
  ctx.strokeStyle = '#000';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.13;
  for (let i = 1; i <= 6; i++) {
    ctx.lineWidth = width * i / 6;
    trace(ctx, points);
    ctx.stroke();
  }
  ctx.restore();
}

const STEPS = 240;
/** Each pose holds for a few frames, like paper animated by hand: half width at the top and bottom, and torn margin. */
const TEAR = [
  { until: 2, top: 0.004, bottom: 0.004, margin: 1 },
  { until: 5, top: 0.022, bottom: 0.022, margin: 1 },
  { until: 8, top: 0.1, bottom: 0.1, margin: 0.068 },
  { until: 11, top: 0.215, bottom: 0.19, margin: 0.062 },
  { until: 14, top: 0.49, bottom: 0.33, margin: 0.052 },
  { until: 17, top: 0.62, bottom: 0.47, margin: 0.05 },
] as const;
export const TEAR_FRAMES = 17;

/** Rips the outgoing photo open from the middle. The incoming one is a black and white print until the last pose. */
export function tearOpen(ctx: Ctx2D, W: number, H: number, k: number, before: Paint, print: Paint, after: Paint) {
  before(ctx);
  const pose = TEAR.find(p => k < p.until) ?? TEAR.at(-1)!;
  const stage = TEAR.indexOf(pose as (typeof TEAR)[number]);
  const spine = ragged(11, STEPS + 1), leftRag = ragged(23, STEPS + 1), rightRag = ragged(37, STEPS + 1);
  const inLeft = ragged(41, STEPS + 1), inRight = ragged(53, STEPS + 1);
  const line = (side: -1 | 1, inner: boolean): Point[] => spine.map((bend, i) => {
    const t = i / STEPS;
    const half = pose.top + (pose.bottom - pose.top) * t;
    const rag = (side < 0 ? leftRag : rightRag)[i]! * Math.min(0.035, half * 0.8);
    const margin = inner ? pose.margin * (1 + 0.8 * (side < 0 ? inLeft : inRight)[i]!) : 0;
    const x = 0.535 - 0.03 * t + bend * 0.035 + side * (half - margin) + rag;
    return [x * W, (t * 1.04 - 0.02) * H];
  });
  const left = line(-1, false), right = line(1, false);
  const hole = [...left, ...right.toReversed()];
  ctx.save();
  if (stage === 0) {
    // The first cracks: short slivers before the sheet gives way.
    ctx.beginPath();
    for (const [y, h] of [[0.0, 0.05], [0.2, 0.06], [0.33, 0.26], [0.67, 0.09], [0.88, 0.05]] as const) ctx.rect(0, y * H, W, h * H);
    ctx.clip();
  }
  shade(ctx, left, W * 0.035);
  shade(ctx, right, W * 0.035);
  trace(ctx, hole);
  ctx.closePath();
  ctx.fillStyle = PAPER;
  ctx.fill();
  ctx.save();
  ctx.clip();
  grain(ctx, W, H, 5, 0.8, 7);
  grain(ctx, W, H, 6, 0.55, 2.4);
  ctx.restore();
  if (stage >= 2) {
    const a = line(-1, true), b = line(1, true);
    ctx.save();
    trace(ctx, [...a, ...b.toReversed()]);
    ctx.closePath();
    ctx.clip();
    (stage === 5 ? after : print)(ctx);
    if (stage === 2) { ctx.fillStyle = '#0a0f0fb0'; ctx.fillRect(0, 0, W, H); }
    shade(ctx, a, W * 0.09);
    shade(ctx, b, W * 0.09);
    ctx.restore();
  }
  // Loose fibres catch the light along both rips.
  ctx.strokeStyle = '#fffdf8';
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 3;
  trace(ctx, left); ctx.stroke();
  trace(ctx, right); ctx.stroke();
  ctx.restore();
}

let newsprint: ReturnType<typeof makeCanvas>['canvas'] | undefined;
/** Two columns of made-up copy. No real words, so nothing on it can be read as a headline. */
function newspaper() {
  if (newsprint) return newsprint;
  const { canvas, ctx } = makeCanvas(1080, 1000);
  const random = rng(1909);
  const word = () => Array.from({ length: 2 + Math.floor(random() * 7) }, () => 'aeionrstlcdumpgbo'[Math.floor(random() * 17)]).join('');
  ctx.fillStyle = '#d9d5cd';
  ctx.fillRect(0, 0, 1080, 1000);
  ctx.fillStyle = '#23211f';
  ctx.textBaseline = 'top';
  for (const [x, width] of [[14, 610], [660, 410]] as const) {
    let y = 6;
    while (y < 1000) {
      const size = random() < 0.12 ? 58 : 27;
      ctx.font = `${size > 30 ? 700 : 500} ${size}px "Times New Roman", Times, serif`;
      let text = word();
      for (let next = word(); ctx.measureText(`${text} ${next}`).width < width; next = word()) text += ` ${next}`;
      ctx.globalAlpha = 0.72 + random() * 0.28;
      ctx.fillText(text, x, y, width);
      y += size * 1.22;
    }
  }
  ctx.globalAlpha = 0.5;
  ctx.fillRect(640, 0, 3, 1000);
  ctx.globalAlpha = 1;
  grain(ctx, 1080, 1000, 8, 0.6, 3);
  return (newsprint = canvas);
}

/** Top and bottom edge of the newspaper on each frame, as a share of the height. */
const NEWS = [[0.93, 1.05], [0.79, 0.87], [0.755, 0.85], [0.44, 0.845], [0.21, 0.53], [0.21, 0.31], [0.185, 0.3], [0.02, 0.13], [-0.03, 0.105], [-0.1, 0.045]] as const;
export const NEWS_FRAMES = NEWS.length;

/** A strip of newspaper sweeps up the picture and leaves the next photo, scratched and overexposed, behind it. */
export function newsSweep(ctx: Ctx2D, W: number, H: number, k: number, before: Paint, after: Paint) {
  before(ctx);
  const [top, bottom] = NEWS[Math.min(k, NEWS.length - 1)]!;
  const edge = (seed: number, y: number, amp: number): Point[] =>
    ragged(seed, STEPS + 1).map((v, i) => [(i / STEPS * 1.04 - 0.02) * W, (y + v * amp) * H]);
  const upper = edge(61 + k, top, 0.03), rim = edge(61 + k, top + 0.012, 0.03), lower = edge(83 + k, bottom, 0.022);
  const below = (points: Point[], fill: () => void) => {
    ctx.save();
    trace(ctx, [...points, [W * 1.02, H * 1.1], [-W * 0.02, H * 1.1]]);
    ctx.closePath();
    ctx.clip();
    fill();
    ctx.restore();
  };
  shade(ctx, upper, W * 0.04);
  below(upper, () => { ctx.fillStyle = '#f3f0ea'; ctx.fillRect(0, 0, W, H); });
  below(rim, () => ctx.drawImage(newspaper(), 0, top * H - 40 - k * 37, W, H * 0.54));
  below(lower, () => {
    after(ctx);
    ctx.save();
    if (k >= 5) {
      ctx.globalCompositeOperation = 'color-dodge';
      ctx.fillStyle = k >= 7 ? '#4d4d4d' : '#2a2a2a';
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
    scratches(ctx, W, H, k < 7 ? 3 : 4);
  });
  shade(ctx, lower, W * 0.03);
}

function scratches(ctx: Ctx2D, W: number, H: number, seed: number) {
  const random = rng(seed);
  ctx.save();
  ctx.strokeStyle = '#fffdf5';
  ctx.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const x = random() * W, y = (0.25 + random() * 0.72) * H, length = (0.15 + random() * 0.6) * W, angle = -0.35 - random() * 0.5;
    ctx.globalAlpha = 0.45 + random() * 0.45;
    ctx.lineWidth = 2 + random() * 4;
    ctx.setLineDash([20 + random() * 120, 6 + random() * 30]);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle) * length, y + Math.sin(angle) * length);
    ctx.stroke();
  }
  ctx.restore();
}

/** Outer and inner radii of the crumpled ring, as shares of the width and height, and how far its sides have worn away. */
const CRUMPLE = [
  { until: 2, outer: [0.115, 0.07], inner: [0, 0], open: 0 },
  { until: 4, outer: [0.125, 0.074], inner: [0.05, 0.008], open: 0 },
  { until: 5, outer: [0.19, 0.115], inner: [0.1, 0.016], open: 0 },
  { until: 7, outer: [0.2, 0.155], inner: [0.125, 0.032], open: 0.05 },
  { until: 9, outer: [0.26, 0.225], inner: [0.18, 0.105], open: 0.2 },
  { until: 11, outer: [0.32, 0.29], inner: [0.25, 0.19], open: 0.45 },
  { until: 12, outer: [0.4, 0.375], inner: [0.33, 0.27], open: 0.55 },
  { until: 14, outer: [0.54, 0.49], inner: [0.45, 0.38], open: 0.6 },
  { until: 16, outer: [0.74, 0.62], inner: [0.56, 0.47], open: 0.5 },
] as const;
export const CRUMPLE_FRAMES = 16;

/** A ball of paper unfolds into a ring, and the next photo shows through the hole. */
export function crumpleOpen(ctx: Ctx2D, W: number, H: number, k: number, before: Paint, after: Paint) {
  before(ctx);
  const pose = CRUMPLE.find(p => k < p.until) ?? CRUMPLE.at(-1)!;
  const stage = CRUMPLE.indexOf(pose as (typeof CRUMPLE)[number]);
  const random = rng(700 + stage), count = 26, bands = 4;
  const cx = W * (0.56 - stage * 0.007), cy = H * 0.475;
  const bulge = ragged(610 + (stage >> 1), count), bite = ragged(640 + (stage >> 1), count);
  // Rows of points from the torn hole out to the rim. Folds pull them out of line.
  const rows = Array.from({ length: bands + 1 }, (_, band) => Array.from({ length: count }, (_, i): Point => {
    const t = band / bands, inside = band > 0 && band < bands;
    const angle = (i + (random() - 0.5) * (inside ? 1.5 : 0.7)) / count * Math.PI * 2;
    // The sides tear through first, so late poses keep paper above and below only.
    const side = Math.abs(Math.cos(angle)) ** 1.5 * pose.open;
    const rim = 1 + bulge[i]! * 0.2 + (random() - 0.5) * 0.06;
    const hole = 1 + bite[i]! * 0.95 + (random() - 0.5) * 0.1;
    const place = (axis: 0 | 1) => {
      const far = pose.outer[axis] * rim, near = Math.min(far * 0.96, pose.inner[axis] * hole);
      const from = near + (far - near) * side;
      return from + (far - from) * Math.min(1, Math.max(0, t + (inside ? (random() - 0.5) * 0.3 : 0)));
    };
    return [cx + Math.cos(angle) * place(0) * W, cy + Math.sin(angle) * place(1) * H];
  }));
  const hole = rows[0]!, rim = rows[bands]!;
  const closed = (points: readonly Point[]) => { trace(ctx, points); ctx.closePath(); };

  shade(ctx, [...rim, rim[0]!], W * 0.045);
  closed(hole);
  ctx.save();
  ctx.clip();
  after(ctx);
  shade(ctx, [...hole, hole[0]!], W * 0.06);
  ctx.restore();
  // Each facet runs from lit to shaded, which reads as a crease where two of them meet.
  const facet = (a: Point, b: Point, c: Point) => {
    const lit = 0.93 + random() * 0.07, dim = lit - 0.02 - random() ** 2 * 0.2;
    const fold = ctx.createLinearGradient(a[0], a[1], (b[0] + c[0]) / 2, (b[1] + c[1]) / 2);
    fold.addColorStop(0, `rgb(${246 * lit},${240 * lit},${234 * lit})`);
    fold.addColorStop(1, `rgb(${244 * dim},${236 * dim},${229 * dim})`);
    ctx.fillStyle = ctx.strokeStyle = fold;
    ctx.lineWidth = 1.5;
    closed([a, b, c]);
    ctx.fill();
    ctx.stroke();
  };
  for (let band = 0; band < bands; band++) for (let i = 0; i < count; i++) {
    const j = (i + 1) % count, near = rows[band]!, far = rows[band + 1]!;
    if ((i + band) % 2) { facet(near[i]!, near[j]!, far[i]!); facet(far[j]!, near[j]!, far[i]!); }
    else { facet(near[i]!, far[i]!, far[j]!); facet(near[j]!, near[i]!, far[j]!); }
  }
}
