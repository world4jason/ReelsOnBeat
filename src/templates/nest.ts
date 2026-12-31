import { distribute, ease, FPS, layout, pacedFrames } from '../core/timeline';
import { detailAt } from '../core/photo-detail';
import { rng } from '../core/rng';
import { type AssetReq, type Scene, STAGE, type Template } from './contract';
import { coverPhoto } from './shared/draw';
import { sampleAtVideoFrame } from './shared/video-timing';

// Picture in picture, as one rigid camera move per photo. Picture `k` is a still that already holds picture
// `k - 1`, with all that one holds, as a small inset. The camera starts close on the inset and steps back
// until the whole picture is in view. Picture `n` is the first photo again, around the last one.

/** How long the first photo stands alone. */
const FIRST = 8;
/** Added to the rest of the last picture, so that the video ends on a still one even with many photos. */
const TAIL = 6;
const MIN_MOVE = 12;
/** The longest a move takes, in frames and as a share of the photo's turn. */
const MOVE = 21;
const MOVE_SHARE = 0.62;
/** Ignore detail below one pixel in the exported picture. */
const MIN_WIDTH = 1.5;
/** An inset drawn wider than this needs the large bitmap. */
const LARGE = 480;

/** 32 frames a turn at 12 photos. */
const frames = (n: number) => pacedFrames(n, 49 / 3);

// Candidate centres in the visible crop. Leave the middle open and keep clear of the watermark.
const CENTRES = [
  [0.21, 0.21], [0.5, 0.22], [0.79, 0.21],
  [0.2, 0.4], [0.8, 0.4],
  [0.2, 0.6], [0.8, 0.6],
  [0.21, 0.79], [0.5, 0.78], [0.79, 0.78],
] as const;

function compose(scene: Scene) {
  const recent: number[] = [];
  return scene.photos.map((_, i) => {
    // Picture k wraps the previous picture. The final background is the first photo again.
    const k = i + 1;
    const { detail } = scene.photos[k % scene.photos.length]!;
    const random = rng(scene.seed + k * 6151);
    const base = 0.15 + random() * 0.15;
    const { amount = 25, option = 0 } = scene.adjustment ?? {};
    const scale = amount === 25 ? base : Math.max(0.11, Math.min(0.45, base + (amount - 25) / 100));
    const candidates = CENTRES.map(([cx, cy], index) => {
      const x = cx + (random() - 0.5) * 0.06;
      const y = cy + (random() - 0.5) * 0.06;
      // Prefer quieter areas. Break ties by seed and skip recently used centres.
      const score = detailAt(detail, x, y, scale) + random() * 7;
      return { index, x, y, score };
    });
    const available = candidates.filter(({ index }) => !recent.includes(index));
    const best = available.reduce((a, b) => (a.score <= b.score ? a : b));
    recent.unshift(best.index);
    recent.length = Math.min(4, recent.length);
    const corner = [0, 2, 9, 7][(scene.seed + i) % 4]!;
    const [cx, cy] = option === 1 ? [0.5, 0.5] : option === 2 ? CENTRES[corner]! : [best.x, best.y];
    const start = (centre: number) => Math.max(0, Math.min(1 - scale, centre - scale / 2));
    return {
      scale,
      x: start(cx) * STAGE.width,
      y: start(cy) * STAGE.height,
      pace: (random() - 0.5) * 0.55,
      bend: (random() - 0.5) * 0.36,
    };
  });
}

function plan(scene: Scene) {
  const n = scene.photos.length;
  const turns = layout(distribute(frames(n) - FIRST - TAIL, Array<number>(n).fill(1), 1), FIRST);
  return { turns, insets: compose(scene) };
}

function sampleAt(photo: Scene['photos'][number], frame: number, start: number) {
  return sampleAtVideoFrame(photo, frame - start);
}

const plans = new WeakMap<Scene, ReturnType<typeof plan>>();

/** Start exactly on the previous photo. The arc disappears at both ends of the move. */
function cameraAt(frame: number, scene: Scene) {
  let cached = plans.get(scene);
  if (!cached) plans.set(scene, (cached = plan(scene)));
  const { turns, insets } = cached;
  const turn = turns.findLast((segment) => frame >= segment.start);
  if (!turn) return { picture: 0, zoom: 1, left: 0, top: 0, insets, turns };

  const length = Math.max(MIN_MOVE, Math.min(MOVE, Math.floor((turn.end - turn.start) * MOVE_SHARE)));
  const inset = insets[turn.index]!;
  const t = Math.min(1, (frame - turn.start) / length);
  const progress = ease.smooth(t + inset.pace * t * (1 - t));
  const zoom = inset.scale ** (progress - 1);
  const offset = (1 - 1 / zoom) / (1 - inset.scale);
  // Bend the path within the available margins, keeping the entire view inside the background.
  const arc = inset.bend * (1 - offset);
  const left = inset.x * offset * (1 + arc * (1 - inset.x / (STAGE.width * (1 - inset.scale))));
  const top = inset.y * offset * (1 - arc * (1 - inset.y / (STAGE.height * (1 - inset.scale))));
  return { picture: turn.index + 1, zoom, left, top, insets, turns };
}

/** The camera and the pictures it sees, from the outer one inwards. */
function viewAt(frame: number, scene: Scene) {
  const camera = cameraAt(frame, scene);
  const { turns } = camera;
  const layers: (AssetReq & { picture: number; index: number })[] = [];
  /** The width of the layer on screen. */
  let width = STAGE.width * camera.zoom;
  for (let depth = 0; depth <= camera.picture && width >= MIN_WIDTH; depth++) {
    const picture = camera.picture - depth;
    const index = picture % scene.photos.length;
    const photo = scene.photos[index];
    if (!photo) break;
    const start = picture === 0 ? 0 : turns[picture - 1]?.start ?? 0;
    layers.push({ picture, index, id: photo.id, tier: depth === 0 || (depth === 1 && width > LARGE) ? 'L' : 'S',
      sample: sampleAt(photo, frame, start) });
    if (picture > 0) width *= camera.insets[picture - 1]!.scale;
  }
  return { ...camera, layers };
}

export const nest: Template = {
  id: 'nest',
  frames,
  durationFor: (n) => frames(n) / FPS,
  assetsAt: (frame, scene) => viewAt(frame, scene).layers.map(({ id, tier, sample }) => ({
    id, tier, ...(sample === undefined ? {} : { sample }),
  })),
  draw(ctx, frame, scene, assets) {
    const { zoom, left, top, insets, layers } = viewAt(frame, scene);
    ctx.save();
    ctx.scale(zoom, zoom);
    ctx.translate(-left, -top);
    for (const { picture, index, id, tier, sample } of layers) {
      coverPhoto(ctx, assets(id, tier, sample), scene.photos[index]!, 0, 0, STAGE.width, STAGE.height);
      // The next layer lies in this one's inset, at the inset's own scale.
      if (picture > 0) {
        const inset = insets[picture - 1]!;
        ctx.translate(inset.x, inset.y);
        ctx.scale(inset.scale, inset.scale);
      }
    }
    ctx.restore();
  },
};
