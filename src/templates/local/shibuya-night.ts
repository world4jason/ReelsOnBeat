import { ease, FPS } from '../../core/timeline';
import type { AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto } from '../shared/draw';

export const slots = 9;
export const step = 66.45;
const W = 1280;
const H = 720;
const FRAMES = 551;
const IMAGE_STARTS = [0, 19, 72, 138, 205, 272, 338, 404, 471];
const IMAGE_ENDS = [3, 72, 138, 205, 272, 338, 404, 471, FRAMES];

function sample(photo: ScenePhoto, start: number, end: number, frame: number) {
  if (!photo.samples) return undefined;
  const progress = Math.max(0, Math.min(0.999999, (frame - start) / Math.max(1, end - start)));
  return Math.min(photo.samples - 1, Math.floor(progress * photo.samples));
}

function slotAt(frame: number) {
  if (frame >= 3 && frame < 19) return -1;
  const found = IMAGE_ENDS.findIndex((end) => frame < end);
  return found < 0 ? slots - 1 : found;
}

function drawTitle(ctx: Ctx2D, scene: Scene) {
  const text = [...scene.title.trim()].slice(0, 18);
  if (!text.length) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `500 27px ${scene.fontStack}`;
  ctx.fillStyle = 'rgba(255,255,255,.94)';
  ctx.shadowColor = 'rgba(0,0,0,.7)';
  ctx.shadowBlur = 5;
  text.forEach((char, index) => ctx.fillText(char, W / 2, H * 0.40 + index * 53));
  ctx.restore();
}

export const template: Template = {
  id: 'shibuya-night',
  soundtrack: 'shibuya-night',
  stage: { width: W, height: H },
  frames: () => FRAMES,
  durationFor: () => FRAMES / FPS,
  partialFrames(count) {
    if (count >= slots) return undefined;
    const filled = Math.max(0, Math.min(slots, Math.floor(count)));
    return filled ? IMAGE_ENDS[filled - 1]! : 0;
  },
  assetsAt(frame, scene): AssetReq[] {
    if (!scene.photos.length) return [];
    const slot = slotAt(frame);
    if (slot < 0) return [];
    const index = Math.min(slot, scene.photos.length - 1);
    const photo = scene.photos[index]!;
    const sampleIndex = sample(photo, IMAGE_STARTS[index]!, IMAGE_ENDS[index]!, frame);
    return [{ id: photo.id, tier: 'L', ...(sampleIndex === undefined ? {} : { sample: sampleIndex }) }];
  },
  draw(ctx, frame, scene, get) {
    ctx.fillStyle = '#080a0b';
    ctx.fillRect(0, 0, W, H);
    if (!scene.photos.length) return;
    const slot = slotAt(frame);
    if (slot < 0) return;
    const index = Math.min(slot, scene.photos.length - 1);
    const photo = scene.photos[index]!;
    const start = IMAGE_STARTS[index]!;
    const end = IMAGE_ENDS[index]!;
    const progress = Math.max(0, Math.min(1, (frame - start) / Math.max(1, end - start - 1)));
    coverPhoto(ctx, get(photo.id, 'L', sample(photo, start, end, frame)), photo, 0, 0, W, H,
      1.04 + 0.035 * ease.inOutCubic(progress));
    ctx.fillStyle = 'rgba(3,5,8,.16)';
    ctx.fillRect(0, 0, W, H);
    drawTitle(ctx, scene);
  },
};
