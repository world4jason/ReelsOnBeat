import { ease, FPS } from '../core/timeline';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type ScenePhoto, STAGE, type Template } from './contract';
import { coverPhoto, fitText, measure } from './shared/draw';
import { sampleAtVideoFrame, videoDurationSeconds } from './shared/video-timing';

// A year begins in the dark, cuts to "but...", then becomes a fast travel reel.
const TOTAL = 1066;
const INTRO_END = 110;
const MONTAGE_START = 162;
const COUNT_END = 1055;
const FADE_START = 1060;
const BEAT_START_SECONDS = 5.36;
const BEAT_SECONDS = 60 / 134;
const MAX_BEAT_FRAMES = 60 * FPS;
const BEAT_FADE_FRAMES = 5;
// The source cuts after the title card, measured from the supplied CapCut video.
// Each is translated from the reference's 5.380 s montage start to our 30 fps stage.
const REFERENCE_CUTS = [
  5.914, 6.347, 6.780, 7.247, 7.680, 8.114, 8.580, 9.014, 9.514, 9.947,
  10.380, 10.814, 11.280, 11.714, 12.180, 12.614, 13.080, 13.514, 13.980, 14.414,
  15.314, 15.747, 16.647, 17.080, 17.547, 17.980, 18.447, 18.880, 19.347, 19.747,
  20.247, 20.680, 21.114, 21.580, 22.014, 22.480, 22.914, 23.347, 23.814, 24.280,
  24.714, 25.180, 25.614, 26.080, 26.514, 26.947, 27.414, 29.647, 30.114, 30.547,
  30.980, 31.414, 31.880, 32.314, 32.814, 33.214, 33.680, 34.114, 34.547,
];
const { width, height } = STAGE;

type Shot = { start: number; end: number; index: number };
type Plan = Shot[];
const plans = new WeakMap<Scene, Plan>();

function sourceStarts() {
  // The reference cut timestamps drift a little behind the 134 BPM soundtrack.
  // Keep the opening frame fixed, then place each later photo cut on the nearest
  // whole beat so both the original and extended paths share the same cadence.
  const beatFrameAt = (time: number) => {
    const beat = Math.max(1, Math.round((time - BEAT_START_SECONDS) / BEAT_SECONDS));
    return Math.round((BEAT_START_SECONDS + beat * BEAT_SECONDS) * FPS);
  };
  return [MONTAGE_START, ...REFERENCE_CUTS.map(beatFrameAt)];
}

const shortPlans = new WeakMap<readonly ScenePhoto[], CallingBeatPlan>();

function shortOriginalPlan(photos: readonly ScenePhoto[]): CallingBeatPlan {
  const existing = shortPlans.get(photos);
  if (existing) return existing;
  const starts = sourceStarts();
  const count = Math.max(0, Math.min(photos.length - 1, starts.length - 1));
  const shots = Array.from({ length: count }, (_, index) => ({
    start: starts[index]!,
    end: starts[index + 1]!,
    index: index + 1,
  }));
  const plan = {
    total: count > 0 ? starts[count]! : MONTAGE_START,
    shots,
    used: Math.min(photos.length, count + Number(photos.length > 0)),
    clipped: false,
  };
  shortPlans.set(photos, plan);
  return plan;
}

const shortOriginalTotal = (count: number) => {
  if (count < 1 || count >= ORIGINAL_ITEMS) return TOTAL;
  const starts = sourceStarts();
  return starts[Math.max(0, Math.min(count - 1, starts.length - 1))]!;
};

function shotPlan(scene: Scene): Plan {
  let plan = plans.get(scene);
  if (plan) return plan;
  const n = Math.max(1, scene.photos.length);
  const starts = sourceStarts();
  const shots = starts.map((start, shotIndex) => ({
    start,
    end: starts[shotIndex + 1] ?? TOTAL,
    // Keep the opener's hero image out of the first montage beat.
    index: (shotIndex + 1) % n,
  }));
  plans.set(scene, shots);
  return shots;
}

function activeShot(frame: number, scene: Scene) {
  const plan = shotPlan(scene);
  return plan.find((shot) => frame >= shot.start && frame < shot.end) ?? plan[plan.length - 1]!;
}

