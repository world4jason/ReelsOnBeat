import { ease, FPS } from '../../core/timeline';
import type { AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto } from '../shared/draw';

const WIDTH = 1280;
const HEIGHT = 720;
const TOTAL_FRAMES = 302;

// Native cut boundaries from the landscape reference, rounded to its 30 fps grid.
const BOUNDARIES = [
  0, 3, 9, 15, 23, 30, 53, 84, 138, 148, 159, 166, 180, 194, 205, 215, 222, 236,
  250, 261, 271, 278, 293, TOTAL_FRAMES,
];

export const slots = BOUNDARIES.length - 1;
/** Average native beat, used to append additional photos without changing the reference cut. */
export const step = TOTAL_FRAMES / slots;

function slotAt(frame: number) {
  const found = BOUNDARIES.findIndex((end, index) => index > 0 && frame < end);
  return found < 0 ? slots - 1 : found - 1;
}

function sampleAt(photo: ScenePhoto, slot: number, frame: number) {
  if (!photo.samples) return undefined;
  const start = BOUNDARIES[slot]!;
  const end = BOUNDARIES[slot + 1]!;
  const progress = Math.max(0, Math.min(0.999999, (frame - start) / Math.max(1, end - start)));
  return Math.min(photo.samples - 1, Math.floor(progress * photo.samples));
}

function requestFor(photo: ScenePhoto, slot: number, frame: number): AssetReq {
  const sample = sampleAt(photo, slot, frame);
  return { id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) };
}

function drawPhoto(ctx: Ctx2D, frame: number, slot: number, scene: Scene, get: Parameters<Template['draw']>[3]) {
  const photo = scene.photos[slot];
  if (!photo) return;

  const start = BOUNDARIES[slot]!;
  const end = BOUNDARIES[slot + 1]!;
  const progress = Math.max(0, Math.min(1, (frame - start) / Math.max(1, end - start - 1)));
  const direction = slot % 2 === 0 ? 1 : -1;

  // Small, slow camera drift gives stills life while the extra crop keeps the edges covered.
  const x = direction * (progress - 0.5) * WIDTH * 0.008;
  const y = Math.sin(progress * Math.PI) * HEIGHT * 0.004;
  const zoom = 1.045 + 0.025 * ease.inOutCubic(progress);
  const sample = sampleAt(photo, slot, frame);

  ctx.save();
  ctx.translate(x, y);
  coverPhoto(ctx, get(photo.id, 'L', sample), photo, -18, -12, WIDTH + 36, HEIGHT + 24, zoom);
  ctx.restore();
}

/** Tokyo's reference is a clean, hard-cut landscape city montage with no title overlay. */
export const template: Template = {
  id: 'tokyo-flash',
  soundtrack: 'tokyo-flash',
  stage: { width: WIDTH, height: HEIGHT },
  frames: () => TOTAL_FRAMES,
  durationFor: () => TOTAL_FRAMES / FPS,
  partialFrames(count) {
    if (count >= slots) return undefined;
    const filled = Math.max(0, Math.min(slots, Math.floor(count)));
    return filled ? BOUNDARIES[filled]! : 0;
  },
  assetsAt(frame, scene) {
    if (!scene.photos.length) return [];
    const slot = slotAt(frame);
    const photo = scene.photos[slot];
    return photo ? [requestFor(photo, slot, frame)] : [];
  },
  draw(ctx, frame, scene, get) {
    ctx.fillStyle = '#08090c';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (!scene.photos.length) return;
    drawPhoto(ctx, frame, slotAt(frame), scene, get);
  },
};
