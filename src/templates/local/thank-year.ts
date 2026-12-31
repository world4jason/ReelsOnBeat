import { ease, FPS } from '../../core/timeline';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, STAGE, type Template } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';
import { addVignette, beatAssets, paintBeat, planBeats } from './batch-motion';

const TOTAL = 1800;
const TITLE_END = 164;
const CUTS = [5.479, 6.413, 7.279, 8.146, 8.979, 9.846, 10.679, 11.546, 12.379, 13.246, 14.079, 14.946,
  15.779, 16.646, 18.379, 19.246, 20.079, 20.946, 21.779, 22.646, 23.513, 24.346, 25.213, 26.079,
  26.913, 27.779, 28.646, 29.479, 30.346, 31.179, 32.046, 32.879, 33.779, 34.646, 35.513, 36.313,
  37.213, 38.046, 38.913, 39.779, 40.613, 41.479, 42.313, 43.179, 44.046, 44.879, 45.779, 46.579,
  47.446, 49.179, 50.013, 50.879, 51.713, 52.579, 53.446, 54.279, 55.146, 57.713, 58.579, 59.413];
const W = STAGE.width;
const H = STAGE.height;
const plans = new WeakMap<Scene, ReturnType<typeof planBeats>>();
const plan = (scene: Scene) => {
  let result = plans.get(scene);
  if (!result) { result = planBeats(TOTAL, TITLE_END, CUTS, scene.photos.length); plans.set(scene, result); }
  return result;
};

function writeTitle(ctx: Ctx2D, frame: number, scene: Scene) {
  // The reference types the greeting, then the year on its own line.
  // Hold both lines without a cursor until the first montage cut.
  const year = Array.from(scene.title);
  const greeting = 'Thank you';
  const written = Math.min(greeting.length, Math.floor(frame / 6));
  const digits = Math.min(year.length, Math.floor(Math.max(0, frame - 54) / 5));
  const writingYear = written === greeting.length && year.length > 0;
  const cursor = frame < 54 + year.length * 5 + 5 ? '│' : '';
  ctx.save();
  ctx.fillStyle = '#fff';
  ctx.shadowColor = '#422b2077';
  ctx.shadowBlur = 8;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `italic 400 ${Math.round(W * .14)}px "Wr Serif", Georgia, serif`;
  ctx.fillText(greeting.slice(0, written) + (writingYear ? '' : cursor), W / 2, H * .43, W * .86);
  if (writingYear) ctx.fillText(year.slice(0, digits).join('') + cursor, W / 2, H * .55, W * .78);
  ctx.restore();
}

function draw(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  if (!scene.photos.length) return;
  const beats = plan(scene);
  if (frame < TITLE_END) {
    const photo = scene.photos[0]!;
    const sample = photo.samples ? Math.min(photo.samples - 1, Math.floor((frame / TITLE_END) * photo.samples)) : undefined;
    const p = frame / TITLE_END;
    ctx.fillStyle = '#d5bb98'; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.translate(Math.sin(p * Math.PI) * 16, 0);
    const image = get(photo.id, 'L', sample);
    // Keep the clip beyond the stage while this shot drifts 16 px horizontally.
    coverPhoto(ctx, image, photo, -20, -20, W + 40, H + 40, 1.04 + p * 0.025);
    ctx.restore();
    // Warm sunrise wash carries the handwritten thank-you into the montage.
    const light = ctx.createLinearGradient(W, 0, 0, H);
    light.addColorStop(0, `rgba(255,227,172,${0.12 + 0.2 * p})`);
    light.addColorStop(0.6, 'rgba(255,166,95,.05)'); light.addColorStop(1, 'rgba(16,10,12,.14)');
    ctx.fillStyle = light; ctx.fillRect(0, 0, W, H);
    addVignette(ctx, W, H, 0.3);
    writeTitle(ctx, frame, scene);
    return;
  }
  paintBeat(ctx, scene, beats, frame, (photo, sample) => get(photo.id, 'L', sample), W, H,
    { crossfade: 7, zoom: 1.04, pan: 0.014, overscan: 28 });
  const p = ease.smooth((frame - TITLE_END) / 24);
  if (p < 1) {
    const flash = (1 - p) * 0.63;
    ctx.fillStyle = `rgba(255,236,187,${flash})`; ctx.fillRect(0, 0, W, H);
  }
  addVignette(ctx, W, H, 0.31);
  if (frame >= TOTAL - 24) {
    const alpha = ease.smooth((frame - TOTAL + 24) / 23);
    ctx.fillStyle = `rgba(0,0,0,${alpha})`; ctx.fillRect(0, 0, W, H);
    ctx.save(); ctx.globalAlpha = alpha;
    fitText(ctx, scene.subtitle, W / 2, H * 0.5, { size: 28, family: 'Georgia, serif', color: '#fff', maxWidth: W * 0.8, weight: 500 });
    ctx.restore();
  }
}

export const template: Template = {
  id: 'thank-year', soundtrack: 'thank-year', stage: { width: W, height: H },
  frames: () => TOTAL, durationFor: () => TOTAL / FPS,
  assetsAt(frame, scene): AssetReq[] {
    if (frame < TITLE_END) {
      const photo = scene.photos[0]!;
      const sample = photo.samples ? Math.min(photo.samples - 1, Math.floor((frame / TITLE_END) * photo.samples)) : undefined;
      return [{ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
    }
    return beatAssets(scene, plan(scene), frame, 7);
  },
  draw,
};
