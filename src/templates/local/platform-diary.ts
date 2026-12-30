import { ease, FPS } from '../../core/timeline';
import type { AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';

const W = 1080;
const H = 1920;
const APERTURE_H = W * 3 / 4;
const APERTURE_Y = (H - APERTURE_H) / 2;
const TOTAL = 624;

// Hard cuts measured from the 24 fps reference, converted to this 30 fps stage.
const BOUNDARIES = [
  0, 141, 170, 184, 199, 211, 225, 239, 251, 265, 280, 293, 305, 320, 333,
  345, 359, 374, 386, 401, 414, 428, 441, 458, 469, 483, 499, 520, 538, TOTAL,
] as const;

export const slots = BOUNDARIES.length - 1;
/** Rapid-cut cadence, used only when extra photos extend past the authored montage. */
export const step = 13.6;

// Lock all rows to one scroll, independent of caption length.
const scrollY = (frame: number) => APERTURE_Y + APERTURE_H * (1.075 - frame * 0.0966667 / FPS);
const inView = (y: number) => y >= APERTURE_Y - 42 && y <= APERTURE_Y + APERTURE_H + 42;
const CREDIT_ROWS = [
  ['OPEN ROADS', 'QUIET STREETS'],
  ['WIDE HORIZONS', 'SMALL MOMENTS'],
  ['CITY LIGHTS', 'MORNING MILES'],
  ['MAPS & MILESTONES', 'PLACES TO PAUSE'],
  ['NEW DIRECTIONS', 'FAMILIAR PATHS'],
  ['WINDOW SEATS', 'LATE TRAINS'],
  ['THE LONG WAY', 'ANOTHER CHAPTER'],
  ['ONE MORE PAGE', 'ALWAYS IN MOTION'],
] as const;

function slotAt(frame: number) {
  const boundary = BOUNDARIES.findIndex((end, index) => index > 0 && frame < end);
  return boundary < 0 ? slots - 1 : boundary - 1;
}

function videoSample(photo: ScenePhoto, start: number, frame: number) {
  if (!photo.samples || photo.samples <= 0) return undefined;
  const seconds = photo.videoSeconds && photo.videoSeconds > 0
    ? photo.videoSeconds
    : photo.samples / FPS;
  const elapsed = Math.max(0, (frame - start) / FPS);
  return Math.min(photo.samples - 1, Math.floor(elapsed / seconds * photo.samples));
}

function requestFor(photo: ScenePhoto, start: number, frame: number): AssetReq {
  const sample = videoSample(photo, start, frame);
  return { id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) };
}

function drawYearMark(ctx: Ctx2D, scene: Scene, frame: number) {
  const year = scene.title.trim() || '2026';
  // Starts just below the 4:3 picture, then crosses to the top over ten and a half seconds.
  const y = scrollY(frame);
  if (!inView(y)) return;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.54)';
  ctx.shadowOffsetY = 2;
  const serif = 'Georgia, "Times New Roman", serif';
  fitText(ctx, 'YEAR', W * 0.34, y, {
    size: 38, family: serif, color: 'rgba(255,255,255,.94)', maxWidth: W * 0.18, weight: 400,
  });
  fitText(ctx, 'RECAP', W * 0.66, y, {
    size: 38, family: serif, color: 'rgba(255,255,255,.94)', maxWidth: W * 0.2, weight: 400,
  });
  if (/^\d{4}$/u.test(year)) {
    fitText(ctx, year.slice(0, 2), W / 2, y - 20, {
      size: 48, family: serif, color: '#d52c3c', maxWidth: W * 0.2, weight: 600,
    });
    fitText(ctx, year.slice(2), W / 2, y + 21, {
      size: 48, family: serif, color: '#d52c3c', maxWidth: W * 0.2, weight: 600,
    });
  } else {
    fitText(ctx, year, W / 2, y, {
      size: 42, family: serif, color: '#d52c3c', maxWidth: W * 0.24, weight: 600,
    });
  }
  ctx.restore();
}

