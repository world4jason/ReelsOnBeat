import { ease, FPS } from '../../core/timeline';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, STAGE, type Template } from '../contract';
import { addVignette, beatAssets, paintBeat, planBeats, rounded } from './batch-motion';
import { drawOpening, fadeFromBlack, openingAssets } from './love-film-opening';

const TOTAL = 1141;
const TITLE_END = 267;
const CUTS = [8.879, 11.613, 13.846, 16.079, 18.346, 20.546, 22.846, 25.079, 27.279, 29.546, 32.046, 34.446, 36.279];
const W = STAGE.width;
const H = STAGE.height;
const CROSSFADE = 10;
const plans = new WeakMap<Scene, ReturnType<typeof planBeats>>();
const plan = (scene: Scene) => {
  let result = plans.get(scene);
  if (!result) {
    // The opening draws itself. Dropping its beat keeps its photo out of the first cut.
    result = planBeats(TOTAL, TITLE_END, CUTS, scene.photos.length).slice(1);
    plans.set(scene, result);
  }
  return result;
};

function draw(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup, outputScale = 1) {
  if (!scene.photos.length) return;
  if (frame < TITLE_END) {
    drawOpening(ctx, frame, scene, get, outputScale);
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
  if (frame < TITLE_END + 24) {
    ctx.save(); ctx.globalAlpha *= 1 - fadeFromBlack(frame - TITLE_END);
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

export const template: Template = {
  id: 'love-film', soundtrack: 'love-film', stage: { width: W, height: H },
  frames: () => TOTAL, durationFor: () => TOTAL / FPS,
  assetsAt: (frame, scene): AssetReq[] => frame < TITLE_END
    ? openingAssets(frame, scene)
    : beatAssets(scene, plan(scene), frame, CROSSFADE),
  draw,
};
