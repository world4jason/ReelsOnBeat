import { ease, FPS } from '../../core/timeline';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, STAGE, type Template } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';
import { beatAt, beatAssets, paintBeat, planBeats, rounded } from './batch-motion';
import { CAMERA_ROLL_DOWNBEAT_FRAME, isMatchedCameraRoll, matchedCameraRollCutFrames, matchedCameraRollDurationFrames, matchedCameraRollPhotoCount } from '../camera-roll-pace';
import type { Beat } from './batch-motion';

const TOTAL = 302;
const INTRO = 104;
const CUTS = [3.446, 3.913, 4.379, 4.846, 5.313, 5.779, 6.246, 6.713, 7.179, 7.646, 8.113, 8.579, 9.046, 9.546];
const W = STAGE.width;
const H = STAGE.height;
const plans = new WeakMap<Scene, ReturnType<typeof planBeats>>();
type MatchedPlan = { beats: Beat[]; total: number; used: number; clipped: boolean };
const matchedPlans = new WeakMap<Scene, MatchedPlan>();

function matchedPlan(scene: Scene): MatchedPlan {
  const cached = matchedPlans.get(scene);
  if (cached) return cached;
  const pace = scene.adjustment?.cameraPace === 2 ? 2 : 4;
  const limit = matchedCameraRollPhotoCount(scene.photos.length, pace);
  if (!limit) return { beats: [], total: 0, used: 0, clipped: false };
  if (!scene.photos.slice(0, limit).some(photo => photo.samples !== undefined)) {
    const total = matchedCameraRollDurationFrames(limit, pace);
    const cuts = matchedCameraRollCutFrames(limit, pace).map(frame => frame / FPS);
    const beats = planBeats(total, CAMERA_ROLL_DOWNBEAT_FRAME, cuts, limit);
    const value = { beats, total, used: limit, clipped: false };
    matchedPlans.set(scene, value);
    return value;
  }
  const step = pace * 60 / 116 * FPS;
  const gridFrame = (beat: number) => Math.round(3.73 * FPS + beat * step);
  const mediaFrames = (index: number) => {
    const photo = scene.photos[index]!;
    if (photo.samples === undefined) return 0;
    const seconds = Number.isFinite(photo.videoSeconds) && photo.videoSeconds! > 0
      ? photo.videoSeconds! : photo.samples / FPS;
    return Math.max(1, Math.ceil(seconds * FPS));
  };
  let beat = Math.max(0, Math.ceil((mediaFrames(0) - CAMERA_ROLL_DOWNBEAT_FRAME) / step - 1e-9));
  const firstGridEnd = gridFrame(beat);
  let firstEnd = Math.min(60 * FPS, firstGridEnd);
  let used = 1;
  let clipped = mediaFrames(0) > firstEnd;
  const beats: Beat[] = [{ start: 0, end: Math.max(1, firstEnd), photo: 0 }];
  for (let index = 1; index < limit; index++) {
    const start = gridFrame(beat);
    if (start >= 60 * FPS) break;
    const duration = mediaFrames(index);
    const heldBeats = duration ? Math.max(1, Math.ceil(duration / step - 1e-9)) : 1;
    const gridEnd = gridFrame(beat + heldBeats);
    const end = Math.min(60 * FPS, gridEnd);
    if (end <= start) break;
    beats.push({ start, end, photo: index });
    used++;
    if (end < gridEnd) {
      clipped = duration > end - start;
      break;
    }
    beat += heldBeats;
    if (end >= 60 * FPS) break;
  }
  const value = { beats, total: beats.at(-1)?.end ?? 0, used, clipped };
  matchedPlans.set(scene, value);
  return value;
}
const plan = (scene: Scene) => {
  let result = plans.get(scene);
  if (!result) {
    if (isMatchedCameraRoll(scene.adjustment)) {
      result = matchedPlan(scene).beats;
    } else {
      result = planBeats(TOTAL, INTRO, CUTS, scene.photos.length);
    }
    plans.set(scene, result);
  }
  return result;
};

function motionSample(photo: Scene['photos'][number], beat: Beat, frame: number) {
  if (photo.samples === undefined) return undefined;
  const seconds = Number.isFinite(photo.videoSeconds) && photo.videoSeconds! > 0
    ? photo.videoSeconds! : photo.samples / FPS;
  const elapsed = Math.max(0, (frame - beat.start) / FPS);
  return Math.min(photo.samples - 1, Math.max(0, Math.floor(elapsed / seconds * photo.samples)));
}

