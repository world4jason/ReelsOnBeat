import type { Ctx2D } from '../contract';

const W = 1080;
const H = 1920;
const PAPER = '#fafafa';

/** Paints one photo over the whole stage. */
export type Paint = (ctx: Ctx2D) => void;
export type RecordTransition = 'slash' | 'lens' | 'fan' | 'petals' | 'flash' | 'diamonds' | 'dissolve' | 'shatter' | 'zoom' | 'tiles';

type Spec = {
  /** Reference frames in which only the outgoing photo moves, before the cut. */
  lead: number;
  /** Reference frames from the cut until the incoming photo is clean. */
  main: number;
  /** The incoming photo opens on plain paper or black, so the outgoing one is already gone. */
  backdrop?: boolean;
  out?: (ctx: Ctx2D, frame: number, from: Paint) => void;
  in: (ctx: Ctx2D, frame: number, to: Paint, from: Paint) => void;
};

type Keys = readonly (readonly [frame: number, value: number])[];

export function keyed(keys: Keys, frame: number): number {
  const right = keys.findIndex(([at]) => at >= frame);
  if (right < 0) return keys.at(-1)![1];
  if (right === 0) return keys[0]![1];
  const [a, from] = keys[right - 1]!;
  const [b, to] = keys[right]!;
  return from + (to - from) * (frame - a) / (b - a);
}

/** Repeatable variation. Preview and export must draw the same shapes. */
const noise = (n: number) => {
  const value = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return value - Math.floor(value);
};

function clipped(ctx: Ctx2D, path: () => void, paint: Paint, alpha = 1) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.beginPath();
  path();
  ctx.clip();
  ctx.globalAlpha *= Math.min(1, alpha);
  paint(ctx);
  ctx.restore();
}

function fill(ctx: Ctx2D, color: string, alpha = 1) {
  ctx.save();
  ctx.globalAlpha *= Math.max(0, Math.min(1, alpha));
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/** Continues the photo past its edges as mirrored copies, so a slide never shows a gap. */
export function mirrored(ctx: Ctx2D, paint: Paint, dx: number, scale = 1) {
  ctx.save();
  ctx.translate(W / 2 + dx, H / 2);
  ctx.scale(scale, scale);
  ctx.translate(-W / 2, -H / 2);
  // Copies sit one pixel under the centre photo, which hides the seam.
  const rows = scale < 1 ? [-1, 1, 0] : [0];
  const columns = scale < 1 ? [-1, 1, 0] : dx > 0 ? [-1, 0] : dx < 0 ? [1, 0] : [0];
  for (const row of rows) for (const column of columns) {
    ctx.save();
    ctx.translate(column * (W - 1) + (column ? W : 0), row * (H - 1) + (row ? H : 0));
    ctx.scale(column ? -1 : 1, row ? -1 : 1);
    paint(ctx);
    ctx.restore();
  }
  ctx.restore();
}

/** Averages several positions of one photo into motion blur. */
export function smear(ctx: Ctx2D, count: number, paint: (ctx: Ctx2D, step: number) => void) {
  for (let i = 0; i < count; i++) {
    ctx.save();
    ctx.globalAlpha /= i + 1;
    paint(ctx, count === 1 ? 0 : i / (count - 1) - .5);
    ctx.restore();
  }
}

const SOFT = 24;
const smalls = new WeakMap<Ctx2D, OffscreenCanvas | HTMLCanvasElement>();

/** Defocus without `ctx.filter`, which Safari canvases do not support. */
function soft(ctx: Ctx2D, paint: Paint) {
  let canvas = smalls.get(ctx);
  if (!canvas) {
    canvas = typeof OffscreenCanvas === 'undefined'
      ? Object.assign(document.createElement('canvas'), { width: W / SOFT, height: H / SOFT })
      : new OffscreenCanvas(W / SOFT, H / SOFT);
    smalls.set(ctx, canvas);
  }
  const small = canvas.getContext('2d') as Ctx2D | null;
  if (!small) { paint(ctx); return; }
  small.setTransform(1 / SOFT, 0, 0, 1 / SOFT, 0, 0);
  small.imageSmoothingQuality = 'high';
  small.clearRect(0, 0, W, H);
  paint(small);
  ctx.drawImage(canvas, 0, 0, W, H);
}

/** Pushes highlights to white first, the way the reference burns out a shot. */
export function overexposed(ctx: Ctx2D, paint: Paint, amount: number) {
  paint(ctx);
  for (let left = amount; left > .01; left--) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha *= Math.min(1, left);
    paint(ctx);
    ctx.restore();
  }
}

