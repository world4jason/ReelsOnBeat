import { rng } from '../core/rng';
import { ease, FPS } from '../core/timeline';
import { type AssetReq, type Scene, type ScenePhoto, STAGE, type Template } from './contract';
import { coverPhoto, sized } from './shared/draw';
import { drawYear } from './shared/year';

const TOTAL = 400;
const YEAR = { width: 0.31, centre: 0.473, gap: 0.055, subtitle: 0.22, fadeEdges: true };
const { width, height } = STAGE;

// Measured in a 360 × 640 frame. Each window has two legs, accelerating
// halfway through. A window owns its photo for the entire flight.
type Pose = readonly [centreX: number, centreY: number, width: number];
type Path = readonly [start: number, end: number, aspect: number, entry: Pose, middle: Pose, exit: Pose];
const wide = 10 / 7;
const tall = 0.74;
const originalPaths: readonly Path[] = [
  [0, 114, wide, [236, 187, 97], [271, 124, 141], [339, 14, 212]],
  [0, 111, wide, [283, 356, 87], [305, 381, 122], [351, 449, 200]],
  [14, 128, tall, [90, 437, 68], [46, 498, 108], [0, 642, 193]],
  [25, 202, wide, [115, 250, 79], [88, 207, 121], [7, 95, 230]],
  [41, 124, wide, [216, 419, 83], [238, 486, 122], [298, 635, 219]],
  [71, 197, wide, [68, 313, 90], [38, 309, 141], [0, 296, 269]],
  [133, 250, wide, [208, 480, 86], [224, 543, 126], [256, 633, 209]],
  [139, 282, tall, [247, 234, 61], [281, 179, 94], [357, 27, 170]],
  [147, 276, wide, [189, 168, 86], [176, 96, 126], [153, 7, 209]],
  [214, 346, tall, [272, 346, 58], [316, 360, 86], [360, 396, 153]],
  [217, 387, wide, [104, 417, 76], [71, 473, 114], [0, 616, 211]],
  [257, TOTAL, wide, [106, 240, 76], [74, 205, 107], [5, 132, 181]],
  [284, TOTAL, wide, [191, 168, 83], [198, 106, 115], [207, 6, 174]],
  [290, TOTAL, wide, [243, 454, 86], [269, 503, 115], [316, 599, 184]],
];
const paths: readonly Path[] = [
  ...originalPaths,
  // Additional flights occupy gaps around the title and move outwards.
  [34, 138, wide, [143, 156, 48], [125, 101, 79], [91, -18, 137]],
  [58, 151, tall, [263, 247, 45], [303, 215, 74], [379, 154, 126]],
  [94, 177, tall, [133, 431, 46], [116, 500, 75], [82, 653, 122]],
  [116, 201, wide, [265, 365, 54], [305, 390, 91], [391, 440, 148]],
  [165, 246, wide, [101, 243, 50], [61, 222, 82], [-25, 174, 144]],
  [186, 264, tall, [242, 246, 44], [292, 233, 73], [383, 203, 118]],
  [239, 324, wide, [256, 433, 49], [300, 445, 77], [397, 470, 138]],
  [272, 356, tall, [166, 455, 44], [159, 524, 72], [147, 665, 120]],
  [280, 389, wide, [85, 320, 47], [44, 319, 85], [-35, 317, 142]],
  [307, TOTAL, tall, [110, 153, 40], [85, 110, 65], [42, 22, 98]],
  [317, TOTAL, wide, [119, 395, 45], [91, 417, 76], [36, 461, 131]],
  [326, TOTAL, tall, [260, 219, 44], [287, 194, 71], [342, 144, 114]],
];

