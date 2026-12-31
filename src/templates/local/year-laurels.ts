import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, fitText, SERIF_FONT } from '../shared/draw';
import { sampleAtVideoFrame } from '../shared/video-timing';
import { drawOpening, OPEN_START, openingHalfWidth, rollOffset, TITLE_Y, trackedLine } from './year-laurels-opening';
import { closingLevels, creditsLevel, drawLaurel } from './year-laurels-wreath';

const W = 1280;
const H = 720;
const TOTAL = Math.round((878 / 24) * FPS);
const FADE_START = 36 * FPS;
const RED = '#df1024';
const WHITE = 'rgba(255,255,255,.94)';
const SANS = 'Arial, sans-serif';
const CREAM = '#ece8df';

// The source analysis found 40 scene changes. A close review of the ending
// found one more visual cut at 33.208s, between the hillside and harbor shots.
const CUT_SECONDS = [
  3, 4.083, 5.167, 6.25, 7.333, 8.458, 9.542, 10.625, 11.708, 12.792, 13.917, 14.958,
  16.083, 16.875, 17.292, 17.583, 17.833, 17.958, 18.417, 18.667, 19.083, 19.333,
  21, 21.542, 22.292, 22.875, 23.667, 24.5, 25.875, 26.667, 27.5, 28.042, 28.833,
  29.417, 29.667, 30.25, 31.042, 31.583, 31.875, 32.417, 33.208,
] as const;

// The title card is black until 1.5s; then the first replaceable photo opens
// from the centre and runs to the first cut at 3s. Every following shot consumes one photo exactly once.
const PHOTO_STARTS = [OPEN_START, ...CUT_SECONDS.map((second) => Math.round(second * FPS))];
const BOUNDARIES = [...PHOTO_STARTS, TOTAL];
export const slots = PHOTO_STARTS.length;
// Exported as an average for local-template tooling. The exact source cuts above drive playback.
export const step = (TOTAL - OPEN_START) / slots;

function slotAt(frame: number) {
  if (frame < OPEN_START || frame >= TOTAL) return -1;
  let low = 0;
  let high = PHOTO_STARTS.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (PHOTO_STARTS[middle]! <= frame) low = middle + 1;
    else high = middle;
  }
  return low - 1;
}

function sampleAt(photo: ScenePhoto, start: number, frame: number): number | undefined {
  return sampleAtVideoFrame(photo, frame - start);
}

function line(
  ctx: Ctx2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color = WHITE,
  weight = 400,
  maxWidth = W - 120,
  family = SANS,
) {
  fitText(ctx, value, x, y, { size, family, color, maxWidth, weight });
}

type Credit = readonly [label: string, value: string, x?: number, script?: boolean];
const LEFT = 320;
const RIGHT = 958;
const LOCATION = '';

// Rows in the order and columns of the reference. One pitch is one row of the roll.
const CREDIT_ROWS: readonly (readonly Credit[])[] = [
  [['DIRECTED BY', 'MY OWN EYES', LEFT], ['CINEMATOGRAPHY', 'EVERY STREET I WANDERED', RIGHT]],
  [['LOCATIONS', LOCATION]],
  [['LIGHTING', 'golden hour', W / 2, true]],
  [['COLOR', 'DAVINCI RESOLVE', LEFT], ['MUSIC', '’BOUT IT  —  JMSN', RIGHT]],
  [['WRITTEN BY', 'THE PEOPLE I MET ON THE WAY']],
  [['EDITED BY', 'THE MOMENTS THAT STAYED']],
  [['PRODUCED BY', 'ME']],
  [['SPONSORED BY', 'MY BANK ACCOUNT']],
  [['SPECIAL THANKS', 'everyone who watched', W / 2, true]],
  [['IN LOVING MEMORY OF', 'EVERY SHOT I MISSED']],
];

// Offsets below the centre of the year.
const STARRING_ROW = 262;
const FIRST_CREDIT_ROW = 416;
const CREDIT_ROW_STEP = 122;
const FIRST_AWARD_ROW = 1785;
const AWARD_ROW_STEP = 181;

const label = (ctx: Ctx2D, text: string, x: number, y: number) =>
  trackedLine(ctx, text, x, y, { size: 16, tracking: 8.5, color: RED, weight: 700 });
const value = (ctx: Ctx2D, text: string, x: number, y: number) =>
  trackedLine(ctx, text, x, y, { size: 26, tracking: 7.3, maxWidth: x === W / 2 ? W - 120 : 540 });

