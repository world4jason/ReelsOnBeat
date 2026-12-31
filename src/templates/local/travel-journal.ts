import { ease, FPS } from '../../core/timeline';
import type { AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, displayFont, fitText } from '../shared/draw';

export const slots = 26;
export const step = 69;
const W = 1080;
const H = 1920;
const FRAMES = 2058;
const LEGACY_BOUNDARIES = [0, 72, 141, 208, 272, 336, 405, 471, 539, 608, 677, 745, 823, 958, 1027, 1095, 1163, 1232, 1435, 1503, 1572, 1640, 1709, 1778, 1844, 1981, FRAMES];
const FULL_BOUNDARIES = [0, 72, 141, 208, 272, 336, 405, 471, 539, 608, 677, 745, 823, 958, 1027, 1095, 1163, 1232, 1298, 1367, 1435, 1503, 1572, 1640, 1709, 1778, 1844, 1981, FRAMES];

function boundariesFor(count: number) {
  if (count < slots) return LEGACY_BOUNDARIES;
  const boundaries = FULL_BOUNDARIES.slice();
  // At 26 photos, group two adjacent underwater/boat cuts. At 27, group only
  // the underwater pair. This keeps every supplied asset unique and the full
  // 68.6 second source runtime intact while allowing 28 separate positions.
  if (count <= 27) boundaries.splice(boundaries.indexOf(1640), 1);
  if (count === 26) boundaries.splice(boundaries.indexOf(1778), 1);
  return boundaries;
}

function sample(photo: ScenePhoto, start: number, end: number, frame: number) {
  if (!photo.samples) return undefined;
  const progress = Math.max(0, Math.min(0.999999, (frame - start) / Math.max(1, end - start)));
  return Math.min(photo.samples - 1, Math.floor(progress * photo.samples));
}

function slotAt(frame: number, boundaries: readonly number[]) {
  const lastSlot = boundaries.length - 2;
  const found = boundaries.findIndex((end, index) => index > 0 && frame < end);
  return Math.max(0, Math.min(lastSlot, found < 0 ? lastSlot : found - 1));
}

function drawTitle(ctx: Ctx2D, frame: number, scene: Scene) {
  const titleEnd = LEGACY_BOUNDARIES[1]!;
  if (frame >= titleEnd) return;
  ctx.save();
  const shade = ctx.createLinearGradient(0, 0, 0, 870);
  shade.addColorStop(0, 'rgba(0,0,0,.25)');
  shade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, 960);
  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = 5;
  fitText(ctx, scene.title, W / 2, 578, {
    size: 123, family: displayFont(scene), color: '#fff', maxWidth: 690, weight: 800,
  });
  fitText(ctx, scene.subtitle, W / 2, 684, {
    size: 57, family: '"Brush Script MT", "Segoe Script", cursive', color: '#fff', maxWidth: 720, weight: 400,
  });
  ctx.restore();
}

export const template: Template = {
  id: 'travel-journal',
  soundtrack: 'travel-journal',
  stage: { width: W, height: H },
  frames: () => FRAMES,
  durationFor: () => FRAMES / FPS,
  partialFrames(count) {
    if (count >= slots) return undefined;
    return LEGACY_BOUNDARIES[Math.max(0, Math.min(slots, Math.floor(count)))]!;
  },
  assetsAt(frame, scene): AssetReq[] {
    if (!scene.photos.length) return [];
    const boundaries = boundariesFor(scene.photos.length);
    const index = Math.min(slotAt(frame, boundaries), scene.photos.length - 1);
    const photo = scene.photos[index]!;
    const sampleIndex = sample(photo, boundaries[index]!, boundaries[index + 1]!, frame);
    return [{ id: photo.id, tier: 'L', ...(sampleIndex === undefined ? {} : { sample: sampleIndex }) }];
  },
  draw(ctx, frame, scene, get) {
    ctx.fillStyle = '#071521';
    ctx.fillRect(0, 0, W, H);
    if (!scene.photos.length) return;
    const boundaries = boundariesFor(scene.photos.length);
    const index = Math.min(slotAt(frame, boundaries), scene.photos.length - 1);
    const photo = scene.photos[index]!;
    const start = boundaries[index]!;
    const end = boundaries[index + 1]!;
    const progress = Math.max(0, Math.min(1, (frame - start) / Math.max(1, end - start - 1)));
    coverPhoto(ctx, get(photo.id, 'L', sample(photo, start, end, frame)), photo, 0, 0, W, H,
      1.035 + 0.025 * ease.inOutCubic(progress));
    if (index === 0) drawTitle(ctx, frame, scene);
  },
};
