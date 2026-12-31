import { ease, FPS } from '../../core/timeline';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, STAGE, type Template } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';
import { sampleAtVideoFrame } from '../shared/video-timing';
import { addVignette, beatAssets, paintBeat, planBeats, rounded } from './batch-motion';

const TOTAL = 1141;
const TITLE_END = 267;
const CUTS = [8.879, 11.613, 13.846, 16.079, 18.346, 20.546, 22.846, 25.079, 27.279, 29.546, 32.046, 34.446, 36.279];
const W = STAGE.width;
const H = STAGE.height;
const CROSSFADE = 10;
const plans = new WeakMap<Scene, ReturnType<typeof planBeats>>();
const plan = (scene: Scene) => {
  let result = plans.get(scene);
  if (!result) { result = planBeats(TOTAL, TITLE_END, CUTS, scene.photos.length); plans.set(scene, result); }
  return result;
};

function sampleAt(photo: Scene['photos'][number], frame: number) {
  return sampleAtVideoFrame(photo, frame);
}

function opening(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  ctx.fillStyle = '#171313'; ctx.fillRect(0, 0, W, H);
  const marginX = 62, gap = 14, w = (W - marginX * 2 - gap * 2) / 3;
  const images = [scene.photos[0], scene.photos[Math.min(2, scene.photos.length - 1)], scene.photos[Math.min(1, scene.photos.length - 1)]];
  const panels = [
    { x: marginX, y: 294 + 30 * Math.sin(frame / 37), w, h: 810, turn: -0.055 },
    { x: marginX + w + gap, y: 238 + 24 * Math.sin(frame / 31 + 1), w, h: 894, turn: 0 },
    { x: marginX + 2 * (w + gap), y: 294 + 28 * Math.sin(frame / 34 + 2), w, h: 810, turn: 0.055 },
  ];
  for (let i = 0; i < 3; i++) {
    const photo = images[i]!;
    const box = panels[i]!;
    ctx.save(); ctx.translate(box.x + box.w / 2, box.y + box.h / 2); ctx.rotate(box.turn);
    ctx.fillStyle = '#f4ede2'; ctx.fillRect(-box.w / 2 - 10, -box.h / 2 - 10, box.w + 20, box.h + 20);
    coverPhoto(ctx, get(photo.id, 'L', sampleAt(photo, frame)), photo, -box.w / 2, -box.h / 2, box.w, box.h,
      1.05 + 0.025 * Math.sin(frame / 48 + i));
    ctx.restore();
  }
  const titleAlpha = ease.smooth((frame - 18) / 18) * (1 - ease.smooth((frame - TITLE_END + 34) / 30));
  ctx.save(); ctx.globalAlpha *= titleAlpha;
  rounded(ctx, 178, 826, W - 356, 194, 8, '#f7f3ece8');
  fitText(ctx, scene.title, W / 2, 892, { size: 79, family: 'Arial Black, Arial, sans-serif', color: '#242122', maxWidth: W - 410, weight: 800 });
  fitText(ctx, scene.subtitle, W / 2, 963, { size: 28, family: 'Georgia, serif', color: '#665b56', maxWidth: W - 420, weight: 400 });
  ctx.restore();
}

function draw(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  if (!scene.photos.length) return;
  if (frame < TITLE_END) {
    opening(ctx, frame, scene, get);
    return;
  }
  const beats = plan(scene);
  ctx.fillStyle = '#171313'; ctx.fillRect(0, 0, W, H);
  ctx.save();
  paintBeat(ctx, scene, beats, frame, (photo, sample) => get(photo.id, 'L', sample), W, H,
    { crossfade: CROSSFADE, zoom: 1.035, pan: 0.017 });
  // The paper edge and sprocket holes remain visible through the first few frames of each cut.
  const { beat } = { beat: beats.find(item => frame < item.end) ?? beats[beats.length - 1]! };
  const edge = 1 - ease.smooth((frame - beat.start) / 12) * 0.48;
  ctx.globalAlpha *= edge;
  ctx.strokeStyle = '#f0e6d2'; ctx.lineWidth = 15; ctx.strokeRect(19, 19, W - 38, H - 38);
  ctx.fillStyle = '#151419';
  for (let x = 36; x < W - 30; x += 58) {
    rounded(ctx, x, 30, 23, 13, 4, '#151419');
    rounded(ctx, x, H - 44, 23, 13, 4, '#151419');
  }
  ctx.restore();
  addVignette(ctx, W, H, 0.25);
  if (frame < TITLE_END + 34) {
    const alpha = 1 - ease.smooth((frame - TITLE_END) / 34);
    ctx.save(); ctx.globalAlpha *= alpha;
    fitText(ctx, scene.title, W / 2, H * 0.76, { size: 43, family: 'Georgia, serif', color: '#fff1da', maxWidth: W * 0.84, weight: 500 });
    ctx.restore();
  }
}

export const template: Template = {
  id: 'love-film', soundtrack: 'love-film', stage: { width: W, height: H },
  frames: () => TOTAL, durationFor: () => TOTAL / FPS,
  assetsAt: (frame, scene): AssetReq[] => frame < TITLE_END
    ? [...new Map(scene.photos.slice(0, 3).map(photo => {
      const sample = sampleAt(photo, frame);
      return [photo.id, { id: photo.id, tier: 'L' as const, ...(sample === undefined ? {} : { sample }) }];
    })).values()]
    : beatAssets(scene, plan(scene), frame, CROSSFADE),
  draw,
};