function rollingCredits(ctx: Ctx2D, frame: number, scene: Scene) {
  const opacity = creditsLevel(frame);
  if (frame < OPEN_START || opacity <= 0) return;
  const top = TITLE_Y - rollOffset(frame);
  const visible = (y: number, margin: number) => y > -margin && y < H + margin;
  ctx.save();
  ctx.globalAlpha *= opacity;
  const starring = top + STARRING_ROW;
  if (visible(starring, 80)) {
    label(ctx, 'STARRING', W / 2, starring);
    value(ctx, 'ME, THE PEOPLE I LOVE', W / 2, starring + 33);
    value(ctx, '& THE PEOPLE WHO LOVE ME', W / 2, starring + 60);
  }
  CREDIT_ROWS.forEach((row, index) => {
    const y = top + FIRST_CREDIT_ROW + index * CREDIT_ROW_STEP;
    if (!visible(y, 60)) return;
    for (const [name, text, x = W / 2, script] of row) {
      label(ctx, name, x, y);
      if (script) line(ctx, text, x, y + 32, 34, WHITE, 400, 900, SERIF_FONT);
      else value(ctx, text === LOCATION ? scene.subtitle.trim() || 'PLACES I REMEMBER' : text, x, y + 32);
    }
  });
  AWARDS.forEach((award, index) => {
    const y = top + FIRST_AWARD_ROW + Math.floor(index / 2) * AWARD_ROW_STEP;
    if (!visible(y, 90)) return;
    drawLaurel(ctx, award.x, y - 7, 0.377, 52, CREAM);
    trackedLine(ctx, award.first, award.x, y - 14, { size: 18, tracking: 4.6, maxWidth: 240 });
    trackedLine(ctx, award.second, award.x, y + 6, { size: 18, tracking: 4.6, maxWidth: 240 });
  });
  ctx.restore();
}

const AWARDS = [
  { x: 371, first: 'STILL CHASING', second: 'THE LIGHT' },
  { x: 909, first: 'STILL REFINING', second: 'MY GRADING' },
  { x: 371, first: 'FALLING HARDER', second: 'FOR THE CAMERA' },
  { x: 909, first: 'BEST NEW', second: 'FRIENDSHIP' },
  { x: 371, first: 'LONGEST WALK', second: 'FOR ONE SHOT' },
  { x: 909, first: 'CAPTURING THE', second: 'BEAUTY OF LIFE' },
] as const;

function closingCard(ctx: Ctx2D, frame: number, year: string) {
  const { wreath, thanks, next } = closingLevels(frame);
  if (wreath <= 0) return;
  const nextYear = /^\d{4}$/u.test(year) ? String(Number(year) + 1) : '2027';
  const card = (heading: string, value: string, alpha: number) => {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= alpha;
    trackedLine(ctx, heading, W / 2, 320, { size: 30, tracking: 20, color: CREAM, maxWidth: 400 });
    trackedLine(ctx, value, W / 2, 409, { size: 95, tracking: 2, color: CREAM, weight: 700, maxWidth: 380 });
    ctx.restore();
  };
  ctx.save();
  ctx.globalAlpha *= wreath;
  drawLaurel(ctx, W / 2, 377, 1, 0, CREAM);
  ctx.restore();
  card('THANK   YOU', year, thanks);
  card('SEE   YOU   IN', nextYear, next);
}

export const template: Template = {
  id: 'year-laurels',
  soundtrack: 'year-laurels',
  stage: { width: W, height: H },
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  partialFrames(count) {
    if (count >= slots) return undefined;
    if (count <= 0) return 0;
    return PHOTO_STARTS[count];
  },
  assetsAt(frame, scene): AssetReq[] {
    const index = slotAt(frame);
    const photo = index >= 0 ? scene.photos[index] : undefined;
    if (!photo) return [];
    const start = PHOTO_STARTS[index]!;
    const sample = sampleAt(photo, start, frame);
    return [{ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
  },
  draw(ctx, frame, scene, get: AssetLookup) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    const year = scene.title.trim() || '2026';
    const index = slotAt(frame);
    const photo = index >= 0 ? scene.photos[index] : undefined;
    if (photo && index >= 0) {
      const start = PHOTO_STARTS[index]!;
      const end = BOUNDARIES[index + 1]!;
      const progress = Math.max(0, Math.min(1, (frame - start) / Math.max(1, end - start - 1)));
      const zoom = photo.samples ? 1 : 1.025 + 0.035 * ease.inOutCubic(progress);
      const half = openingHalfWidth(frame);
      ctx.save();
      ctx.beginPath();
      ctx.rect(W / 2 - half, 0, half * 2, H);
      ctx.clip();
      coverPhoto(ctx, get(photo.id, 'L', sampleAt(photo, start, frame)), photo, 0, 0, W, H, zoom);
      ctx.fillStyle = 'rgba(5,8,13,.14)';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    drawOpening(ctx, frame, year);
    rollingCredits(ctx, frame, scene);
    closingCard(ctx, frame, year);
    if (frame >= FADE_START) {
      const alpha = ease.smooth((frame - FADE_START) / Math.max(1, TOTAL - FADE_START - 1));
      ctx.fillStyle = 'rgba(0,0,0,' + alpha + ')';
      ctx.fillRect(0, 0, W, H);
    }
  },
};
