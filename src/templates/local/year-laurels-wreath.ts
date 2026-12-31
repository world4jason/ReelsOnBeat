import { FPS } from '../../core/timeline';
import type { Ctx2D } from '../contract';

export type LaurelLeaf = Readonly<{ x: number; y: number; angle: number; length: number }>;
export type ClosingLevels = Readonly<{ wreath: number; thanks: number; next: number }>;

// Leaf joints of the right branch, measured on the closing card from the foot to the
// last pair. x grows outward from the centre of the wreath, y grows down.
const JOINTS = [
  [170.7, 157], [191.7, 138.7], [212.3, 115.3], [226.7, 90.3], [237.7, 63], [244, 34.7],
  [246, 6], [243.3, -23.7], [236.7, -52], [225.7, -79], [211, -103.7], [192.3, -125.7],
] as const;
const STEM_END = [182.7, -137] as const;
const TIP = [171, -145.7] as const;
const FOOT_LEAF = 33;
const TOP_LEAF = 19;
const STEM_WIDTH = 3;

function pairAt(index: number): LaurelLeaf[] {
  const [x, y] = JOINTS[index]!;
  const before = JOINTS[Math.max(0, index - 1)]!;
  const after = JOINTS[index + 1] ?? TIP;
  const direction = Math.atan2(after[1] - before[1], after[0] - before[0]);
  const progress = index / (JOINTS.length - 1);
  const length = TOP_LEAF + (FOOT_LEAF - TOP_LEAF) * (1 - progress) ** 0.8;
  const spread = 0.62 + 0.14 * Math.abs(1 - 2 * progress);
  return [-spread, spread].map((turn) => ({ x, y, angle: direction + turn, length }));
}

const tipAngle = Math.atan2(TIP[1] - STEM_END[1], TIP[0] - STEM_END[0]);
/** Every leaf of the right branch. The left branch mirrors it. */
export const laurelLeaves: readonly LaurelLeaf[] = [
  ...JOINTS.flatMap((_, index) => pairAt(index)),
  ...[-0.8, 0, 0.8].map((turn) => ({ x: TIP[0], y: TIP[1], angle: tipAngle + turn, length: 18.5 })),
];

function leaf(ctx: Ctx2D, { x, y, angle, length }: LaurelLeaf, side: number) {
  const point = (along: number, across: number) => [
    side * (x + Math.cos(angle) * along - Math.sin(angle) * across),
    y + Math.sin(angle) * along + Math.cos(angle) * across,
  ] as const;
  const tip = point(length, 0);
  const belly = 0.34 * length;
  ctx.moveTo(side * x, y);
  ctx.bezierCurveTo(...point(0.2 * length, belly * 0.8), ...point(0.6 * length, belly), ...tip);
  ctx.bezierCurveTo(...point(0.6 * length, -belly), ...point(0.2 * length, -belly * 0.8), side * x, y);
}

/** Two laurel branches around `(x, y)`. `spread` moves each branch outward to make room for wide text. */
export function drawLaurel(ctx: Ctx2D, x: number, y: number, scale: number, spread: number, color: string): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = STEM_WIDTH;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * spread, 0);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.moveTo(side * JOINTS[0][0], JOINTS[0][1]);
    for (const [jointX, jointY] of [...JOINTS.slice(1), STEM_END]) ctx.lineTo(side * jointX, jointY);
    ctx.stroke();
    // One path per leaf: opposite windings in a shared path would cut holes where leaves meet.
    for (const item of laurelLeaves) {
      ctx.beginPath();
      leaf(ctx, item, side);
      ctx.fill();
    }
    ctx.restore();
  }
  ctx.restore();
}

const between = (frame: number, from: number, to: number) =>
  Math.max(0, Math.min(1, (frame / FPS - from) / (to - from)));

/** Opacity of the wreath and of the two cards inside it. */
export function closingLevels(frame: number): ClosingLevels {
  const thanks = between(frame, 30.875, 31.125) * (1 - between(frame, 33.96, 34.58));
  const next = between(frame, 34.54, 34.92);
  return { wreath: frame / FPS >= 34.58 ? 1 : thanks, thanks, next };
}

/** Opacity of the resting awards, which overlap the first moments of the closing card. */
export const creditsLevel = (frame: number): number => 1 - between(frame, 31.18, 31.43);
