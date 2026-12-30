import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto } from '../contract';
import { coverPhoto } from '../shared/draw';

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));

/** Resolve one explicitly scheduled media slot. A missing slot stays empty; it never wraps. */
export function scheduledPhoto(scene: Scene, index: number) {
  return index >= 0 && index < scene.photos.length ? scene.photos[index] : undefined;
}

export function sampleFor(photo: ScenePhoto, frame: number, start: number, end: number) {
  if (!photo.samples) return undefined;
  const progress = clamp((frame - start) / Math.max(1, end - start));
  return Math.min(photo.samples - 1, Math.floor(progress * photo.samples));
}

export function requestFor(scene: Scene, index: number, frame: number, start: number, end: number): AssetReq[] {
  const photo = scheduledPhoto(scene, index);
  if (!photo) return [];
  const sample = sampleFor(photo, frame, start, end);
  return [{ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
}

export function paintSlot(
  ctx: Ctx2D,
  scene: Scene,
  get: AssetLookup,
  index: number,
  frame: number,
  start: number,
  end: number,
  box: { x: number; y: number; width: number; height: number },
  zoom = 1,
) {
  const photo = scheduledPhoto(scene, index);
  if (!photo) {
    ctx.fillStyle = '#070709';
    ctx.fillRect(box.x, box.y, box.width, box.height);
    return;
  }
  const sample = sampleFor(photo, frame, start, end);
  coverPhoto(ctx, get(photo.id, 'L', sample), photo, box.x, box.y, box.width, box.height, zoom);
}

export function trackedText(ctx: Ctx2D, text: string, x: number, y: number, options: {
  size: number; family: string; color: string; maxWidth: number; weight?: number; tracking?: number;
}) {
  const chars = Array.from(text);
  if (!chars.length) return;
  const baseSize = options.size;
  const weight = options.weight ?? 400;
  const tracking = options.tracking ?? 0;
  const font = (size: number) => `${weight} ${size}px ${options.family}`;
  ctx.save();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.font = font(baseSize);
  let widths = chars.map((char) => ctx.measureText(char).width);
  let total = widths.reduce((sum, width) => sum + width, 0) + tracking * (chars.length - 1);
  const size = total > options.maxWidth ? Math.max(1, baseSize * options.maxWidth / total) : baseSize;
  ctx.font = font(size);
  widths = chars.map((char) => ctx.measureText(char).width);
  total = widths.reduce((sum, width) => sum + width, 0) + tracking * (chars.length - 1) * size / baseSize;
  const gap = tracking * size / baseSize;
  let cursor = x - total / 2;
  ctx.fillStyle = options.color;
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i]!, cursor, y);
    cursor += widths[i]! + gap;
  }
  ctx.restore();
}