function sampleAt(photo: ScenePhoto, shot: Shot, frame: number) {
  if (!photo.samples) return undefined;
  const progress = Math.max(0, Math.min(0.999999, (frame - shot.start) / (shot.end - shot.start)));
  return Math.floor(progress * photo.samples);
}

function requestsFor(frame: number, scene: Scene, plan?: CallingBeatPlan): AssetReq[] {
  const montageStart = plan?.shots[0]?.start ?? MONTAGE_START;
  if (frame < montageStart || (plan !== undefined && plan.shots.length === 0)) {
    const photo = scene.photos[0]!;
    const sample = photo.samples ? Math.floor(Math.max(0, frame) / INTRO_END * photo.samples) % photo.samples : undefined;
    return [{ id: photo.id, tier: 'L', sample }];
  }
  const shot = plan ? activeBeatShot(plan, frame) : activeShot(frame, scene);
  const current = scene.photos[shot.index] ?? scene.photos[0]!;
  const sample = plan ? beatSample(current, shot, frame) : sampleAt(current, shot, frame);
  return [{ id: current.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
}

function drawIntro(ctx: Ctx2D, frame: number, scene: Scene, assets: AssetLookup, posterOnly = false) {
  const photo = scene.photos[0]!;
  const videoSeconds = (photo as ScenePhoto & { videoSeconds?: number }).videoSeconds;
  const isVideo = Number.isFinite(videoSeconds) && (videoSeconds ?? 0) > 0;
  const sample = posterOnly && isVideo
    ? 0
    : photo.samples ? Math.floor(Math.max(0, frame) / INTRO_END * photo.samples) % photo.samples : undefined;
  const image = assets(photo.id, 'L', sample);
  coverPhoto(ctx, image, photo, 0, 0, width, height, 1.03 + 0.08 * (frame / INTRO_END));

  const shade = ctx.createLinearGradient(0, 0, width * 0.8, height);
  shade.addColorStop(0, 'rgba(4, 8, 19, .53)');
  shade.addColorStop(0.5, 'rgba(6, 11, 20, .39)');
  shade.addColorStop(1, 'rgba(2, 5, 12, .77)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);

  const from = scene.title;
  const to = /^\d{4}$/.test(from) ? String(Number(from) + 1) : from;
  let shared = 0;
  while (shared < from.length && from[shared] === to[shared]) shared++;
  const roll = ease.smooth((frame - 30) / 48);
  const baseline = height * 0.346;
  ctx.save();
  ctx.shadowColor = '#0004';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#ffd30a';
  ctx.font = '900 244px "Arial Black", Arial, ' + scene.fontStack;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const prefix = from.slice(0, shared);
  const cell = measure(ctx, prefix).width;
  const fullWidth = Math.max(measure(ctx, from).width, measure(ctx, to).width);
  const scale = Math.min(1, (from === to ? 785 : 600) / Math.max(1, fullWidth));
  const left = (width - fullWidth * scale) / 2;
  ctx.save();
  ctx.translate(left, baseline);
  ctx.scale(scale, 1);
  ctx.fillText(prefix, 0, 0);
  ctx.beginPath();
  ctx.rect(cell - 3, -184, fullWidth - cell + 12, 194);
  ctx.clip();
  if (roll < 1) ctx.fillText(from.slice(shared), cell, -197 * roll);
  ctx.fillText(to.slice(shared), cell, 197 * (1 - roll));
  ctx.restore();
  ctx.shadowBlur = 0;
  fitText(ctx, scene.subtitle || 'IS CALLING...', left, baseline + 48, {
    size: 44, family: 'Arial, Helvetica, sans-serif', color: '#fff7dc', maxWidth: 620, weight: 600, align: 'left',
  });
  ctx.restore();

  // A narrow, soft flare adds the warm travel-film treatment from the reference.
  const flareAt = (frame - 68) / 38;
  if (flareAt > 0 && flareAt < 1) {
    const glow = ctx.createRadialGradient(width * (0.72 - flareAt * 0.38), height * 0.48, 8, width * (0.72 - flareAt * 0.38), height * 0.48, 520);
    glow.addColorStop(0, `rgba(255,171,72,${0.24 * Math.sin(Math.PI * flareAt)})`);
    glow.addColorStop(1, 'rgba(255,171,72,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }
}

function drawBut(ctx: Ctx2D, frame: number) {
  const leak = frame >= 156;
  if (!leak) {
    ctx.fillStyle = '#050506';
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);
    ctx.globalAlpha = ease.smooth((frame - 156) / 5);
    ctx.fillStyle = '#bd481b';
    ctx.fillRect(0, 0, width, height);
    const glow = ctx.createRadialGradient(width * 0.76, height * 0.24, 10, width * 0.76, height * 0.24, height * 0.82);
    glow.addColorStop(0, '#ff941e');
    glow.addColorStop(0.45, '#e45b16');
    glow.addColorStop(1, '#a42b14');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.globalAlpha = leak ? 1 - ease.smooth((frame - 160) / 3) : 1;
  fitText(ctx, 'but..', width / 2, height * 0.5, {
    size: 81, family: 'Georgia, serif', color: '#fff7ef', maxWidth: 720, weight: 400,
  });
  ctx.globalAlpha = 1;
}

function drawMovingPhoto(ctx: Ctx2D, shot: Shot, photo: ScenePhoto, image: CanvasImageSource, frame: number, opacity = 1) {
  const duration = shot.end - shot.start;
  const local = Math.max(0, Math.min(1, (frame - shot.start) / duration));
  const direction = shot.index % 2 === 0 ? 1 : -1;
  const x = direction * (local - 0.5) * width * 0.035;
  const y = (shot.index % 3 - 1) * (local - 0.5) * height * 0.025;
  const zoom = 1.035 + 0.11 * ease.inOutCubic(local);
  ctx.save();
  ctx.globalAlpha *= opacity;
  ctx.translate(x, y);
  coverPhoto(ctx, image, photo, -width * 0.07, -height * 0.07, width * 1.14, height * 1.14, zoom);
  ctx.restore();
}

function drawCounter(ctx: Ctx2D, day: number) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = 15;
  ctx.font = '700 43px Arial, sans-serif';
  ctx.fillText(`${day} / 365`, width / 2, height * 0.497);
  ctx.restore();
}

function drawMontage(ctx: Ctx2D, frame: number, scene: Scene, assets: AssetLookup, timedPlan?: CallingBeatPlan) {
  const shot = timedPlan ? activeBeatShot(timedPlan, frame) : activeShot(frame, scene);
  const photo = scene.photos[shot.index] ?? scene.photos[0]!;
  const sample = timedPlan ? beatSample(photo, shot, frame) : sampleAt(photo, shot, frame);
  const image = assets(photo.id, 'L', sample);
  drawMovingPhoto(ctx, shot, photo, image, frame);

  const grade = ctx.createLinearGradient(0, 0, width * 0.25, height);
  grade.addColorStop(0, 'rgba(11,15,20,.14)');
  grade.addColorStop(0.55, 'rgba(12,17,22,.08)');
  grade.addColorStop(1, 'rgba(7,10,15,.3)');
  ctx.fillStyle = grade;
  ctx.fillRect(0, 0, width, height);

  const montageStart = timedPlan?.shots[0]?.start ?? MONTAGE_START;
  if (frame < montageStart + 10) {
    ctx.fillStyle = 'rgba(255,174,106,' + (0.68 * (1 - (frame - montageStart) / 10)) + ')';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.shadowColor = '#0009';
  ctx.shadowBlur = 7;
  const titleY = height * 0.465;
  fitText(ctx, `THANK YOU ${scene.title}`, width / 2, titleY, {
    size: 25, family: 'Arial, ' + scene.fontStack, color: '#f7d049', maxWidth: 760, weight: 700,
  });
  const countEnd = timedPlan ? Math.max(montageStart + 1, timedPlan.total - BEAT_FADE_FRAMES) : COUNT_END;
  const progress = Math.max(0, Math.min(1, (frame - montageStart) / (countEnd - montageStart)));
  drawCounter(ctx, Math.round(365 * progress));
  ctx.shadowBlur = 0;
}

export const calling: Template = {
  id: 'calling',
  soundtrack: 'calling',
  frames: (count) => shortOriginalTotal(count),
  durationFor: (count) => shortOriginalTotal(count) / FPS,
  assetsAt(frame, scene) {
    const plan = scene.photos.length < ORIGINAL_ITEMS ? shortOriginalPlan(scene.photos) : undefined;
    return requestsFor(frame, scene, plan);
  },
  draw(ctx, frame, scene, assets) {
    const shortPlan = scene.photos.length > 0 && scene.photos.length < ORIGINAL_ITEMS
      ? shortOriginalPlan(scene.photos)
      : undefined;
    if (frame < INTRO_END) {
      drawIntro(ctx, frame, scene, assets);
    } else if (frame < MONTAGE_START) {
      drawBut(ctx, frame);
    } else {
      drawMontage(ctx, frame, scene, assets, shortPlan);
    }
    const fadeStart = shortPlan ? shortPlan.total - BEAT_FADE_FRAMES : FADE_START;
    const fadeEnd = shortPlan ? shortPlan.total - 1 : TOTAL - 1;
    if (frame >= fadeStart) {
      const fade = ease.smooth((frame - fadeStart) / Math.max(1, fadeEnd - fadeStart));
      ctx.fillStyle = `rgba(0,0,0,${fade})`;
      ctx.fillRect(0, 0, width, height);
    }
  },
};

export type CallingBeatShot = { start: number; end: number; index: number; sampling?: 'slot' | 'source' };
export type CallingBeatPlan = {
  total: number; shots: CallingBeatShot[]; used: number; clipped: boolean; replayOpeningVideo?: boolean; holdFinalShot?: boolean;
};

// The original includes a held title shot and several multi-beat cuts.
// Keep those cuts, then continue at one beat per additional still.
const ORIGINAL_ITEMS = REFERENCE_CUTS.length + 2;
const extensionBoundary = (beats: number) => TOTAL + Math.round(beats * BEAT_SECONDS * FPS);

export function callingPhotoCapacity() {
  let beats = 0;
  while (extensionBoundary(beats + 1) <= MAX_BEAT_FRAMES) beats++;
  return ORIGINAL_ITEMS + beats;
}

export function callingExtended(scene: Scene): Template {
  const shots: CallingBeatShot[] = shotPlan(scene).map(shot => ({ ...shot, sampling: 'slot' }));
  let beats = 0;
  let clipped = false;
  for (let index = ORIGINAL_ITEMS; index < scene.photos.length; index++) {
    const start = extensionBoundary(beats);
    if (extensionBoundary(beats + 1) > MAX_BEAT_FRAMES) break;
    beats += Math.max(1, Math.ceil(clipDuration(scene.photos[index]!) / BEAT_SECONDS - 1e-7));
    const end = Math.min(MAX_BEAT_FRAMES, extensionBoundary(beats));
    clipped = end < extensionBoundary(beats);
    shots.push({ start, end, index, sampling: 'source' });
  }
  const holdFinalShot = scene.photos.length >= callingPhotoCapacity();
  if (holdFinalShot && shots.length) shots.at(-1)!.end = MAX_BEAT_FRAMES;
  return callingOnBeat(scene.photos, {
    shots, used: shots.length + 1, total: holdFinalShot ? MAX_BEAT_FRAMES : shots.at(-1)!.end,
    clipped, replayOpeningVideo: false, holdFinalShot,
  });
}

function clipDuration(photo: ScenePhoto) {
  return videoDurationSeconds(photo);
}

/** A short fixed opening, followed by one ordered item per musical beat. */
export function callingBeatPlan(photos: readonly ScenePhoto[]): CallingBeatPlan {
  const firstBeat = Math.round(BEAT_START_SECONDS * FPS);
  const beatFrames = BEAT_SECONDS * FPS;
  const includesOpeningVideo = photos.length > 0 && clipDuration(photos[0]!) > 0;
  const indices = photos.length
    ? includesOpeningVideo
      ? Array.from({ length: photos.length }, (_, index) => index)
      : Array.from({ length: Math.max(0, photos.length - 1) }, (_, index) => index + 1)
    : [];
  const shots: CallingBeatShot[] = [];
  let beat = 0;
  let clipped = false;
  for (const index of indices) {
    const seconds = clipDuration(photos[index]!);
    const start = Math.round(firstBeat + beat * beatFrames);
    if (start >= MAX_BEAT_FRAMES) break;
    const beatCount = seconds > 0 ? Math.max(1, Math.ceil(seconds * FPS / beatFrames - 1e-7)) : 1;
    const requestedEnd = Math.round(firstBeat + (beat + beatCount) * beatFrames);
    const end = Math.min(MAX_BEAT_FRAMES, requestedEnd);
    shots.push({ start, end, index, sampling: 'source' });
    if (end < requestedEnd) clipped = true;
    beat += beatCount;
  }
  const firstBeatOrFade = firstBeat + BEAT_FADE_FRAMES;
  const total = Math.min(MAX_BEAT_FRAMES, Math.max(firstBeatOrFade, shots.at(-1)?.end ?? firstBeatOrFade));
  return {
    total, shots, used: Math.min(photos.length, shots.length + (includesOpeningVideo ? 0 : photos.length ? 1 : 0)),
    clipped, replayOpeningVideo: includesOpeningVideo,
  };
}

function activeBeatShot(plan: CallingBeatPlan, frame: number) {
  let low = 0;
  let high = plan.shots.length - 1;
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (plan.shots[middle]!.start <= frame) low = middle;
    else high = middle - 1;
  }
  return plan.shots[low]!;
}

function beatSample(photo: ScenePhoto, shot: CallingBeatShot, frame: number) {
  if (!photo.samples) return undefined;
  if (shot.sampling === 'slot') return sampleAt(photo, shot, frame);
  return sampleAtVideoFrame(photo, frame - shot.start);
}

/** Build the matched, media-length-driven version for the current ordered items. */
export function callingOnBeat(photos: readonly ScenePhoto[], plan = callingBeatPlan(photos)): Template {
  return {
    ...calling,
    paced: { used: plan.used, clipped: plan.clipped },
    frames: () => plan.total,
    durationFor: () => plan.total / FPS,
    assetsAt(frame, scene) {
      if (!scene.photos.length) return [];
      const montageStart = plan.shots[0]?.start ?? Math.round(BEAT_START_SECONDS * FPS);
      if (frame < montageStart || !plan.shots.length) {
        const photo = scene.photos[0]!;
        const sample = plan.replayOpeningVideo && clipDuration(photo) > 0
          ? 0
          : photo.samples ? Math.floor(Math.max(0, frame) / INTRO_END * photo.samples) % photo.samples : undefined;
        return [{ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
      }
      const shot = activeBeatShot(plan, frame);
      const photo = scene.photos[shot.index] ?? scene.photos[0]!;
      const sample = beatSample(photo, shot, frame);
      return [{ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
    },
    draw(ctx, frame, scene, assets) {
      if (!scene.photos.length) return;
      const montageStart = plan.shots[0]?.start ?? Math.round(BEAT_START_SECONDS * FPS);
      if (frame < INTRO_END) {
        const firstPhoto = photos[0] ?? scene.photos[0]!;
        drawIntro(ctx, frame, scene, assets, plan.replayOpeningVideo === true && clipDuration(firstPhoto) > 0);
      } else if (frame < montageStart) {
        drawBut(ctx, frame);
      } else if (plan.shots.length) {
        drawMontage(ctx, frame, scene, assets, plan);
      }
      if (!plan.holdFinalShot && frame >= plan.total - BEAT_FADE_FRAMES) {
        const fade = Math.max(0, Math.min(1, (frame - (plan.total - BEAT_FADE_FRAMES)) / (BEAT_FADE_FRAMES - 1)));
        ctx.fillStyle = 'rgba(0,0,0,' + fade + ')';
        ctx.fillRect(0, 0, width, height);
      }
    },
  };
}
