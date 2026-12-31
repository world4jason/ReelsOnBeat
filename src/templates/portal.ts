import { rng } from '../core/rng';
import { ease, FPS } from '../core/timeline';
import { type AssetReq, type Scene, type ScenePhoto, STAGE, type Template } from './contract';
import { coverPhoto, sized } from './shared/draw';
import { drawYear } from './shared/year';

const TOTAL = 400;
const YEAR = { width: 0.31, centre: 0.473, gap: 0.055, subtitle: 0.22, fadeEdges: true };
const { width, height } = STAGE;

// Measured in a 360 × 640 frame. Each window has two legs, accelerating
// halfway through. Move and enlarge it together, even when the photo changes.
type Pose = readonly [centreX: number, centreY: number, width: number];
type Path = readonly [start: number, end: number, aspect: number, entry: Pose, middle: Pose, exit: Pose];
const wide = 10 / 7;
const tall = 0.74;
const paths: readonly Path[] = [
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
  [257, 399, wide, [106, 240, 76], [74, 205, 107], [5, 132, 181]],
  [284, 399, wide, [191, 168, 83], [198, 106, 115], [207, 6, 174]],
  [290, 399, wide, [243, 454, 86], [269, 503, 115], [316, 599, 184]],
  [34, 133, wide, [45, 115, 42], [65, 82, 64], [100, 45, 100]],
  [58, 151, tall, [315, 176, 42], [292, 135, 66], [270, 65, 106]],
  [94, 177, tall, [28, 450, 46], [53, 480, 72], [100, 555, 116]],
  [116, 201, wide, [334, 457, 44], [302, 470, 69], [254, 520, 110]],
  [165, 246, wide, [25, 280, 42], [60, 235, 68], [106, 190, 112]],
  [186, 264, tall, [340, 283, 40], [303, 242, 64], [260, 185, 104]],
  [239, 326, wide, [24, 537, 44], [65, 490, 70], [120, 435, 116]],
  [272, 354, tall, [340, 524, 40], [302, 481, 65], [255, 425, 110]],
  [280, 389, wide, [32, 205, 40], [58, 183, 65], [104, 156, 104]],
  [307, 383, tall, [337, 220, 38], [305, 192, 61], [265, 160, 100]],
  [317, 391, wide, [26, 398, 38], [54, 430, 63], [103, 472, 105]],
  [326, 400, tall, [338, 70, 40], [307, 98, 65], [276, 132, 110]],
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
  const shots = paths.map(([start, end], layer) => ({ start, end, layer }));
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
