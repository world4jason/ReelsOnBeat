import { ease, FPS } from '../../core/timeline';
import { intro } from '../cinema';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type Template } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';
import { addVignette, beatAssets, paintBeat, planBeats } from './batch-motion';

const TOTAL = 1337;
const INTRO_END = 70;
const TITLE_END = 228;
const CUTS = [7.58, 9.814, 12.114, 14.314, 16.447, 18.48, 20.547, 22.58, 24.614, 26.714,
  28.747, 30.747, 32.814, 34.88, 36.947, 38.98, 40.98, 43.014];
const W = 1280;
const H = 720;
const PLANE = { width: W, height: H } as const;
const plans = new WeakMap<Scene, ReturnType<typeof planBeats>>();
const plan = (scene: Scene) => {
  let result = plans.get(scene);
  if (!result) { result = planBeats(TOTAL, TITLE_END, CUTS, scene.photos.length); plans.set(scene, result); }
  return result;
};

function middleCard(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  ctx.fillStyle = '#09090a'; ctx.fillRect(0, 0, W, H);
  const photo = scene.photos[0]!;
  const reveal = 0.78 + 0.22 * ease.smooth((frame - INTRO_END) / 36);
  if (reveal > 0.01) {
    const image = get(photo.id, 'L', photo.samples ? Math.min(photo.samples - 1, Math.floor((frame / TITLE_END) * photo.samples)) : undefined);
    ctx.save();
    ctx.globalAlpha *= reveal;
    coverPhoto(ctx, image, photo, 0, 0, W, H, 1.035);
    ctx.restore();
  }
  const alpha = ease.smooth((frame - INTRO_END) / 12) * (1 - ease.smooth((frame - TITLE_END + 34) / 36));
  ctx.save(); ctx.globalAlpha *= alpha;
  const mist = ctx.createLinearGradient(0, 0, W, H);
  mist.addColorStop(0, '#060709'); mist.addColorStop(0.55, '#19120e'); mist.addColorStop(1, '#060609');
  ctx.fillStyle = mist; ctx.fillRect(0, 0, W, H);
  const heading = scene.title;
  fitText(ctx, heading.toLocaleUpperCase(), W / 2, H * 0.45, {
    size: 112, family: 'Anton, Impact, Arial Black, sans-serif', color: '#f4e7c8', maxWidth: W * 0.9, weight: 400,
  });
  ctx.fillStyle = '#c35a31'; ctx.fillRect(W * 0.45, H * 0.55, W * 0.1, 4);
  fitText(ctx, scene.subtitle, W / 2, H * 0.62, { size: 28, family: 'Georgia, serif', color: '#e7dccb', maxWidth: W * 0.78, weight: 400 });
  ctx.restore();
}

function draw(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  if (!scene.photos.length) return;
  if (frame < INTRO_END) {
    intro(ctx, frame);
    const photo = scene.photos[0]!;
    const sample = photo.samples ? Math.min(photo.samples - 1, Math.floor((frame / TITLE_END) * photo.samples)) : undefined;
    ctx.save();
    ctx.globalAlpha *= 0.92;
    coverPhoto(ctx, get(photo.id, 'L', sample), photo, 0, 0, W, H, 1.035);
    ctx.restore();
    return;
  }
  if (frame < TITLE_END) {
    middleCard(ctx, frame, scene, get);
    return;
  }
  const beats = plan(scene);
  paintBeat(ctx, scene, beats, frame, (photo, sample) => get(photo.id, 'L', sample), W, H,
    { crossfade: 8, zoom: 1.035, pan: 0.018 });
  // Faded film grain and warm highlights recall a projected home movie.
  ctx.fillStyle = 'rgba(127,59,29,.11)'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalAlpha = 0.11;
  for (let y = ((Math.floor(frame / 3) * 13) % 4); y < H; y += 5) {
    ctx.fillStyle = y % 10 ? '#fff' : '#090506';
    ctx.fillRect(0, y, W, 1);
  }
  ctx.restore();
  addVignette(ctx, W, H, 0.34);
  if (frame >= TOTAL - 30) {
    const fade = ease.smooth((frame - TOTAL + 30) / 29);
    ctx.fillStyle = `rgba(0,0,0,${fade})`; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.globalAlpha = fade;
    fitText(ctx, scene.title, W / 2, H * 0.48, { size: 52, family: 'Georgia, serif', color: '#fff2d9', maxWidth: W * 0.8, weight: 500 });
    ctx.restore();
  }
}

export const template: Template = {
  id: 'retro-play', soundtrack: 'retro-play', stage: PLANE,
  frames: () => TOTAL, durationFor: () => TOTAL / FPS,
  assetsAt(frame, scene): AssetReq[] {
    if (frame < INTRO_END) {
      const photo = scene.photos[0];
      if (!photo) return [];
      const sample = photo.samples ? Math.min(photo.samples - 1, Math.floor((frame / TITLE_END) * photo.samples)) : undefined;
      return [{ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
    }
    if (frame < TITLE_END) {
      const photo = scene.photos[0]!;
      const sample = photo.samples ? Math.min(photo.samples - 1, Math.floor((frame / TITLE_END) * photo.samples)) : undefined;
      return [{ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
    }
    return beatAssets(scene, plan(scene), frame, 8);
  },
  draw,
};
