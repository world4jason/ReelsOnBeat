import { ease, FPS } from '../../core/timeline';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type ScenePhoto, type Template } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';
import { sampleAtVideoFrame } from '../shared/video-timing';
import defaultCredits from './credits-default.json' with { type: 'json' };
import { beatAt, transitionAt } from './batch-motion';

const WIDTH = 1280;
const HEIGHT = 720;
const FRAMES = 926;
const TITLE_END = 151;
const CREDIT_START = 158;
const CROSSFADE = 7;
const FONT = 'Arial, sans-serif';
const TITLE_FONT = 'Anton, Impact, "Arial Black", sans-serif';

type Shot = { start: number; end: number; photo: number };
type Plan = { shots: Shot[] };
type CreditLine = { text: string; y: number; heading: boolean };
type CreditLayout = { lines: CreditLine[]; height: number; lineHeight: number };
const plans = new WeakMap<Scene, Plan>();
const layouts = new WeakMap<Scene, CreditLayout>();
const clamp = (x: number, low = 0, high = 1) => Math.max(low, Math.min(high, x));

function planFor(scene: Scene): Plan {
  const existing = plans.get(scene);
  if (existing) return existing;
  const count = Math.max(1, scene.photos.length);
  const span = FRAMES - TITLE_END;
  const beats = Math.max(30, count);
  const shots = Array.from({ length: beats }, (_, i) => ({
    start: TITLE_END + Math.round((i * span) / beats),
    end: TITLE_END + Math.round(((i + 1) * span) / beats),
    photo: (i + 1) % count,
  }));
  const result = { shots };
  plans.set(scene, result);
  return result;
}

function activeShot(plan: Plan, frame: number) {
  const transition = transitionAt(plan.shots, frame, CROSSFADE);
  return { index: transition.index, shot: transition.beat, previous: transition.previous,
    fadeStart: transition.fadeStart, fadeFrames: transition.fadeFrames };
}

function sampleAt(photo: ScenePhoto, shot: Shot, frame: number): number | undefined {
  return sampleAtVideoFrame(photo, frame - shot.start, FPS, Math.max(1, shot.end - shot.start) / FPS);
}

function creditLayout(scene: Scene): CreditLayout {
  const existing = layouts.get(scene);
  if (existing) return existing;
  const text = scene.credits ?? defaultCredits;
  // Bound line width before measuring so a long paragraph remains legible.
  const rows = text.split(/\r\n?|\n/).flatMap(row => {
    const parts: string[] = [];
    let line = '', units = 0;
    for (const { segment } of new Intl.Segmenter().segment(row)) {
      const size = segment.charCodeAt(0) > 127 ? 2 : 1;
      if (units + size > 76) {
        parts.push(line);
        line = '';
        units = 0;
      }
      line += segment;
      units += size;
    }
    return [...parts, line];
  });
  const lineHeight = rows.length < 18 ? 31 : 16;
  let y = 0;
  const lines = rows.map((line) => {
    const item = { text: line, y, heading: /^".+"$/.test(line.trim()) || (line.trim().length > 2 && line.trim() === line.trim().toUpperCase() && /[A-Z]/.test(line)) };
    y += line.trim() ? lineHeight : 12;
    return item;
  });
  const result = { lines, height: y, lineHeight };
  layouts.set(scene, result);
  return result;
}

// Reuse one transparent mask for each preview or export canvas.
const layers = new WeakMap<Ctx2D, OffscreenCanvas | HTMLCanvasElement>();
function drawPhotoTitle(ctx: Ctx2D, frame: number, scene: Scene, photo: ScenePhoto, image: CanvasImageSource, outputScale: number) {
  const zoom = 1 + 0.045 * ease.smooth(frame / TITLE_END);
  if (frame >= 100) {
    coverPhoto(ctx, image, photo, 0, 0, WIDTH, HEIGHT, zoom);
    if (frame >= 140) {
      const wash = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
      wash.addColorStop(0, '#fff8aa');
      wash.addColorStop(0.56, '#ff9a4266');
      wash.addColorStop(1, '#fa411000');
      ctx.save();
      ctx.globalAlpha = ease.smooth((frame - 140) / 10);
      ctx.fillStyle = wash;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      ctx.restore();
    }
    return;
  }
  let layer = layers.get(ctx);
  if (!layer) {
    const scale = Math.max(1, outputScale);
    layer = typeof OffscreenCanvas === 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1, 1);
    layer.width = Math.round(WIDTH * scale);
    layer.height = Math.round(HEIGHT * scale);
    layers.set(ctx, layer);
  }
  const mask = layer.getContext('2d') as Ctx2D;
  const scale = layer.width / WIDTH;
  mask.setTransform(scale, 0, 0, scale, 0, 0);
  mask.imageSmoothingQuality = 'high';
  mask.clearRect(0, 0, WIDTH, HEIGHT);
  mask.save();
  const digits = Array.from(scene.title.trim());
  const cell = Math.min(225, 900 / digits.length);
  mask.font = '400 466px ' + TITLE_FONT;
  mask.fillStyle = '#fff';
  mask.textAlign = 'center';
  mask.textBaseline = 'alphabetic';
  const metrics = mask.measureText('0');
  const middle = (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2;
  digits.forEach((digit, i) => {
    const t = frame - i * 7;
    if (t < 0) return;
    const x = WIDTH / 2 + (i - (digits.length - 1) / 2) * cell;
    const turn = t < 7 ? 1 - ease.outCubic(t / 7) : t < 22 ? -ease.smooth((t-7)/15) : 1 - ease.outCubic((t-22)/18);
    const expand = ease.smooth((frame - 72 - (digits.length - i - 1) * 3) / 17);
    mask.save();
    mask.translate(x, 320 + turn * 570);
    mask.scale(1 + expand * 3.5, 1 + expand * 3.5);
    mask.fillText(digit, 0, middle, cell);
    mask.restore();
  });
  mask.globalAlpha = ease.smooth((frame - 85) / 14);
  mask.fillRect(0, 0, WIDTH, HEIGHT);
  mask.globalAlpha = 1;
  mask.globalCompositeOperation = 'source-in';
  coverPhoto(mask, image, photo, 0, 0, WIDTH, HEIGHT, zoom);
  mask.restore();
  ctx.drawImage(layer, 0, 0, WIDTH, HEIGHT);
}

