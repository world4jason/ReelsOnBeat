import { ease, FPS } from '../../core/timeline';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, STAGE, type Template } from '../contract';
import { fitText } from '../shared/draw';
import { addVignette, beatAssets, paintBeat, planBeats } from './batch-motion';

const TOTAL = 973;
const CUTS = [78, 224, 305, 446, 528, 678, 785].map(frame => frame / FPS);
const W = STAGE.width;
const H = STAGE.height;
const plans = new WeakMap<Scene, ReturnType<typeof planBeats>>();
const plan = (scene: Scene) => {
  let result = plans.get(scene);
  if (!result) {
    result = planBeats(TOTAL, 0, CUTS, scene.photos.length);
    // Partial previews end at one of the reference cuts. Stop the plan there
    // so a centered crossfade cannot reveal the next (reused) input early.
    if (scene.adjustment?.lengthMode === 'original' && scene.photos.length < CUTS.length + 1) {
      result = result.slice(0, scene.photos.length);
    }
    plans.set(scene, result);
  }
  return result;
};

function draw(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  if (!scene.photos.length) return;
  const beats = plan(scene);
  paintBeat(ctx, scene, beats, frame, (photo, sample) => get(photo.id, 'L', sample), W, H,
    { crossfade: 8, zoom: 1.055, pan: 0.012 });
  addVignette(ctx, W, H, 0.56);

  const { beat } = { beat: beats.find(item => frame < item.end) ?? beats[beats.length - 1]! };
  const local = (frame - beat.start) / Math.max(1, beat.end - beat.start);
  const words = scene.title.trim().split(/\s+/).filter(Boolean);
  const phrase = words.length > 1 ? words[Math.floor(local * words.length) % words.length]! : scene.title;
  const fade = ease.smooth(Math.min(local * 4, 1)) * (1 - ease.smooth(Math.max(0, local - 0.78) / 0.22));
  ctx.save();
  ctx.globalAlpha *= fade;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,.76)'; ctx.shadowBlur = 9;
  ctx.fillStyle = '#ebc56c';
  ctx.font = `500 ${Math.round(W * 0.064)}px Georgia, serif`;
  ctx.fillText(phrase.toLocaleUpperCase(), W / 2, H * 0.49, W * 0.82);
  ctx.shadowBlur = 0;
  fitText(ctx, scene.subtitle, W / 2, H * 0.531, {
    size: 21, family: 'Georgia, serif', color: 'rgba(255,244,218,.94)', maxWidth: W * 0.74, weight: 400,
  });
  ctx.restore();

  if (frame > TOTAL - 22) {
    ctx.fillStyle = `rgba(0,0,0,${ease.smooth((frame - (TOTAL - 22)) / 21)})`;
    ctx.fillRect(0, 0, W, H);
  }
}

export const template: Template = {
  id: 'here-with-me', soundtrack: 'here-with-me', stage: { width: W, height: H },
  partialFrames: n => n <= CUTS.length ? Math.round(CUTS[n - 1]! * FPS) : undefined,
  frames: () => TOTAL, durationFor: () => TOTAL / FPS,
  assetsAt: (frame, scene): AssetReq[] => beatAssets(scene, plan(scene), frame, 8),
  draw,
};
