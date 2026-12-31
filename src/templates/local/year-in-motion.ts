import { ease, FPS } from '../../core/timeline';
import type { AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto } from '../shared/draw';
import { sampleAtVideoFrame } from '../shared/video-timing';
import { clipMotionDigit, MOTION_TILES } from './motion-tiles';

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

/** The montage uses 35 photos, of which the opening previews the first 25. */
export const slots = BOUNDARIES.length - 1;
/** Mean length of the 35 main-montage shots, in 30 fps frames. */
export const step = (TOTAL_FRAMES - INTRO_END) / slots;

type Panel = { photo: number; x: number; y: number; width: number; height: number; delay: number; dx: number; dy: number };

// Only custom lettering needs a temporary surface. Reuse one digit at a time.
const scratch = new WeakMap<Ctx2D, HTMLCanvasElement | OffscreenCanvas>();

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

function activeTiles(frame: number, scene: Scene) {
  return MOTION_TILES.flatMap((tile, index) => {
    const photo = scene.photos[index];
    if (frame < tile.start || !photo) return [];
    return [{ tile, photo, sample: sampleAt(photo, frame, tile.start) }];
  });
}

function introAssets(frame: number, scene: Scene): AssetReq[] {
  return activeTiles(frame, scene).map(({ photo, sample }) => requestFor(photo, 'S', sample));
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

const digitBounds = [[202, 191], [415, 212], [649, 213], [882, 212]] as const;

function drawIntro(ctx: Ctx2D, frame: number, scene: Scene, assets: Parameters<Template['draw']>[3], outputScale: number) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const visible = activeTiles(frame, scene);
  const year = Array.from(scene.title.trim() || '2026');
  ctx.save();
  ctx.scale(WIDTH / 1276, HEIGHT / 718);
  const paint = (target: Ctx2D, digit: number) => {
    for (const { tile, photo, sample } of visible) {
      if (tile.digit !== digit) continue;
      const image = assets(photo.id, 'S', sample);
      // The diagonal on each 2 curls back under its left stem. Its little
      // triangular tip belongs to the third reveal, not the first one.
      if (target === ctx && tile.part) {
        if (tile.part === 'stem') {
          coverPhoto(target, image, photo, tile.x, tile.y, tile.width, 311 - tile.y, 1);
        } else {
          const left = digit === 0 ? 260 : 700;
          target.save();
          target.beginPath();
          target.rect(tile.x, tile.y, tile.width, tile.height);
          target.rect(left, 311, tile.x - left, tile.y + tile.height - 311);
          target.clip();
          coverPhoto(target, image, photo, left, tile.y, tile.x + tile.width - left, tile.height, 1);
          target.restore();
        }
      } else {
        coverPhoto(target, image, photo, tile.x, tile.y, tile.width, tile.height, 1);
      }
    }
  };
  for (const [digit, char] of year.entries()) {
    const group = Math.floor(digit * 4 / year.length);
    if (!visible.some(({ tile }) => tile.digit === group)) continue;
    if (year.length === 4 && char === '2026'[digit]) {
      ctx.save();
      clipMotionDigit(ctx, digit);
      paint(ctx, digit);
      ctx.restore();
      continue;
    }
    // Fit the actual ink bounds of an edited character into its reveal area.
    const [left, width] = digitBounds[group]!;
    const scale = Math.max(1, outputScale);
    let canvas = scratch.get(ctx);
    if (!canvas) {
      canvas = typeof OffscreenCanvas === 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1, 1);
      scratch.set(ctx, canvas);
    }
    const w = Math.ceil(213 * scale), h = Math.ceil(530 * scale);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const layer = canvas.getContext('2d') as Ctx2D;
    layer.save();
    layer.clearRect(0, 0, w, h);
    layer.scale(scale, scale);
    layer.font = '900 500px Anton, Impact, "Arial Black", sans-serif';
    const metrics = layer.measureText(char);
    const inkWidth = metrics.actualBoundingBoxLeft + metrics.actualBoundingBoxRight;
    const inkHeight = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
    if (inkWidth && inkHeight) {
      layer.save();
      layer.translate(-left, -87);
      paint(layer, group);
      layer.restore();
      layer.globalCompositeOperation = 'destination-in';
      layer.scale(width / inkWidth, 529 / inkHeight);
      layer.fillText(char, metrics.actualBoundingBoxLeft, metrics.actualBoundingBoxAscent);
    }
    layer.restore();
    const stride = 892 / year.length;
    const x = year.length === 4 ? left : 202 + digit * stride;
    const targetWidth = year.length === 4 ? width : stride * .91;
    ctx.drawImage(canvas, 0, 0, width * scale, 530 * scale, x, 87, targetWidth, 530);
  }
  ctx.restore();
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