function drawCredits(ctx: Ctx2D, frame: number, total: number, scene: Scene) {
  const credits = creditLayout(scene);
  if (!credits.lines.some((line) => line.text.length > 0)) return;
  const distance = HEIGHT + credits.height;
  const nominalStart = total - distance / 1.85;
  const start = Math.max(TITLE_END, Math.min(CREDIT_START, nominalStart));
  const progress = clamp((frame - start) / Math.max(1, total - start));
  const offset = HEIGHT - distance * progress;
  const fadeIn = ease.smooth((frame - start) / 12);
  if (fadeIn <= 0.001) return;

  ctx.save();
  ctx.globalAlpha *= fadeIn;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,.72)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1;
  const baseSize = credits.lines.length < 18 ? 23 : 14;
  for (const line of credits.lines) {
    if (!line.text || offset + line.y < -45 || offset + line.y > HEIGHT) continue;
    fitText(ctx, line.text, WIDTH / 2, offset + line.y + credits.lineHeight / 2, {
      size: line.heading ? baseSize + 1 : baseSize,
      family: FONT,
      color: '#fff',
      maxWidth: WIDTH * 0.64,
      weight: line.heading ? 700 : 500,
      align: 'center',
    });
  }
  ctx.restore();
}

function drawBackground(ctx: Ctx2D, frame: number, scene: Scene, assets: AssetLookup) {
  const plan = planFor(scene);
  const { index, shot, previous, fadeStart, fadeFrames } = activeShot(plan, frame);
  const photo = scene.photos[shot.photo];
  if (!photo) return;
  const sample = sampleAt(photo, shot, frame);
  const image = assets(photo.id, 'L', sample);
  const progress = clamp((frame - shot.start) / Math.max(1, shot.end - shot.start - 1));
  const zoom = 1.035 + 0.045 * ease.inOutCubic(progress);
  const driftX = (index % 2 === 0 ? 1 : -1) * (progress - 0.5) * WIDTH * 0.022;
  ctx.save();
  ctx.translate(driftX, Math.sin(progress * Math.PI) * HEIGHT * 0.012);
  coverPhoto(ctx, image, photo, -16, -10, WIDTH + 32, HEIGHT + 20, zoom);
  ctx.restore();
  if (previous) {
    const oldPhoto = scene.photos[previous.photo];
    if (oldPhoto) {
      const oldSample = sampleAt(oldPhoto, previous, Math.min(frame, previous.end - 1));
      ctx.save();
      ctx.globalAlpha = 1 - ease.smooth((frame - fadeStart) / fadeFrames);
      coverPhoto(ctx, assets(oldPhoto.id, 'L', oldSample), oldPhoto, 0, 0, WIDTH, HEIGHT, 1.035);
      ctx.restore();
    }
  }
}

export const template: Template = {
  id: 'credits',
  soundtrack: 'credits',
  stage: { width: WIDTH, height: HEIGHT },
  frames: () => FRAMES,
  durationFor: () => FRAMES / FPS,
  assetsAt(frame, scene): AssetReq[] {
    if (!scene.photos.length) return [];
    if (frame < TITLE_END) {
      const first = scene.photos[0]!;
      return [{ id: first.id, tier: 'L', ...(first.samples ? { sample: sampleAt(first, { start: 0, end: TITLE_END, photo: 0 }, frame) } : {}) }];
    }
    const plan = planFor(scene);
    const actual = beatAt(plan.shots, frame);
    const shot = actual.beat;
    const photo = scene.photos[shot.photo]!;
    const photoSample = sampleAt(photo, shot, frame);
    const requests: AssetReq[] = [{ id: photo.id, tier: 'L', ...(photoSample === undefined ? {} : { sample: photoSample }) }];
    const transition = transitionAt(plan.shots, frame, CROSSFADE);
    if (transition.previous) {
      const other = transition.beat === shot ? transition.previous : transition.beat;
      const otherPhoto = scene.photos[other.photo]!;
      const otherFrame = Math.min(frame, other.end - 1);
      const otherSample = sampleAt(otherPhoto, other, otherFrame);
      requests.push({ id: otherPhoto.id, tier: 'L', ...(otherSample === undefined ? {} : { sample: otherSample }) });
    }
    return requests;
  },
  draw(ctx, frame, scene, assets, outputScale = 1) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (scene.photos.length) {
      if (frame < TITLE_END) {
        const photo = scene.photos[0]!;
        const sample = sampleAt(photo, { start: 0, end: TITLE_END, photo: 0 }, frame);
        drawPhotoTitle(ctx, frame, scene, photo, assets(photo.id, 'L', sample), outputScale);
      } else {
        drawBackground(ctx, frame, scene, assets);
      }
    }
    if (frame >= TITLE_END) {
      ctx.fillStyle = 'rgba(0,0,0,0.19)';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
      drawCredits(ctx, scene.creditFrame ?? frame, FRAMES - 14, scene);
    }
  },
};
