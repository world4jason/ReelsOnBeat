import { ease, FPS, MIN_FRAMES } from '../core/timeline';
import { type Scene, type ScenePhoto, STAGE, type Template } from './contract';
import { sampleAtVideoFrame } from './shared/video-timing';

// Photos on white, uncropped and square to the page, with hard cuts in the spiral. First a clockwise spiral
// is built from the middle outwards and taken back in reverse; then, on the beat, large photos pile up.
// The numbers below were measured frame by frame on the reference video.

/** The frames at which the spiral's photos appear. */
const ADDS = [5, 7, 9, 12, 14, 16, 18, 20, 23, 26, 30, 33, 36, 41];
/** From the last photo of the spiral to the first one taken back. */
const SPIRAL_HOLD = 5;
/** The gaps between removals: the first half slows down, the second half rattles off. */
const SLOW_GAPS = [6, 7, 7, 9, 15, 16];
const RATTLE_GAPS = [2, 2, 2, 3, 2, 2, 2];
/** The spiral, innermost first: the centre in % of the stage, the area in % of the stage. */
const SPIRAL: readonly (readonly [x: number, y: number, area: number])[] = [
  [39, 65, 1.0],
  [32.6, 48.9, 1.2],
  [45.6, 41.6, 1.9],
  [59.9, 46.5, 1.7],
  [62, 72, 3.3],
  [46.7, 86, 3.9],
  [29.2, 92, 3.4],
  [11.7, 60.7, 7.2],
  [16.9, 31.9, 3.8],
  [36.3, 16.7, 7.2],
  [55.8, 10.2, 3.1],
  [77.9, 30.3, 5.4],
  [88.3, 58, 7.2],
  [78.2, 93, 6.0],
];
/** The pile's centres in % of the stage, first photo first. */
const PILE: readonly (readonly [x: number, y: number])[] = [
  [25, 27], [50, 36], [73, 37], [75, 74], [27, 59], [19, 75], [45, 69], [81, 25],
  [50, 22], [29, 34], [50, 50], [82, 50], [64, 83], [18, 18], [23, 50], [33, 78],
];
const PILE_AREA = 13.7;
/** The photo in the middle of the pile stays above everything that lands after it. */
const ON_TOP = 10;
const BEAT = 15.65;
const SLOWEST_BEAT = 30;
/** The frames after the one on which the last photo lands. */
const END_HOLD = 16;
const MAX_FRAMES = 60 * FPS;

const timelines = new Map<number, ReturnType<typeof makeTimeline>>();

function timeline(n: number) {
  let result = timelines.get(n);
  if (!result) timelines.set(n, (result = makeTimeline(n)));
  return result;
}

function makeTimeline(n: number) {
  const spiral = Math.min(ADDS.length, n);
  const adds = ADDS.slice(0, spiral);
  const slow = Math.ceil(spiral / 2);
  const gaps = [...SLOW_GAPS.slice(0, slow - 1), ...RATTLE_GAPS.slice(0, spiral - slow)];
  let at = adds[spiral - 1]! + SPIRAL_HOLD;
  const removals = [at, ...gaps.map((gap) => (at += gap))];
  // The frame of the last removal is the one blank frame.
  const pileStart = at + 1;
  // Give every uploaded photo its own landing beat. Frames reuse the same
  // sixteen positions in pages when an album is longer than one page.
  const pile = n;
  const lengthAt = (beat: number) => pileStart + Math.round((pile - 1) * beat) + 1 + END_HOLD;
  // Too few photos to last: each beat takes longer, and what is still missing goes into the final hold.
  const beat =
    pile <= 1 || lengthAt(BEAT) >= MIN_FRAMES
      ? BEAT
      : Math.min(SLOWEST_BEAT, (MIN_FRAMES - 1 - END_HOLD - pileStart) / Math.max(1, pile - 1));
  return {
    adds,
    removals,
    beats: Array.from({ length: pile }, (_, i) => pileStart + Math.round(i * beat)),
    total: Math.min(MAX_FRAMES, Math.max(MIN_FRAMES, Math.round(lengthAt(beat)))),
  };
}

const frames = (n: number) => timeline(n).total;

type Rect = { x: number; y: number; width: number; height: number };
type Placed = Rect & { photo: ScenePhoto; startedAt: number; landedAt?: number };

function sampleAt(photo: ScenePhoto, frame: number, start: number) {
  return sampleAtVideoFrame(photo, frame - start);
}

/** The size that keeps the photo's shape and covers this share of the stage, unless that makes a side too long. */
function sizeFor({ aspect }: ScenePhoto, share: number) {
  const area = (STAGE.width * STAGE.height * share) / 100;
  const width = Math.sqrt(area * aspect);
  const height = width / aspect;
  // The longest sides allowed shrink with the photo, so a small one of an extreme shape stays small.
  const reach = Math.sqrt(share / PILE_AREA);
  const fit = Math.min(1, (0.62 * STAGE.width * reach) / width, (0.4 * STAGE.height * reach) / height);
  return { width: width * fit, height: height * fit };
}

/** The rectangle around this centre, pushed inside the stage. */
function inside(cx: number, cy: number, { width, height }: { width: number; height: number }): Rect {
  return {
    x: Math.min(STAGE.width - width, Math.max(0, cx - width / 2)),
    y: Math.min(STAGE.height - height, Math.max(0, cy - height / 2)),
    width,
    height,
  };
}

