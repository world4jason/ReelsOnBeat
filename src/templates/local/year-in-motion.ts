import { ease, FPS } from '../../core/timeline';
import type { AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';
import { sampleAtVideoFrame } from '../shared/video-timing';

const WIDTH = 1280;
const HEIGHT = 720;
const TOTAL_FRAMES = 660;
const INTRO_END = 235;

// Frame-rounded cuts from the 30 fps reference. Manual review adds the short
// stage cuts at 16.567s, 17.433s, and 17.933s that the scene detector missed.
const BOUNDARIES = [
  235, 240, 246, 253, 263, 270, 277, 284, 289, 295, 302, 309, 347, 354,
  359, 364, 369, 406, 413, 419, 423, 443, 457, 467, 483, 497, 511, 523, 538,
  566, 580, 608, 621, 636, 650, TOTAL_FRAMES,
];

/** The opener previews the same 35 photos as the montage. */
export const slots = BOUNDARIES.length - 1;
/** Mean length of the 35 main-montage shots, in 30 fps frames. */
export const step = (TOTAL_FRAMES - INTRO_END) / slots;

type CanvasLayer = HTMLCanvasElement | OffscreenCanvas;
type CachedLayers = { signature: string; pixelScale: number; collage: CanvasLayer; mask: CanvasLayer };
type Panel = { photo: number; x: number; y: number; width: number; height: number; delay: number; dx: number; dy: number };

const layers = new WeakMap<Ctx2D, CachedLayers>();

// The source uses two moving image collages: the airplane montage and the
// Colosseum inset. Their panels reuse later user-selected photos as posters.
const COLLAGES: Readonly<Record<number, readonly Panel[]>> = {
  16: [
    { photo: 18, x: 0.05, y: 0.55, width: 0.34, height: 0.35, delay: 0, dx: -0.4, dy: 0.16 },
    { photo: 19, x: 0.20, y: 0.29, width: 0.37, height: 0.34, delay: 0.1, dx: 0.28, dy: -0.2 },
    { photo: 20, x: 0.42, y: 0.42, width: 0.35, height: 0.36, delay: 0.2, dx: 0.38, dy: 0.12 },
  ],
  21: [
    { photo: 23, x: 0.24, y: 0.13, width: 0.52, height: 0.72, delay: 0, dx: 0.18, dy: 0.08 },
  ],
};

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));

