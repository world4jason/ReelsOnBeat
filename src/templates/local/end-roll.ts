import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';
import { drawScroll } from './credits-scroll';
import defaultCopy from './end-roll-default.json';
import { beatAt, transitionAt } from './batch-motion';

const W = 1080;
const H = 1920;
const TOTAL = 649;
const clip = (x: number, low = 0, high = 1) => Math.max(low, Math.min(high, x));
type Shot = { start: number; end: number; photo: number };
const plans = new WeakMap<Scene, Shot[]>();

function plan(scene: Scene) {
  let shots = plans.get(scene);
  if (shots) return shots;
  const count = Math.max(1, scene.photos.length);
  const slots = Math.max(count, 36);
  // Short original-length previews keep only the supplied shots. The sample
  // gallery has no original-length adjustment and retains its full sequence.
  const partialOriginal = scene.adjustment?.lengthMode === 'original' && count < 36;
  shots = Array.from({ length: partialOriginal ? count : slots }, (_, index) => ({
    start: Math.round(index * TOTAL / slots),
    end: Math.round((index + 1) * TOTAL / slots),
    photo: index % count,
  }));
  plans.set(scene, shots);
  return shots;
}

function active(scene: Scene, frame: number) {
  const transition = transitionAt(plan(scene), frame, 12);
  return { shot: transition.beat, previous: transition.previous,
    fadeStart: transition.fadeStart, fadeFrames: transition.fadeFrames };
}

function frameSample(photo: ScenePhoto, shot: Shot, frame: number) {
  if (!photo.samples) return undefined;
  const progress = clip((frame - shot.start) / Math.max(1, shot.end - shot.start), 0, 0.999);
  return Math.min(photo.samples - 1, Math.floor(progress * photo.samples));
}

function photoPanel(ctx: Ctx2D, scene: Scene, frame: number, get: AssetLookup) {
  const { shot, previous } = active(scene, frame);
  const photo = scene.photos[shot.photo]!;
  const t = clip((frame - shot.start) / Math.max(1, shot.end - shot.start - 1));
  ctx.save();
  ctx.beginPath();
  ctx.rect(64, 500, 474, 870);
  ctx.clip();
  coverPhoto(ctx, get(photo.id, 'L', frameSample(photo, shot, frame)), photo, 64, 500, 474, 870, 1.04 + 0.08 * t);
  const { fadeStart, fadeFrames } = active(scene, frame);
  if (previous) {
    const prior = scene.photos[previous.photo]!;
    ctx.globalAlpha = 1 - ease.smooth((frame - fadeStart) / fadeFrames);
    coverPhoto(ctx, get(prior.id, 'L', frameSample(prior, previous, Math.min(frame, previous.end - 1))), prior, 64, 500, 474, 870, 1.06);
  }
  ctx.restore();
  ctx.fillStyle = 'rgba(4,7,12,.28)';
  ctx.fillRect(64, 500, 474, 870);
  ctx.strokeStyle = 'rgba(239,178,73,.8)';
  ctx.lineWidth = 2;
  ctx.strokeRect(64, 500, 474, 870);
  ctx.fillStyle = '#f4b842';
  ctx.fillRect(64, 478, 474, 3);
  ctx.fillRect(64, 1389, 474, 3);
}

export const template: Template = {
  id: 'end-roll',
  soundtrack: 'end-roll',
  stage: { width: W, height: H },
  partialFrames: n => n < 36 ? Math.round(n * TOTAL / 36) : undefined,
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  assetsAt(frame, scene): AssetReq[] {
    if (!scene.photos.length) return [];
    const shots = plan(scene);
    const actual = beatAt(shots, frame);
    const shot = actual.beat;
    const photo = scene.photos[shot.photo]!;
    const photoSample = frameSample(photo, shot, frame);
    const requests: AssetReq[] = [{ id: photo.id, tier: 'L', ...(photoSample === undefined ? {} : { sample: photoSample }) }];
    const transition = transitionAt(shots, frame, 12);
    if (transition.previous) {
      const other = transition.beat === shot ? transition.previous : transition.beat;
      const prior = scene.photos[other.photo]!;
      const priorSample = frameSample(prior, other, Math.min(frame, other.end - 1));
      requests.push({ id: prior.id, tier: 'L', ...(priorSample === undefined ? {} : { sample: priorSample }) });
    }
    return requests;
  },
  draw(ctx, frame, scene, get) {
    ctx.fillStyle = '#030405';
    ctx.fillRect(0, 0, W, H);
    if (scene.photos.length) photoPanel(ctx, scene, frame, get);
    const year = scene.title;
    const alpha = ease.smooth(clip(frame / 22));
    ctx.save();
    ctx.globalAlpha *= alpha;
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 9;
    fitText(ctx, 'THE END', 64, 365, {
      size: 64, family: 'Arial Black, Arial, sans-serif', color: '#f6b632', maxWidth: 474, weight: 900, align: 'left',
    });
    fitText(ctx, 'FILM PROJECTS', 69, 436, {
      size: 12, family: 'Arial, sans-serif', color: '#e1ac48', maxWidth: 270, weight: 700, align: 'left',
    });
    fitText(ctx, 'MEMORIES ' + year, 64, 1510, {
      size: 41, family: 'Arial Black, Arial, sans-serif', color: '#f6b632', maxWidth: 476, weight: 900, align: 'left',
    });
    ctx.restore();

    const copy = (scene.credits || defaultCopy).replace(/2026/g, year);
    drawScroll(ctx, copy, scene.creditFrame ?? frame, TOTAL, {
      x: 566, width: 470, top: 76, height: 1768, size: 28, leading: 37, start: 0, align: 'center', maxLines: 100,
    });
    const alphaOut = 1 - ease.smooth((24 - (scene.remainingFrames ?? TOTAL - frame)) / 23);
    if (alphaOut < 1) {
      ctx.fillStyle = 'rgba(0,0,0,' + (1 - alphaOut) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  },
};
