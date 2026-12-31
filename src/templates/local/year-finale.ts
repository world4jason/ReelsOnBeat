import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';
import { drawScroll } from './credits-scroll';
import { beatAt, transitionAt } from './batch-motion';
import mainCopy from './year-finale-default.json' with { type: 'json' };
import altCopy from './year-finale-alt-default.json' with { type: 'json' };

const W = 1080;
const H = 1920;
const TOTAL = 559;
const TITLE_END = 112;
const DEFAULT_STARTS = [0, 116, 192, 231, 244, 304, 322, 342, 358, 409, 417, 498, 537];
const ALT_STARTS = [0, 110, 137, 167, 195, 225, 253, 281, 309, 337, 365, 393, 421, 449, 477, 505, 533];
const smooth = (f: number) => ease.smooth(Math.max(0, Math.min(1, f)));
const clip = (x: number, low = 0, high = 1) => Math.max(low, Math.min(high, x));
type Shot = { start: number; end: number; photo: number };
const plans = new WeakMap<Scene, Shot[]>();
const activeVariant = (scene: Scene) => scene.adjustment?.variant === 1;

function plan(scene: Scene): Shot[] {
  let value = plans.get(scene);
  if (value) return value;
  const count = Math.max(1, scene.photos.length);
  const starts = activeVariant(scene) ? ALT_STARTS : DEFAULT_STARTS;
  value = starts.slice(0, -1).map((start, i) => ({
    start,
    end: starts[i + 1]!,
    photo: i % count,
  }));
  value.push({ start: starts.at(-1)!, end: TOTAL, photo: value.length % count });
  plans.set(scene, value);
  return value;
}

function active(scene: Scene, frame: number) {
  const shots = plan(scene);
  const transition = transitionAt(shots, frame, 8);
  return { shot: transition.beat, previous: transition.previous,
    fadeStart: transition.fadeStart, fadeFrames: transition.fadeFrames };
}

function sample(photo: ScenePhoto, shot: Shot, frame: number) {
  if (!photo.samples) return undefined;
  const p = clip((frame - shot.start) / Math.max(1, shot.end - shot.start), 0, 0.999);
  return Math.min(photo.samples - 1, Math.floor(p * photo.samples));
}

function background(ctx: Ctx2D, scene: Scene, frame: number, get: AssetLookup, variant: boolean) {
  const { shot, previous, fadeStart, fadeFrames } = active(scene, frame);
  const photo = scene.photos[shot.photo];
  if (!photo) return;
  const shotSample = sample(photo, shot, frame);
  coverPhoto(ctx, get(photo.id, 'L', shotSample), photo, 0, 0, W, H, 1.04 + 0.06 * clip((frame - shot.start) / (shot.end - shot.start)));
  if (previous) {
    const old = scene.photos[previous.photo];
    if (old) {
      ctx.save();
      ctx.globalAlpha = 1 - ease.smooth((frame - fadeStart) / fadeFrames);
      coverPhoto(ctx, get(old.id, 'L', sample(old, previous, Math.min(frame, previous.end - 1))), old, 0, 0, W, H, 1.05);
      ctx.restore();
    }
  }
  ctx.fillStyle = variant ? 'rgba(0,0,0,.54)' : 'rgba(3,6,13,.34)';
  ctx.fillRect(0, 0, W, H);
  if (variant) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, 130);
    ctx.fillRect(0, H - 130, W, 130);
  }
}