/** White left between two photos of the spiral where their shapes allow it. */
const GAP = 16;
const PASSES = 240;

/**
 * The spiral. The ellipse of the tall stage gives each photo its place; shapes differ from the
 * reference's, so photos that run into each other are then pushed apart, a little on each pass, while
 * a pull that fades out holds each one near its place.
 */
function spiralOf(photos: readonly ScenePhoto[]): Placed[] {
  const spiral = photos.slice(0, SPIRAL.length).map((photo, i) => {
    const [px, py, share] = SPIRAL[i]!;
    const size = sizeFor(photo, share);
    const home = inside((px / 100) * STAGE.width, (py / 100) * STAGE.height, size);
    return { photo, startedAt: ADDS[i]!, home, ...home };
  });
  for (let pass = 0; pass < PASSES; pass++) {
    const pull = 0.08 * Math.max(0, 1 - (2 * pass) / PASSES);
    for (const photo of spiral) {
      photo.x += (photo.home.x - photo.x) * pull;
      photo.y += (photo.home.y - photo.y) * pull;
    }
    for (const [i, a] of spiral.entries()) {
      for (const b of spiral.slice(i + 1)) {
        const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) + GAP;
        const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) + GAP;
        if (across <= 0 || down <= 0) continue;
        // Apart along the way that is shorter; half each.
        const axis = across < down ? 'x' : 'y';
        const side = axis === 'x' ? 'width' : 'height';
        const push = (Math.min(across, down) / 2) * (a[axis] + a[side] / 2 <= b[axis] + b[side] / 2 ? 1 : -1);
        a[axis] = Math.min(STAGE[side] - a[side], Math.max(0, a[axis] - push));
        b[axis] = Math.min(STAGE[side] - b[side], Math.max(0, b[axis] + push));
      }
    }
  }
  return spiral.map(({ photo, startedAt, x, y, width, height }) => ({ photo, startedAt, x, y, width, height }));
}

/** The layout takes many passes, so it is kept for as long as its photos are. */
const spirals = new WeakMap<readonly ScenePhoto[], Placed[]>();

/** What lies on the page at `frame`, bottom first. */
function pageAt(frame: number, { photos }: Scene): Placed[] {
  const { adds, removals, beats } = timeline(photos.length);
  if (frame < beats[0]!) {
    // The spiral's last photo is the first to go, so what is left is always its beginning.
    const added = adds.filter((at) => at <= frame).length;
    const count = Math.min(added, adds.length - removals.filter((at) => at <= frame).length);
    if (count === 0) return [];
    let spiral = spirals.get(photos);
    if (!spiral) spirals.set(photos, (spiral = spiralOf(photos)));
    return spiral.slice(0, count);
  }
  const landed = beats.filter((at) => at <= frame).length;
  if (landed === 0) return [];
  const page = Math.floor((landed - 1) / PILE.length);
  const first = page * PILE.length;
  const shown = beats.slice(first, Math.min(landed, first + PILE.length)).map((landedAt, i) => {
    const photo = photos[first + i]!;
    const [px, py] = PILE[i]!;
    const at = inside((px / 100) * STAGE.width, (py / 100) * STAGE.height, sizeFor(photo, PILE_AREA));
    return { photo, startedAt: landedAt, ...at, landedAt };
  });
  const top = shown[ON_TOP];
  return top ? [...shown.slice(0, ON_TOP), ...shown.slice(ON_TOP + 1), top] : shown;
}

export const pile: Template = {
  id: 'pile',
  frames,
  durationFor: (n) => frames(n) / FPS,
  // Up to sixteen at once: only the small tier stays within what may be held in memory.
  assetsAt: (frame, scene) => pageAt(frame, scene).map(({ photo, startedAt }) => {
    const sample = sampleAt(photo, frame, startedAt);
    return { id: photo.id, tier: 'S' as const, ...(sample === undefined ? {} : { sample }) };
  }),
  draw(ctx, frame, scene, assets) {
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, STAGE.width, STAGE.height);
    const { beats, total } = timeline(scene.photos.length);
    const last = beats.at(-1)!;
    // Start the full pile a little smaller on long holds, so the camera never crops an edge.
    ctx.save();
    if (total - last > FPS && frame >= beats[0]!) {
      const zoom = 0.985 + 0.015 * ease.smooth((frame - last) / (total - 1 - last));
      ctx.translate((STAGE.width * (1 - zoom)) / 2, (STAGE.height * (1 - zoom)) / 2);
      ctx.scale(zoom, zoom);
    }
    const { option = 0, amount = 100 } = scene.adjustment ?? {};
    const tilt = [0, 0.15, 0.32][option]!;
    for (const [i, { photo, startedAt, x, y, width, height, landedAt }] of pageAt(frame, scene).entries()) {
      const scale = landedAt === undefined ? 1 : 0.96 + 0.04 * ease.outCubic((frame - landedAt) / 3);
      const size = scale * (amount / 100);
      const left = x + (width * (1 - size)) / 2;
      const top = y + (height * (1 - size)) / 2;
      if (tilt) {
        ctx.save();
        ctx.translate(x + width / 2, y + height / 2);
        ctx.rotate(tilt * Math.sin(scene.seed + i * 7));
        ctx.translate(-x - width / 2, -y - height / 2);
      }
      ctx.drawImage(assets(photo.id, 'S', sampleAt(photo, frame, startedAt)), left, top, width * size, height * size);
      if (tilt) ctx.restore();
    }
    ctx.restore();
  },
};