function diamond(ctx: Ctx2D, x: number, y: number, radius: number) {
  ctx.moveTo(x, y - radius);
  ctx.lineTo(x + radius, y);
  ctx.lineTo(x, y + radius);
  ctx.lineTo(x - radius, y);
  ctx.closePath();
}

function outline(ctx: Ctx2D, x: number, y: number, radius: number, color: string, width: number, alpha: number) {
  if (radius <= 0 || alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.beginPath();
  diamond(ctx, x, y, radius);
  ctx.stroke();
  ctx.restore();
}

// Reference frames 133–183. `lean` is the band's horizontal run per unit of height.
const slashLean: Keys = [[0, 0], [1, .089], [2, .28], [4, .53], [7, .65], [11, .69], [31, .7], [43, .62], [47, .56], [50, .5625]];
const slashHalf: Keys = [[0, .5], [1, .52], [2, .58], [4, .62], [7, .66], [11, .683], [31, .4], [43, .22], [47, .12], [49, .035], [50, 0]];

function slash(ctx: Ctx2D, frame: number, to: Paint, from: Paint) {
  soft(ctx, to);
  // The photo behind comes into focus as the band closes.
  if (frame > 44) clipped(ctx, () => ctx.rect(0, 0, W, H), to, (frame - 44) / 6);
  const lean = keyed(slashLean, frame) * H / 2;
  const half = keyed(slashHalf, frame) * W;
  clipped(ctx, () => {
    ctx.moveTo(W / 2 - lean - half, 0);
    ctx.lineTo(W / 2 - lean + half, 0);
    ctx.lineTo(W / 2 + lean + half, H);
    ctx.lineTo(W / 2 + lean - half, H);
    ctx.closePath();
  }, from);
}

const lensSlide: Keys = [[0, 0], [2, .03], [4, .09], [6, .18], [8, .32]];
const lensEdge: Keys = [[0, .05], [1, .28], [2, .52], [3, .66], [4, .76], [5, .85], [6, .91], [7, .96], [8, 1.01]];
const lensArrival: Keys = [[0, -.32], [1, -.24], [2, -.17], [4, -.08], [6, -.03], [8, 0]];

function lensOut(ctx: Ctx2D, frame: number, from: Paint) {
  mirrored(ctx, from, keyed(lensSlide, frame) * W);
}

function lens(ctx: Ctx2D, frame: number, to: Paint, from: Paint) {
  const radius = W * 1.4;
  const edge = keyed(lensEdge, frame) * W;
  const disc = (left: number) => () => ctx.arc(left + radius, H / 2, radius, 0, Math.PI * 2);
  mirrored(ctx, to, keyed(lensArrival, frame) * W);
  // Fading reflections of the outgoing photo stay on the side already crossed.
  const ghost = .34 * (1 - frame / 6);
  for (const size of [.62, .86, 1.1]) {
    clipped(ctx, () => {
      ctx.rect(0, 0, W, H);
      ctx.arc(W * .3, H * .56, W * size, 0, Math.PI * 2, true);
    }, from, ghost);
  }
  const shift = (.32 + frame * .16) * W;
  clipped(ctx, disc(edge), c => soft(c, s => mirrored(s, from, shift % W)));
  clipped(ctx, disc(edge + W * .27), c => mirrored(c, from, (shift * .8) % W));
  ctx.save();
  ctx.strokeStyle = '#ffffff';
  ctx.globalAlpha *= .5;
  ctx.lineWidth = 5;
  ctx.beginPath();
  disc(edge)();
  ctx.stroke();
  ctx.restore();
}

// Opening angles in degrees from the horizontal, frames 316–348.
const fanWide: Keys = [[0, 0], [2, .5], [6, 2], [8, 7], [10, 16], [12, 31], [14, 69], [16, 77], [18, 81], [20, 83], [24, 87], [32, 90]];
const fanMiddle: Keys = [[4, 0], [8, 5], [10, 9], [12, 19], [14, 38], [16, 58], [18, 69], [20, 77], [24, 84], [28, 88], [32, 90]];
const fanInner: Keys = [[8, 0], [10, 4], [12, 10], [14, 20], [16, 30], [18, 48], [20, 70], [22, 78], [24, 82], [28, 87], [32, 90]];

function fan(ctx: Ctx2D, frame: number, to: Paint) {
  fill(ctx, PAPER);
  for (const [keys, alpha] of [[fanWide, .45], [fanMiddle, .55], [fanInner, 1]] as const) {
    const angle = keyed(keys, frame) * Math.PI / 180;
    if (angle <= 0) continue;
    clipped(ctx, () => {
      for (const side of [0, Math.PI]) {
        ctx.moveTo(W / 2, H / 2);
        ctx.arc(W / 2, H / 2, H, side - angle, side + angle);
        ctx.closePath();
      }
    }, to, alpha);
  }
}

const petalRadius: Keys = [[0, 40], [2, 180], [8, 300], [12, 370], [16, 480], [20, 620], [24, 800], [28, 960], [32, 1180], [36, 1500]];
const petalSweep: Keys = [[0, 12], [4, 45], [8, 80], [12, 125], [16, 180]];

function petals(ctx: Ctx2D, frame: number, to: Paint) {
  fill(ctx, PAPER);
  const step = Math.PI / 6;
  const radius = keyed(petalRadius, frame);
  const sweep = keyed(petalSweep, frame) * Math.PI / 180;
  for (let ring = 0; ring < 3; ring++) {
    clipped(ctx, () => {
      for (let i = -6; i < 6; i++) {
        const middle = (i + .5) * step + ring * step / 3;
        const grown = Math.min(1, (sweep + step - Math.abs(middle)) / (step * 1.6));
        if (grown <= 0) continue;
        const reach = radius * (1.15 - ring * .2) * (i % 2 ? 1 : .84) * grown;
        ctx.moveTo(W * .72, H / 2);
        ctx.arc(W * .72, H / 2, reach, Math.PI + middle - step / 2, Math.PI + middle + step / 2);
        ctx.closePath();
      }
    }, to, ring < 2 ? .4 : keyed([[0, .3], [10, .5], [16, .8], [20, 1]], frame));
  }
}

function flashOut(ctx: Ctx2D, frame: number, from: Paint) {
  overexposed(ctx, from, keyed([[0, 1.4], [2, 3], [5, 5]], frame));
  fill(ctx, PAPER, keyed([[2, 0], [5, .5]], frame));
}

function flash(ctx: Ctx2D, frame: number, to: Paint) {
  overexposed(ctx, to, keyed([[0, 6], [3, 4], [5, 2], [7, .5], [8, 0]], frame));
  fill(ctx, PAPER, keyed([[0, 1], [1, .5], [3, .2], [5, 0]], frame));
}

const diamondMain: Keys = [[3, 0], [5, 30], [8, 96], [11, 190], [14, 290], [18, 432], [22, 587], [26, 746], [30, 915], [34, 1100], [38, 1300], [42, 1540]];
const diamondTop: Keys = [[0, 0], [2, 15], [5, 35], [11, 90], [18, 183], [30, 300], [36, 420]];
const diamondBottom: Keys = [[7, 0], [14, 60], [18, 117], [22, 160], [30, 260], [36, 380]];
const diamondLine: Keys = [[9, 0], [11, 120], [18, 290], [22, 362], [26, 430], [34, 535], [42, 600], [46, 645], [50, 710], [53, 800], [56, 960], [59, 1180], [60, 1540]];
const diamondEcho: Keys = [[14, 0], [22, 170], [30, 210], [38, 340], [42, 500], [46, 705], [50, 850], [54, 1540]];

function diamonds(ctx: Ctx2D, frame: number, to: Paint) {
  const y = H * .475;
  fill(ctx, PAPER);
  clipped(ctx, () => {
    diamond(ctx, W * .52, H * .02, keyed(diamondTop, frame));
    diamond(ctx, W * .43, H * .945, keyed(diamondBottom, frame));
  }, to);
  clipped(ctx, () => diamond(ctx, W / 2, y, keyed(diamondMain, frame)), to);
  const corner = keyed([[16, 0], [22, 110], [30, 220], [36, 330]], frame);
  const cornerAlpha = keyed([[16, 0], [20, .6], [32, .6], [38, 0]], frame);
  outline(ctx, W * 1.1, H * .04, corner, '#9db3d3', 14, cornerAlpha);
  outline(ctx, W * 1.08, H * .95, corner, '#9aa3b2', 14, cornerAlpha);
  outline(ctx, W / 2, y, keyed(diamondEcho, frame), '#ffffff', 5, .4);
  outline(ctx, W / 2, y, keyed(diamondLine, frame), '#ffffff', 24, .18);
  outline(ctx, W / 2, y, keyed(diamondLine, frame), '#ffffff', 9, 1);
}

const COLUMNS = 18;
const ROWS = 32;
const corner = (column: number, row: number): [number, number] => [
  (column + (noise(row * 31 + column) - .5) * .95) * W / COLUMNS,
  (row + (noise(row * 17 + column * 7 + 5) - .5) * .95) * H / ROWS,
];
/** Ragged pieces that let go around the horizon first, then toward the top and bottom. */
const shards = Array.from({ length: (COLUMNS + 2) * (ROWS + 2) }, (_, index) => {
  const column = index % (COLUMNS + 2) - 1;
  const row = Math.floor(index / (COLUMNS + 2)) - 1;
  const patch = noise(Math.floor(column / 4) * 13 + Math.floor(row / 3) * 29);
  const distance = Math.abs((row + .5) / ROWS - .47) / .53;
  return {
    at: Math.min(.98, distance * .62 + patch * .24 + noise(index + 91) * .14),
    points: [corner(column, row), corner(column + 1, row), corner(column + 1, row + 1), corner(column, row + 1)],
  };
});

/** The first gap opens at once, waits, then the rest breaks away. */
const shatterLevel: Keys = [[0, .12], [1, .24], [2, .3], [5, .36], [6, .5], [7, .68], [8, .88], [9, 1]];

function shatter(ctx: Ctx2D, frame: number, to: Paint, from: Paint) {
  const level = keyed(shatterLevel, frame);
  from(ctx);
  clipped(ctx, () => {
    for (const { at, points } of shards) {
      if (level < at) continue;
      points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.closePath();
    }
  }, to);
}

function zoomOut(ctx: Ctx2D, frame: number, from: Paint) {
  const p = (frame / 6) ** 2;
  smear(ctx, p > .05 ? 4 : 1, (c, step) => mirrored(c, from, 0, 1 - .24 * p + step * .05 * p));
}

function zoom(ctx: Ctx2D, frame: number, to: Paint) {
  const left = (1 - frame / 6) ** 2;
  smear(ctx, left > .02 ? 7 : 1, (c, step) => mirrored(c, to, 0, 1 + .34 * left + step * .16 * left));
}

type Tile = { x: number; y: number; size: Keys };
const tiles: readonly Tile[] = [
  { x: .52, y: .11, size: [[-2, 60], [0, 190], [4, 270], [10, 330], [18, 400], [30, 460]] },
  { x: .75, y: .28, size: [[-1, 30], [4, 140], [10, 165], [14, 190], [30, 280]] },
  { x: .2, y: .29, size: [[1, 40], [4, 165], [8, 220], [12, 270], [16, 300], [26, 430]] },
  { x: .86, y: .1, size: [[2, 60], [4, 120], [8, 185], [16, 240], [26, 340]] },
  { x: .21, y: .68, size: [[2, 50], [4, 120], [8, 285], [16, 440], [26, 560]] },
  { x: .36, y: .41, size: [[7, 20], [14, 75], [26, 150]] },
  { x: .8, y: .51, size: [[9, 90], [14, 200], [18, 250], [28, 350]] },
  { x: .12, y: .17, size: [[13, 60], [18, 170], [28, 260], [40, 340]] },
  { x: .58, y: .53, size: [[15, 50], [20, 130], [26, 200], [40, 290]] },
  { x: .79, y: .92, size: [[17, 40], [22, 140], [28, 230], [40, 360]] },
];

function tileWall(ctx: Ctx2D, frame: number, to: Paint) {
  fill(ctx, '#000');
  clipped(ctx, () => ctx.rect(0, 0, W, H), to, (frame - 18) / 16);
  const edge = 1 - Math.max(0, Math.min(1, (frame - 34) / 18));
  for (const { x, y, size } of tiles) {
    const start = size[0]![0];
    if (frame < start) continue;
    const alpha = Math.min(1, (frame - start + 2) / 9);
    const radius = keyed(size, frame);
    outline(ctx, W * x, H * y, radius + 8, '#000', 30, .35 * alpha * edge);
    clipped(ctx, () => diamond(ctx, W * x, H * y, radius), to, alpha);
    outline(ctx, W * x, H * y, radius, '#000', 13, .85 * alpha * edge);
  }
}

export const recordTransitions: Record<RecordTransition, Spec> = {
  slash: { lead: 0, main: 50, in: slash },
  lens: { lead: 8, main: 8, out: lensOut, in: lens },
  fan: { lead: 0, main: 32, backdrop: true, in: fan },
  petals: { lead: 0, main: 36, backdrop: true, in: petals },
  flash: { lead: 5, main: 8, backdrop: true, out: flashOut, in: flash },
  diamonds: { lead: 0, main: 60, backdrop: true, in: diamonds },
  dissolve: {
    lead: 0, main: 4,
    in(ctx, frame, to, from) { from(ctx); clipped(ctx, () => ctx.rect(0, 0, W, H), to, (frame + 1.6) / 5); },
  },
  shatter: { lead: 0, main: 9, in: shatter },
  zoom: { lead: 6, main: 6, backdrop: true, out: zoomOut, in: zoom },
  tiles: { lead: 0, main: 54, backdrop: true, in: tileWall },
};