function drawYear(ctx: Ctx2D, scene: Scene, frame: number, variant: boolean) {
  const year = scene.title;
  const headerAlpha = smooth(frame / 14);
  ctx.save();
  ctx.globalAlpha *= headerAlpha;
  ctx.fillStyle = 'rgba(4,7,11,.38)';
  ctx.fillRect(0, 60, W, 90);
  fitText(ctx, 'NOT THE END OF THE YEAR', 42, 102, {
    size: 42, family: 'Arial, sans-serif', color: '#fff', maxWidth: 810, weight: 700, align: 'left',
  });
  fitText(ctx, variant ? '🥺 🕊️ 💔' : '🥺 🪵 💔', 350, 164, {
    size: 35, family: 'Arial, sans-serif', color: '#fff', maxWidth: 270, weight: 500, align: 'center',
  });
  ctx.shadowColor = '#0009';
  ctx.shadowBlur = 8;
  fitText(ctx, variant ? '365/365 GOODBYE' : '365/365 WELCOME', 62, 370, {
    size: 24, family: 'Arial Narrow, sans-serif', color: '#fff', maxWidth: 450, weight: 600, align: 'left',
  });
  const digits = Array.from(year);
  const digitSize = Math.min(196, 760 / Math.max(1, digits.length));
  let x = 66;
  digits.forEach((digit, i) => {
    const isFinal = i === digits.length - 1;
    const p = clip((frame - (86 + i * 8)) / 26);
    const scale = 0.72 + 0.28 * ease.outCubic(p);
    ctx.save();
    ctx.translate(x, 492);
    ctx.scale(scale, scale);
    fitText(ctx, digit, 0, 0, {
      size: digitSize, family: 'Anton, Impact, Arial Black, sans-serif',
      color: isFinal ? '#d51e31' : '#111216', maxWidth: digitSize, weight: 700, align: 'left',
    });
    ctx.restore();
    x += digitSize * 0.91;
  });
  fitText(ctx, scene.subtitle || 'A NEW BEGINNING', 78, 590, {
    size: 30, family: 'Arial Narrow, Arial, sans-serif', color: '#fff', maxWidth: 405, weight: 700, align: 'left',
  });
  ctx.restore();
  if (frame < TITLE_END) {
    const titleAlpha = smooth(frame / 7) * (1 - clip((frame - 95) / 17));
    ctx.save();
    ctx.globalAlpha *= titleAlpha;
    ctx.fillStyle = 'rgba(8,10,14,.46)';
    ctx.fillRect(60, 850, W - 120, 190);
    fitText(ctx, 'THE END', W / 2, 943, {
      size: 114, family: 'Anton, Impact, Arial Black, sans-serif', color: '#fff', maxWidth: W - 130, weight: 700,
    });
    ctx.restore();
  }
}

export const template: Template = {
  id: 'year-finale',
  soundtrack: 'year-finale',
  stage: { width: W, height: H },
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  assetsAt(frame, scene): AssetReq[] {
    if (!scene.photos.length) return [];
    const shots = plan(scene);
    const actual = beatAt(shots, frame);
    const shot = actual.beat;
    const photo = scene.photos[shot.photo]!;
    const photoSample = sample(photo, shot, frame);
    const requests: AssetReq[] = [{ id: photo.id, tier: 'L', ...(photoSample === undefined ? {} : { sample: photoSample }) }];
    const transition = transitionAt(shots, frame, 8);
    if (transition.previous) {
      const other = transition.beat === shot ? transition.previous : transition.beat;
      const old = scene.photos[other.photo]!;
      const oldSample = sample(old, other, Math.min(frame, other.end - 1));
      requests.push({ id: old.id, tier: 'L', ...(oldSample === undefined ? {} : { sample: oldSample }) });
    }
    return requests;
  },
  draw(ctx, frame, scene, get) {
    const variant = activeVariant(scene);
    ctx.fillStyle = '#090a0e';
    ctx.fillRect(0, 0, W, H);
    if (frame >= TITLE_END && scene.photos.length) background(ctx, scene, frame, get, variant);
    else if (scene.photos.length) {
      const photo = scene.photos[0]!;
      coverPhoto(ctx, get(photo.id, 'L', sample(photo, { start: 0, end: TITLE_END, photo: 0 }, frame)), photo, 0, 0, W, H, 1.06);
      ctx.fillStyle = 'rgba(0,0,0,.42)';
      ctx.fillRect(0, 0, W, H);
    }
    drawYear(ctx, scene, frame, variant);
    const editedCopy = scene.credits;
    const isDefaultCopy = !editedCopy || editedCopy === mainCopy || editedCopy === altCopy;
    const copy = isDefaultCopy ? (variant ? altCopy : mainCopy) : (editedCopy ?? mainCopy);
    drawScroll(ctx, copy, scene.creditFrame ?? frame, TOTAL, {
      x: 492, width: 530, top: 302, height: 1480,
      size: variant ? 36 : 33, leading: variant ? 45 : 47,
      start: variant ? 110 : 165, align: 'right', maxLines: 56,
    });
    const shade = ctx.createLinearGradient(0, 1580, 0, H);
    shade.addColorStop(0, 'rgba(0,0,0,0)');
    shade.addColorStop(1, 'rgba(0,0,0,.18)');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 1580, W, 340);
  },
};
