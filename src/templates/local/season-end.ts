import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';
import { beatAt, transitionAt } from './batch-motion';

const W = 1080;
const H = 1920;
const TOTAL = 709;
const TITLE_END = 170;
const CUTS = [170, 185, 200, 215, 230, 246, 260, 276, 291, 306, 321, 336, 351, 366, 383, 398, 413, 428, 443, 458, 473, 488, 503, 519, 534, 549, 564, 579, 594, 609, 624, 640, 655, 669, 684, TOTAL];
const clip = (x: number, low = 0, high = 1) => Math.max(low, Math.min(high, x));
const smooth = (x: number) => ease.smooth(clip(x));
type Shot = { start: number; end: number; photo: number };
const plans = new WeakMap<Scene, Shot[]>();

function plan(scene: Scene) {
  let shots = plans.get(scene);
  if (shots) return shots;
  const count = Math.max(1, scene.photos.length);
  const boundaries = [...CUTS];
  while (boundaries.length - 1 < count) {
    let longest = 0;
    for (let i = 1; i < boundaries.length - 1; i++) {
      if (boundaries[i + 1]! - boundaries[i]! > boundaries[longest + 1]! - boundaries[longest]!) longest = i;
    }
    const midpoint = Math.floor((boundaries[longest]! + boundaries[longest + 1]!) / 2);
    boundaries.splice(longest + 1, 0, midpoint);
  }
  // Partial previews end at CUTS[count]. Keep exactly those opening shots so
  // a centered crossfade cannot pull in a later, repeated photo at the cutoff.
  if (scene.adjustment?.lengthMode === 'original' && count < 35) boundaries.length = count + 1;
  shots = boundaries.slice(1).map((end, i) => ({ start: boundaries[i]!, end, photo: i % count }));
  plans.set(scene, shots);
  return shots;
}

function current(scene: Scene, frame: number) {
  const transition = transitionAt(plan(scene), frame, 7);
  return { shot: transition.beat, previous: transition.previous,
    fadeStart: transition.fadeStart, fadeFrames: transition.fadeFrames };
}

function sample(photo: ScenePhoto, shot: Shot, frame: number) {
  if (!photo.samples) return undefined;
  const p = clip((frame - shot.start) / Math.max(1, shot.end - shot.start), 0, 0.999);
  return Math.min(photo.samples - 1, Math.floor(p * photo.samples));
}

function intro(ctx: Ctx2D, frame: number, scene: Scene) {
  const first = smooth(frame / 16);
  const second = smooth((frame - 23) / 17);
  const third = smooth((frame - 57) / 22);
  const last = smooth((frame - 101) / 28);
  const serif = 'Georgia, "Times New Roman", serif';
  ctx.fillStyle = '#050507';
  ctx.fillRect(0, 0, W, H);
  ctx.shadowColor = 'rgba(0,0,0,.3)';
  ctx.shadowBlur = 7;
  fitText(ctx, 'And', W / 2, 670 - 44 * (1 - first), {
    size: 92, family: serif, color: '#fff', maxWidth: 760, weight: 500,
  });
  fitText(ctx, 'with the', W / 2, 785 - 38 * (1 - second), {
    size: 56, family: serif, color: '#fff', maxWidth: 720, weight: 400,
  });
  fitText(ctx, scene.title ? scene.title + ' season...' : '', W / 2, 940 - 30 * (1 - third), {
    size: 48, family: serif, color: '#fff', maxWidth: 820, weight: 400,
  });
  const subtitle = scene.subtitle;
  ctx.save();
  ctx.globalAlpha = last;
  fitText(ctx, subtitle, W / 2, 1130, {
    size: 62, family: serif, color: '#fff', maxWidth: 890, weight: 500,
  });
  ctx.restore();
}

function montage(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  const { shot, previous } = current(scene, frame);
  const photo = scene.photos[shot.photo];
  if (!photo) return;
  const t = clip((frame - shot.start) / Math.max(1, shot.end - shot.start - 1));
  coverPhoto(ctx, get(photo.id, 'L', sample(photo, shot, frame)), photo, -20, -20, W + 40, H + 40, 1.06 + 0.08 * ease.inOutCubic(t));
  const { fadeStart, fadeFrames } = current(scene, frame);
  if (previous) {
    const prior = scene.photos[previous.photo]!;
    ctx.save();
    ctx.globalAlpha = 1 - ease.smooth((frame - fadeStart) / fadeFrames);
    coverPhoto(ctx, get(prior.id, 'L', sample(prior, previous, Math.min(frame, previous.end - 1))), prior, -20, -20, W + 40, H + 40, 1.06);
    ctx.restore();
  }
  const fills = ['rgba(87,45,62,.58)', 'rgba(74,34,82,.54)', 'rgba(58,66,103,.52)', 'rgba(126,88,47,.52)'];
  ctx.fillStyle = fills[Math.floor(frame / 18) % fills.length]!;
  ctx.fillRect(0, 0, W, H);
  const lowerShade = ctx.createLinearGradient(0, 650, 0, 1470);
  lowerShade.addColorStop(0, 'rgba(0,0,0,.15)');
  lowerShade.addColorStop(0.55, 'rgba(0,0,0,.46)');
  lowerShade.addColorStop(1, 'rgba(0,0,0,.05)');
  ctx.fillStyle = lowerShade;
  ctx.fillRect(0, 630, W, 850);
  const entrance = ease.outCubic(clip((frame - TITLE_END) / 17));
  ctx.save();
  ctx.globalAlpha *= entrance;
  const phrase = scene.subtitle;
  const serif = 'Georgia, "Times New Roman", serif';
  fitText(ctx, scene.title ? 'And with the ' + scene.title + ' season...' : '', W / 2, 755, {
    size: 49, family: serif, color: '#fff', maxWidth: 900, weight: 400,
  });
  fitText(ctx, phrase, W / 2, 1000 + 50 * (1 - entrance), {
    size: 78, family: serif, color: '#fff', maxWidth: 930, weight: 500,
  });
  ctx.restore();
}

export const template: Template = {
  id: 'season-end',
  soundtrack: 'season-end',
  stage: { width: W, height: H },
  partialFrames: n => CUTS[n],
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  assetsAt(frame, scene): AssetReq[] {
    if (!scene.photos.length || frame < TITLE_END) return [];
    const shots = plan(scene);
    const actual = beatAt(shots, frame);
    const photo = scene.photos[actual.beat.photo]!;
    const photoSample = sample(photo, actual.beat, frame);
    const reqs: AssetReq[] = [{ id: photo.id, tier: 'L', ...(photoSample === undefined ? {} : { sample: photoSample }) }];
    const transition = transitionAt(shots, frame, 7);
    if (transition.previous) {
      const other = transition.beat === actual.beat ? transition.previous : transition.beat;
      const prior = scene.photos[other.photo]!;
      const priorSample = sample(prior, other, Math.min(frame, other.end - 1));
      reqs.push({ id: prior.id, tier: 'L', ...(priorSample === undefined ? {} : { sample: priorSample }) });
    }
    return reqs;
  },
  draw(ctx, frame, scene, get) {
    ctx.fillStyle = '#050507';
    ctx.fillRect(0, 0, W, H);
    if (frame < TITLE_END) intro(ctx, frame, scene);
    else if (scene.photos.length) montage(ctx, frame, scene, get);
    const fade = clip((18 - (scene.remainingFrames ?? TOTAL - frame)) / 18);
    if (fade > 0) {
      ctx.fillStyle = 'rgba(0,0,0,' + ease.smooth(fade) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  },
};