function subtitleLines(value: string) {
  const words = value.trim().split(/\s+/u).filter(Boolean);
  if (words.length < 3) return words;
  const lineCount = words.length >= 6 ? 3 : 2;
  const lines: string[] = [];
  let offset = 0;
  for (let line = 0; line < lineCount; line++) {
    const remainingLines = lineCount - line;
    const count = Math.ceil((words.length - offset) / remainingLines);
    lines.push(words.slice(offset, offset + count).join(' '));
    offset += count;
  }
  return lines;
}

function drawCredits(ctx: Ctx2D, scene: Scene, frame: number) {
  const lines = subtitleLines(scene.subtitle);
  const firstLineY = scrollY(frame) + 162;
  const lineGap = 34;
  const columnStartY = firstLineY + 188;
  const rowGap = 65;

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.7)';
  ctx.shadowOffsetY = 1.5;
  const serif = 'Georgia, "Times New Roman", serif';
  lines.forEach((line, index) => {
    if (!inView(firstLineY + index * lineGap)) return;
    fitText(ctx, line, W / 2, firstLineY + index * lineGap, {
      size: 25, family: serif, color: 'rgba(255,255,255,.96)', maxWidth: W * 0.84, weight: 400,
    });
  });

  CREDIT_ROWS.forEach(([left, right], index) => {
    const y = columnStartY + index * rowGap;
    if (!inView(y)) return;
    fitText(ctx, left, W * 0.34, y, {
      size: 17, family: serif, color: 'rgba(255,255,255,.86)', maxWidth: W * 0.3, weight: 400,
    });
    fitText(ctx, right, W * 0.66, y, {
      size: 17, family: serif, color: 'rgba(255,255,255,.86)', maxWidth: W * 0.3, weight: 400,
    });
    fitText(ctx, '·', W / 2, y, {
      size: 18, family: serif, color: 'rgba(255,255,255,.72)', maxWidth: 28, weight: 400,
    });
  });

  const thanksY = columnStartY + CREDIT_ROWS.length * rowGap + 235;
  if (inView(thanksY)) fitText(ctx, 'THANK YOU FOR WATCHING', W / 2, thanksY, {
    size: 25, family: serif, color: 'rgba(255,255,255,.96)', maxWidth: W * 0.76, weight: 400,
  });
  ctx.restore();
}

function drawAperture(ctx: Ctx2D, photo: ScenePhoto, frame: number, start: number, end: number,
  get: Parameters<Template['draw']>[3]) {
  const progress = Math.max(0, Math.min(1, (frame - start) / Math.max(1, end - start - 1)));
  const sample = videoSample(photo, start, frame);
  const zoom = photo.samples ? 1 : 1.012 + 0.018 * ease.inOutCubic(progress);
  coverPhoto(ctx, get(photo.id, 'L', sample), photo, 0, APERTURE_Y, W, APERTURE_H, zoom);
}

function clipAperture(ctx: Ctx2D) {
  ctx.beginPath();
  ctx.rect(0, APERTURE_Y, W, APERTURE_H);
  ctx.clip();
}

export const template: Template = {
  id: 'platform-diary',
  soundtrack: 'platform-diary',
  stage: { width: W, height: H },
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  partialFrames(count) {
    if (count >= slots) return undefined;
    return BOUNDARIES[Math.max(0, Math.floor(count))] ?? 0;
  },
  assetsAt(frame, scene) {
    const slot = slotAt(frame);
    const photo = scene.photos[slot];
    if (!photo) return [];
    return [requestFor(photo, BOUNDARIES[slot]!, frame)];
  },
  draw(ctx, frame, scene, get) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    const slot = slotAt(frame);
    const photo = scene.photos[slot];
    if (!photo) return;

    ctx.save();
    clipAperture(ctx);
    drawAperture(ctx, photo, frame, BOUNDARIES[slot]!, BOUNDARIES[slot + 1]!, get);
    drawYearMark(ctx, scene, frame);
    drawCredits(ctx, scene, frame);
    ctx.restore();
  },
};
