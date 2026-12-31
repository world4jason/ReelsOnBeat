import { ease, FPS } from '../../../core/timeline';
import { STAGE, type AssetReq, type Ctx2D, type Scene, type ScenePhoto, type Template } from '../../contract';
import { coverPhoto } from '../../shared/draw';
import { smear } from '../../shared/photo-wipes';
import { sampleAtVideoFrame, videoDurationFrames } from '../../shared/video-timing';
import { drawCaptions, drawMark } from './captions';
import { drawBurn, drawTracker, LEAK_BEFORE } from './effects';
import { NATIVE_FRAMES, planFor, referenceShots, type Plan, type Shot } from './storyboard';

const { width: W, height: H } = STAGE;

const shotIndexAt = (plan: Plan, frame: number) => {
  const found = plan.shots.findIndex(shot => frame < shot.end);
  return found < 0 ? plan.shots.length - 1 : found;
};
/** Gallery previews hold fewer photos than the storyboard. They come round again. */
const photoFor = (scene: Scene, shot: Shot): ScenePhoto | undefined => scene.photos[shot.photo % scene.photos.length];

/** A clip that returns continues where it stopped, unless too little of it is left for the shot. */
function sampleFor(plan: Plan, index: number, frame: number, scene: Scene, photo: ScenePhoto) {
  const length = videoDurationFrames(photo);
  if (!length) return undefined;
  const shot = plan.shots[index]!;
  const seen = plan.shots.slice(0, index)
    .reduce((sum, item) => photoFor(scene, item) === photo ? sum + item.end - item.start : sum, 0);
  const offset = seen + shot.end - shot.start <= length ? seen : 0;
  return sampleAtVideoFrame(photo, offset + frame - shot.start);
}

function visible(plan: Plan, frame: number, scene: Scene) {
  if (!scene.photos.length) return undefined;
  const index = shotIndexAt(plan, frame);
  const shot = plan.shots[index]!;
  const photo = photoFor(scene, shot)!;
  return { index, shot, photo, sample: sampleFor(plan, index, frame, scene, photo) };
}

/** Picture kept outside the frame on every side, so a moving camera never uncovers an edge. */
const BLEED = { push: 0, flash: 0, run: 0.05, whip: 0.16 } as const;

function paintPhoto(ctx: Ctx2D, image: CanvasImageSource, photo: ScenePhoto, shot: Shot, elapsed: number, zoom: number) {
  const span = shot.end - shot.start;
  const bleed = BLEED[shot.motion];
  const cover = (c: Ctx2D) => coverPhoto(c, image, photo, -W * bleed, -H * bleed, W * (1 + 2 * bleed), H * (1 + 2 * bleed), zoom);
  if (shot.motion === 'run') {
    // A running camera sways once per stride and smears along its way.
    const phase = elapsed * Math.PI / 5;
    const x = Math.sin(phase / 2) * 26, y = Math.sin(phase) * 18;
    ctx.save();
    ctx.translate(x, y);
    smear(ctx, 34 * Math.cos(phase / 2), 20 * Math.cos(phase), cover, 4);
    ctx.restore();
    return;
  }
  if (shot.motion === 'whip') {
    const p = Math.max(0, (elapsed - Math.max(0, span - 22)) / 22);
    const pan = ease.inOutCubic(p) * W * 0.08;
    ctx.save();
    ctx.translate(-pan, 0);
    smear(ctx, 160 * p * p, 0, cover, 6);
    ctx.restore();
    ctx.fillStyle = `rgba(247,251,255,${0.92 * ease.smooth((p - 0.55) / 0.35)})`;
    ctx.fillRect(0, 0, W, H);
    return;
  }
  cover(ctx);
  if (shot.motion === 'flash') {
    ctx.save();
    // Doubling the light clips the highlights and keeps the colour of the sky.
    ctx.globalCompositeOperation = 'color-dodge';
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
}

const zoomFor = (shot: Shot, elapsed: number) => 1.025 + 0.035 * Math.min(1, elapsed / Math.max(24, shot.end - shot.start));

function drawPlan(plan: Plan, ctx: Ctx2D, frame: number, scene: Scene, get: Parameters<Template['draw']>[3]) {
  ctx.fillStyle = '#0a0d12';
  ctx.fillRect(0, 0, W, H);
  const now = visible(plan, frame, scene);
  if (!now) return;
  const { index, shot, photo, sample } = now;
  const elapsed = frame - shot.start;
  const seed = scene.seed + index * 131;
  const zoom = zoomFor(shot, elapsed);
  paintPhoto(ctx, get(photo.id, 'L', sample), photo, shot, elapsed, zoom);
  if (shot.track) drawTracker(ctx, photo, elapsed, zoom * (1 + 2 * BLEED[shot.motion]), seed);
  const cardStart = plan.shots.at(-1)!.start;
  if (shot.leak && frame >= shot.end - LEAK_BEFORE && shot.end < cardStart) drawBurn(ctx, frame - shot.end, scene.seed);
  if (elapsed === 0 && plan.shots[index - 1]?.leak && shot.start < cardStart) drawBurn(ctx, 0, scene.seed);
  drawCaptions(ctx, frame, cardStart, scene.fontStack);
  if (frame >= cardStart) drawMark(ctx, scene.title, scene.subtitle, scene.fontStack);
}

function assetsFor(plan: Plan, frame: number, scene: Scene): AssetReq[] {
  const now = visible(plan, frame, scene);
  return now ? [{ id: now.photo.id, tier: 'L', ...(now.sample === undefined ? {} : { sample: now.sample }) }] : [];
}

const native = planFor(0);

export const template: Template = {
  id: 'to-the-moon',
  soundtrack: 'to-the-moon',
  frames: () => NATIVE_FRAMES,
  durationFor: () => NATIVE_FRAMES / FPS,
  /** With too few photos, the preview stops at the first empty position. */
  partialFrames: count => referenceShots.find(shot => shot.photo >= count)?.start,
  assetsAt: (frame, scene) => assetsFor(native, frame, scene),
  draw: (ctx, frame, scene, get) => drawPlan(native, ctx, frame, scene, get),
};

/** The reference, then the same effects on the beats of the full song, up to one minute. */
export function moonCut(count: number): Template {
  const plan = planFor(count);
  return {
    ...template,
    paced: { used: plan.used, clipped: false },
    frames: () => plan.frames,
    durationFor: () => plan.frames / FPS,
    assetsAt: (frame, scene) => assetsFor(plan, frame, scene),
    draw: (ctx, frame, scene, get) => drawPlan(plan, ctx, frame, scene, get),
  };
}