function arrange(scene: Scene) {
  const hero = scene.photos.find((p) => !p.cutout) ?? scene.photos[0]!;
  const subject = scene.photos.find((p) => p !== hero && p.cutout);
  const photos = scene.photos.filter((p) => p !== hero && p !== subject);
  if (scene.adjustment?.shuffle) {
    const random = rng(scene.seed);
    for (let i = photos.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [photos[i], photos[j]] = [photos[j]!, photos[i]!];
    }
  }

  // Each insert gets its own path, so its identity and motion stay together.
  // Assign in entrance order, but paint in path order to preserve overlaps.
  const shots = paths.slice(0, Math.max(originalPaths.length, photos.length)).map(([start, end], layer) => ({ start, end, layer }));
  shots.sort((a, b) => a.start - b.start);
  const cards = shots.map(({ start, end, layer }, i) => ({
    start, layer,
    // Short albums repeat only after the previous copy has left.
    end: Math.min(end, shots[i + photos.length]?.start ?? end),
    photo: photos[i % photos.length]!,
  }));
  return { hero, subject, cards: cards.sort((a, b) => a.layer - b.layer) };
}

const plans = new WeakMap<Scene, ReturnType<typeof arrange>>();

function at(frame: number, scene: Scene) {
  let plan = plans.get(scene);
  if (!plan) plans.set(scene, (plan = arrange(scene)));
  return { ...plan, cards: plan.cards.filter((card) => frame >= card.start && frame < card.end) };
}

function picture(photo: ScenePhoto, tier: 'L' | 'S', frame: number): AssetReq {
  const sample = photo.samples ? Math.floor(frame) % photo.samples : undefined;
  return { id: photo.id, tier, sample };
}

export const portal: Template = {
  id: 'portal',
  soundtrack: 'portal',
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  assetsAt(frame, scene) {
    const { hero, subject, cards } = at(frame, scene);
    const reqs: AssetReq[] = [picture(hero, 'L', frame)];
    if (subject) reqs.push({ id: subject.id, tier: 'C' });
    for (const { photo, start } of cards) reqs.push(picture(photo, 'S', frame - start));
    return reqs;
  },
  draw(ctx, frame, scene, assets) {
    const { hero, subject, cards } = at(frame, scene);
    const time = frame / (TOTAL - 1);
    const { amount = 100, option = 0 } = scene.adjustment ?? {};
    const drift = option === 1 ? 0 : option === 2 ? 1.6 : 1;
    coverPhoto(ctx, assets(hero.id, 'L', picture(hero, 'L', frame).sample), hero, 0, 0, width, height, hero.samples ? 1 : 1 + 0.05 * time);

    ctx.save();
    ctx.scale(width / 360, height / 640);
    for (const { layer, photo, start: cardStart } of cards) {
      const [start, end, aspect, entry, middle, exit] = paths[layer]!;
      const phase = 2 * (frame - start) / (end - start);
      const [from, to, t] = phase < 1 ? [entry, middle, phase] : [middle, exit, phase - 1];
      const x = from[0] + (to[0] - from[0]) * t;
      const y = from[1] + (to[1] - from[1]) * t;
      const w = (from[2] + (to[2] - from[2]) * t) * amount / 100;
      const h = w / aspect;
      const centre = entry[0] + (x - entry[0]) * drift;
      coverPhoto(ctx, assets(photo.id, 'S', picture(photo, 'S', frame - cardStart).sample), photo, centre - w / 2, y - h / 2, w, h);
    }
    ctx.restore();

    if (subject) {
      const travel = 1 - (1 - time) ** 2.4;
      const side = 810 - 457 * travel;
      const size = sized(subject.aspect, side, side, true);
      const left = 154 + 349 * travel - size.width / 2;
      ctx.drawImage(assets(subject.id, 'C'), left, height - size.height, size.width, size.height);
    }

    // Keep white ink readable across both bright footage and passing windows.
    const centre = height * YEAR.centre;
    const shade = ctx.createRadialGradient(width / 2, centre, 130, width / 2, centre, 420);
    shade.addColorStop(0, 'rgba(8,12,24,.36)');
    shade.addColorStop(1, 'rgba(8,12,24,0)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#fff';
    drawYear(ctx, scene, {
      rolled: time,
      day: Math.floor(365 * time),
      oldOpacity: 1 - ease.smooth((time - 0.73) / 0.27),
      layout: YEAR,
    });
  },
};
