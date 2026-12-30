import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type ScenePhoto, type Tier } from '../contract';
import { coverPhoto, displayFont, fitText } from '../shared/draw';

export const clamp = (x: number, low = 0, high = 1) => Math.max(low, Math.min(high, x));
export const smooth = (x: number) => { const t = clamp(x); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function sampleIndex(photo: ScenePhoto, frame: number, start: number, end: number) {
  if (!photo.samples) return undefined;
  const t = clamp((frame - start) / Math.max(1, end - start - 1), 0, 0.999999);
  return Math.min(photo.samples - 1, Math.floor(t * photo.samples));
}

export function photoRequest(scene: Scene, index: number, frame: number, total: number, tier: Tier = 'L'): AssetReq {
  const item = scene.photos[((index % scene.photos.length) + scene.photos.length) % scene.photos.length]!;
  const sample = sampleIndex(item, frame, 0, total);
  return { id: item.id, tier, ...(sample === undefined ? {} : { sample }) };
}

export function uniqueRequests(items: readonly AssetReq[]): AssetReq[] {
  const seen = new Set<string>();
  return items.filter(item => {
    const key = item.id + ':' + item.tier + ':' + (item.sample ?? '');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function image(scene: Scene, get: AssetLookup, index: number, frame: number, start: number, end: number, tier: Tier = 'L') {
  const item = scene.photos[((index % scene.photos.length) + scene.photos.length) % scene.photos.length]!;
  return { item, source: get(item.id, tier, sampleIndex(item, frame, start, end)) };
}

export function photo(ctx: Ctx2D, source: CanvasImageSource, item: ScenePhoto, x: number, y: number, w: number, h: number, options: {
  radius?: number; zoom?: number; alpha?: number; border?: string; borderWidth?: number; rotate?: number;
} = {}) {
  const { radius = 0, zoom = 1.04, alpha = 1, border, borderWidth = 0, rotate = 0 } = options;
  ctx.save();
  ctx.globalAlpha *= alpha;
  if (rotate) {
    ctx.translate(x + w / 2, y + h / 2);
    ctx.rotate(rotate);
    ctx.translate(-x - w / 2, -y - h / 2);
  }
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.clip();
  coverPhoto(ctx, source, item, x, y, w, h, zoom);
  if (border && borderWidth > 0) {
    ctx.beginPath();
    ctx.roundRect(x + borderWidth / 2, y + borderWidth / 2, w - borderWidth, h - borderWidth, radius);
    ctx.lineWidth = borderWidth;
    ctx.strokeStyle = border;
    ctx.stroke();
  }
  ctx.restore();
}

export function text(ctx: Ctx2D, value: string, x: number, y: number, size: number, color = '#fff', maxWidth = 640, options: {
  family?: string; weight?: number; align?: CanvasTextAlign; shadow?: boolean;
} = {}) {
  if (!value) return;
  if (options.shadow) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = 7;
  }
  fitText(ctx, value, x, y, {
    size, family: options.family ?? 'Arial, sans-serif', color, maxWidth,
    weight: options.weight ?? 600, align: options.align ?? 'center',
  });
  if (options.shadow) ctx.restore();
}

export function title(ctx: Ctx2D, scene: Scene, x: number, y: number, width: number, color = '#fff') {
  text(ctx, scene.title, x, y, 35, color, width, { family: displayFont(scene), weight: 700, shadow: true });
  text(ctx, scene.subtitle, x, y + 38, 15, color, width, { weight: 500, shadow: true });
}

export function fillDarkening(ctx: Ctx2D, w: number, h: number, amount = 0.28) {
  ctx.fillStyle = `rgba(0,0,0,${amount})`;
  ctx.fillRect(0, 0, w, h);
}