function paintMatchedVideoBeat(ctx: Ctx2D, scene: Scene, beats: readonly Beat[], frame: number,
  imageFor: (photo: Scene['photos'][number], sample?: number) => CanvasImageSource) {
  const { beat, previous } = beatAt(beats, frame);
  const photo = scene.photos[beat.photo]!;
  const sample = motionSample(photo, beat, frame);
  const progress = Math.max(0, Math.min(1, (frame - beat.start) / Math.max(1, beat.end - beat.start - 1)));
  if (previous && frame - beat.start < 4) {
    const old = scene.photos[previous.photo]!;
    ctx.save();
    coverPhoto(ctx, imageFor(old, motionSample(old, previous, previous.end - 1)), old, 0, 0, W, H, 1.025);
    ctx.globalAlpha *= ease.smooth((frame - beat.start) / 4);
    const dx = Math.sin(progress * Math.PI) * 0.014 * W;
    coverPhoto(ctx, imageFor(photo, sample), photo, dx, 0, W, H, 1.035 + 0.035 * progress);
    ctx.restore();
    return;
  }
  const direction = beat.photo % 2 === 0 ? 1 : -1;
  const dx = direction * (progress - 0.5) * 0.014 * W;
  const dy = Math.sin(progress * Math.PI) * (beat.photo % 3 - 1) * H * 0.012;
  ctx.save();
  ctx.translate(dx, dy);
  coverPhoto(ctx, imageFor(photo, sample), photo, -12, -12, W + 24, H + 24,
    1.035 + 0.04 * ease.inOutCubic(progress));
  ctx.restore();
}

function drawCameraRoll(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  const matchedMinute = isMatchedCameraRoll(scene.adjustment);
  const beats = plan(scene);
  const intro = matchedMinute ? beats[0]?.end ?? CAMERA_ROLL_DOWNBEAT_FRAME : INTRO;
  const total = matchedMinute ? matchedPlan(scene).total : TOTAL;
  if (!scene.photos.length) return;
  const active = beatAt(beats, frame);
  if (matchedMinute && scene.photos.some(photo => photo.samples !== undefined)) {
    paintMatchedVideoBeat(ctx, scene, beats, frame, (photo, sample) => get(photo.id, 'L', sample));
  } else {
    paintBeat(ctx, scene, beats, frame, (photo, sample) => get(photo.id, 'L', sample), W, H, { crossfade: 4, zoom: 1.035, pan: 0.014 });
  }

  // A clean camera-roll status strip keeps the footage open while identifying this selected edit.
  const show = ease.smooth((frame - intro + 8) / 18) * (1 - ease.smooth((frame - total + 26) / 22));
  if (show > 0.01 && frame < total - 8) {
    ctx.save();
    ctx.globalAlpha *= show * 0.76;
    rounded(ctx, 34, 52, W - 68, 78, 32, '#090b10b8');
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(76, 91, 10, 0, Math.PI * 2);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(83, 99); ctx.lineTo(92, 108); ctx.stroke();
    fitText(ctx, scene.title, 112, 80, { size: 26, family: 'Arial, sans-serif', color: '#fff', maxWidth: W - 175, weight: 700, align: 'left' });
    fitText(ctx, `${active.index + 1} / ${beats.length}${scene.subtitle ? `  ·  ${scene.subtitle}` : ''}`, 112, 108,
      { size: 15, family: scene.fontStack, color: '#f1f1f2', maxWidth: W - 175, weight: 500, align: 'left' });
    ctx.restore();
  }

  // An uninterrupted first shot opens into a light editorial transition before the quick reel.
  if (frame >= intro - 4 && frame < intro + 8) {
    const a = Math.sin(Math.PI * (frame - (intro - 4)) / 12) * 0.22;
    ctx.fillStyle = `rgba(255,244,226,${a})`;
    ctx.fillRect(0, 0, W, H);
  }
}

export const template: Template = {
  id: 'camera-roll', soundtrack: 'camera-roll', stage: { width: W, height: H },
  frames: () => TOTAL, durationFor: () => TOTAL / FPS,
  assetsAt(frame, scene): AssetReq[] {
    const beats = plan(scene);
    if (isMatchedCameraRoll(scene.adjustment) && scene.photos.some(photo => photo.samples !== undefined)) {
      const { beat, previous } = beatAt(beats, frame);
      const photo = scene.photos[beat.photo]!;
      const requests: AssetReq[] = [{ id: photo.id, tier: 'L', sample: motionSample(photo, beat, frame) }];
      if (previous && frame - beat.start < 4) {
        const old = scene.photos[previous.photo]!;
        requests.push({ id: old.id, tier: 'L', sample: motionSample(old, previous, previous.end - 1) });
      }
      return requests;
    }
    return beatAssets(scene, beats, frame, 4);
  },
  draw: drawCameraRoll,
};

/** Matched Past Lives cadence with shot holds based on uploaded clip durations. */
export function cameraRollOnBeat(base: Template, scene: Scene): Template {
  const schedule = matchedPlan(scene);
  return {
    ...base,
    paced: { used: schedule.used, clipped: schedule.clipped },
    frames: () => schedule.total,
    durationFor: () => schedule.total / FPS,
  };
}