function createCanvas(pixelScale: number): CanvasLayer {
  const width = Math.round(WIDTH * pixelScale);
  const height = Math.round(HEIGHT * pixelScale);
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

/** Return the first 35 distinct IDs in order; the opener never cycles them. */
function collagePhotos(scene: Scene): ScenePhoto[] {
  const result: ScenePhoto[] = [];
  const seen = new Set<string>();
  for (const photo of scene.photos) {
    if (result.length >= slots) break;
    if (seen.has(photo.id)) continue;
    seen.add(photo.id);
    result.push(photo);
  }
  return result;
}

function layersFor(ctx: Ctx2D, frame: number, scene: Scene, assets: Parameters<Template['draw']>[3], outputScale: number): CachedLayers {
  const pixelScale = Math.max(1, outputScale);
  const photos = collagePhotos(scene);
  const signature = photos.map((photo) => [photo.id, photo.aspect, photo.framing?.x, photo.framing?.y, photo.framing?.zoom,
    sampleAt(photo, frame, 0)].join(':')).join('|');
  let value = layers.get(ctx);
  if (!value || value.signature !== signature || value.pixelScale !== pixelScale) {
    const collage = createCanvas(pixelScale);
    const collageContext = collage.getContext('2d') as Ctx2D | null;
    if (collageContext) {
      collageContext.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
      collageContext.imageSmoothingQuality = 'high';
      collageContext.fillStyle = '#08090c';
      collageContext.fillRect(0, 0, WIDTH, HEIGHT);
      const columns = Math.min(6, photos.length);
      const rows = Math.max(1, Math.ceil(photos.length / columns));
      const cellWidth = WIDTH / columns;
      const cellHeight = HEIGHT / rows;
      photos.forEach((photo, index) => {
        const x = (index % columns) * cellWidth;
        const y = Math.floor(index / columns) * cellHeight;
        coverPhoto(collageContext, assets(photo.id, 'S', sampleAt(photo, frame, 0)), photo, x, y, cellWidth, cellHeight, 1.035);
      });
    }
    value = { signature, pixelScale, collage, mask: createCanvas(pixelScale) };
    layers.set(ctx, value);
  }
  return value;
}

function introAssets(frame: number, scene: Scene): AssetReq[] {
  return collagePhotos(scene).map((photo) => requestFor(photo, 'S', sampleAt(photo, frame, 0)));
}

function sampleAt(photo: ScenePhoto, frame: number, start: number): number | undefined {
  return sampleAtVideoFrame(photo, frame - start);
}

function sourceSlotAt(frame: number): number {
  const end = BOUNDARIES.findIndex(value => value > frame);
  return end < 0 ? slots - 1 : Math.max(0, end - 1);
}

function slotBounds(slot: number) {
  return { start: BOUNDARIES[slot]!, end: BOUNDARIES[slot + 1]! };
}

function requestFor(photo: ScenePhoto, tier: 'S' | 'L', sample?: number): AssetReq {
  return { id: photo.id, tier, ...(sample === undefined ? {} : { sample }) };
}

function uniqueRequests(requests: readonly AssetReq[]): AssetReq[] {
  const seen = new Set<string>();
  return requests.filter((request) => {
    const key = `${request.id}:${request.tier}:${request.sample ?? ''}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function drawIntro(ctx: Ctx2D, frame: number, scene: Scene, assets: Parameters<Template['draw']>[3], outputScale: number) {
  ctx.fillStyle = '#030405';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  if (!scene.photos.length) return;

  const cached = layersFor(ctx, frame, scene, assets, outputScale);
  const maskContext = cached.mask.getContext('2d') as Ctx2D | null;
  if (!maskContext) return;
  maskContext.setTransform(cached.pixelScale, 0, 0, cached.pixelScale, 0, 0);
  maskContext.imageSmoothingQuality = 'high';
  maskContext.clearRect(0, 0, WIDTH, HEIGHT);

  const driftX = Math.sin(frame / FPS * 0.32) * 18;
  const driftY = Math.cos(frame / FPS * 0.27) * 10;
  const zoom = 1.06 + 0.035 * ease.inOutCubic(frame / INTRO_END);
  const collageWidth = WIDTH * zoom;
  const collageHeight = HEIGHT * zoom;
  const chars = Array.from(scene.title.trim() || '2026');
  const gap = Math.min(10, WIDTH * 0.012);
  const charWidth = Math.min(HEIGHT * 0.78, (WIDTH * 0.84 - gap * (chars.length - 1)) / Math.max(1, chars.length));
  const lineWidth = chars.length * charWidth + Math.max(0, chars.length - 1) * gap;
  const startX = (WIDTH - lineWidth) / 2;
  const titleY = HEIGHT * 0.49;

  chars.forEach((char, index) => {
    const appearAt = index * 180 / chars.length;
    const alpha = ease.smooth((frame + 2 - appearAt) / 18);
    if (alpha <= 0) return;
    const lift = (1 - alpha) * HEIGHT * 0.035;
    maskContext.save();
    maskContext.globalAlpha = alpha;
    fitText(maskContext, char, startX + index * (charWidth + gap) + charWidth / 2, titleY + lift, {
      size: HEIGHT * 0.98,
      family: 'Anton, Impact, "Arial Black", sans-serif',
      color: '#fff',
      maxWidth: charWidth * 0.98,
      weight: 800,
    });
    maskContext.restore();
  });
  maskContext.globalCompositeOperation = 'source-in';
  maskContext.drawImage(cached.collage, (WIDTH - collageWidth) / 2 + driftX,
    (HEIGHT - collageHeight) / 2 + driftY, collageWidth, collageHeight);

  maskContext.globalCompositeOperation = 'source-over';
  ctx.drawImage(cached.mask, 0, 0, WIDTH, HEIGHT);
}

function drawPhoto(ctx: Ctx2D, frame: number, slot: number, scene: Scene, assets: Parameters<Template['draw']>[3]) {
  const photo = scene.photos[slot];
  if (!photo) {
    ctx.fillStyle = '#08090c';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    return;
  }

  const { start, end } = slotBounds(slot);
  const progress = clamp((frame - start) / Math.max(1, end - start - 1));
  const sample = sampleAt(photo, frame, start);
  const direction = slot % 2 === 0 ? 1 : -1;
  const x = direction * (progress - 0.5) * WIDTH * 0.012;
  const y = Math.sin(progress * Math.PI) * HEIGHT * 0.006;
  const zoom = 1.045 + 0.03 * ease.inOutCubic(progress);

  ctx.fillStyle = '#08090c';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.save();
  ctx.translate(x, y);
  coverPhoto(ctx, assets(photo.id, 'L', sample), photo, -20, -14, WIDTH + 40, HEIGHT + 28, zoom);
  ctx.restore();

  // A light grade keeps the cool, contrasty reference look without burying user photos.
  ctx.fillStyle = 'rgba(4, 9, 16, 0.10)';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

function drawPanel(ctx: Ctx2D, frame: number, slot: number, scene: Scene,
  assets: Parameters<Template['draw']>[3], panel: Panel) {
  const photo = scene.photos[panel.photo];
  if (!photo) return;
  const { start, end } = slotBounds(slot);
  const progress = clamp((frame - start) / Math.max(1, end - start - 1));
  const entering = ease.outCubic((progress - panel.delay) / 0.28);
  const leaving = ease.smooth((progress - 0.88) / 0.12);
  const alpha = entering * (1 - leaving);
  if (alpha <= 0.01) return;

  const width = panel.width * WIDTH;
  const height = panel.height * HEIGHT;
  const x = panel.x * WIDTH + panel.dx * width * (1 - entering);
  const y = panel.y * HEIGHT + panel.dy * height * (1 - entering);
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = 'rgba(255,255,255,.94)';
  ctx.fillRect(x - 5, y - 5, width + 10, height + 10);
  coverPhoto(ctx, assets(photo.id, 'S', sampleAt(photo, frame, start)), photo, x, y, width, height, 1.035);
  ctx.restore();
}

export const template: Template = {
  id: 'year-in-motion',
  soundtrack: 'year-in-motion',
  stage: { width: WIDTH, height: HEIGHT },
  frames: () => TOTAL_FRAMES,
  durationFor: () => TOTAL_FRAMES / FPS,
  partialFrames(count) {
    return count >= slots ? undefined : count > 0 ? BOUNDARIES[count] : 0;
  },
  assetsAt(frame, scene) {
    if (frame < INTRO_END) return introAssets(frame, scene);
    const slot = sourceSlotAt(frame);
    const photo = scene.photos[slot];
    if (!photo) return [];
    const { start } = slotBounds(slot);
    const requests: AssetReq[] = [requestFor(photo, 'L', sampleAt(photo, frame, start))];
    for (const panel of COLLAGES[slot] ?? []) {
      const panelPhoto = scene.photos[panel.photo];
      if (panelPhoto) requests.push(requestFor(panelPhoto, 'S', sampleAt(panelPhoto, frame, start)));
    }
    return uniqueRequests(requests);
  },
  draw(ctx, frame, scene, assets, outputScale = 1) {
    if (frame < INTRO_END) {
      drawIntro(ctx, frame, scene, assets, outputScale);
      return;
    }

    const slot = sourceSlotAt(frame);
    drawPhoto(ctx, frame, slot, scene, assets);
    for (const panel of COLLAGES[slot] ?? []) drawPanel(ctx, frame, slot, scene, assets, panel);
  },
};
