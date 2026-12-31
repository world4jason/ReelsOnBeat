import { FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';
import { drawScroll } from './credits-scroll';
import defaultCopy from './end-roll-default.json' with { type: 'json' };
import { beatAt } from './batch-motion';
import { drawIntro, INTRO } from './end-roll-intro';
import { sampleAtVideoFrame } from '../shared/video-timing';

const W = 1080;
const H = 1920;
const TOTAL = 649;
const clip = (x: number, low = 0, high = 1) => Math.max(low, Math.min(high, x));
type Shot = { start: number; end: number; photo: number };
// Measured cuts: the opening photo, then one photo per beat of the credits.
const CUTS = [0, INTRO, 185, 199, 212, 226, 239, 253, 266, 280, 294, 307, 321, 334, 348, 361, 375, 389, 402,
  416, 429, 443, 456, 470, 483, 497, 511, 524, 538, 551, 565, 578, 592, 605, 619, 632, TOTAL];
const SLOTS = CUTS.length - 1;
const FADE_IN = 8;
const FADE_OUT = 8;
const plans = new WeakMap<Scene, Shot[]>();

function plan(scene: Scene) {
  let shots = plans.get(scene);
  if (shots) return shots;
  const count = Math.max(1, scene.photos.length);
  const cuts = count <= SLOTS ? CUTS : [0, ...Array.from({ length: count }, (_, index) =>
    Math.round(INTRO + index * (TOTAL - INTRO) / (count - 1)))];
  shots = cuts.slice(1).map((end, index) => ({ start: cuts[index]!, end, photo: index % count }));
  plans.set(scene, shots);
  return shots;
}

function frameSample(photo: ScenePhoto, shot: Shot, frame: number) {
  if (!photo.samples) return undefined;
  // The opening is long enough to play a clip at its own speed.
  if (shot.start === 0) return sampleAtVideoFrame(photo, frame);
  const progress = clip((frame - shot.start) / Math.max(1, shot.end - shot.start), 0, 0.999);
  return Math.min(photo.samples - 1, Math.floor(progress * photo.samples));
}

function photoPanel(ctx: Ctx2D, scene: Scene, frame: number, get: AssetLookup) {
  const { beat: shot } = beatAt(plan(scene), frame);
  const photo = scene.photos[shot.photo]!;
  const t = clip((frame - shot.start) / Math.max(1, shot.end - shot.start - 1));
  ctx.save();
  ctx.beginPath();
  ctx.rect(64, 500, 474, 870);
  ctx.clip();
  coverPhoto(ctx, get(photo.id, 'L', frameSample(photo, shot, frame)), photo, 64, 500, 474, 870, 1.04 + 0.08 * t);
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
  partialFrames: n => n < SLOTS ? CUTS[n] : undefined,
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  assetsAt(frame, scene): AssetReq[] {
    if (!scene.photos.length) return [];
    const shots = plan(scene);
    const { beat: shot } = beatAt(shots, frame);
    const photo = scene.photos[shot.photo]!;
    const sample = frameSample(photo, shot, frame);
    return [{ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
  },
  draw(ctx, frame, scene, get, pixelScale = 1) {
    ctx.fillStyle = '#030405';
    ctx.fillRect(0, 0, W, H);
    const opener = scene.photos[0];
    if (frame < INTRO) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      if (opener) {
        const shot = plan(scene)[0]!;
        drawIntro(ctx, frame, scene.title, opener, get(opener.id, 'L', frameSample(opener, shot, frame)), pixelScale);
      }
      return;
    }
    if (scene.photos.length) photoPanel(ctx, scene, frame, get);
    const year = scene.title;
    ctx.save();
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
      x: 566, width: 470, top: 76, height: 1768, size: 28, leading: 37, start: INTRO, align: 'center', maxLines: 100,
    });
    const visible = Math.min((frame - INTRO) / FADE_IN, (scene.remainingFrames ?? TOTAL - frame) / FADE_OUT);
    if (visible < 1) {
      ctx.fillStyle = 'rgba(0,0,0,' + (1 - clip(visible)) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  },
};
