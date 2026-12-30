import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';

const W = 1280;
const H = 720;
const TOTAL = Math.round((878 / 24) * FPS);
const TITLE_CARD_END = Math.round(1.92 * FPS);
const INTRO_END = 3 * FPS;
const THANKS_START = Math.round(31.042 * FPS);
const NEXT_YEAR_START = Math.round(34.75 * FPS);
const FADE_START = 36 * FPS;
const RED = '#df1024';
const WHITE = 'rgba(255,255,255,.94)';
const SANS = 'Arial, sans-serif';
const HEADLINE = 'Anton, Impact, Arial Black, sans-serif';

// The source analysis found 40 scene changes. A close review of the ending
// found one more visual cut at 33.208s, between the hillside and harbor shots.
const CUT_SECONDS = [
  3, 4.083, 5.167, 6.25, 7.333, 8.458, 9.542, 10.625, 11.708, 12.792, 13.917, 14.958,
  16.083, 16.875, 17.292, 17.583, 17.833, 17.958, 18.417, 18.667, 19.083, 19.333,
  21, 21.542, 22.292, 22.875, 23.667, 24.5, 25.875, 26.667, 27.5, 28.042, 28.833,
  29.417, 29.667, 30.25, 31.042, 31.583, 31.875, 32.417, 33.208,
] as const;

// The title card is black until 1.92s; then the first replaceable photo runs
// to the first cut at 3s. Every following shot consumes one photo exactly once.
const PHOTO_STARTS = [TITLE_CARD_END, ...CUT_SECONDS.map((second) => Math.round(second * FPS))];
const BOUNDARIES = [...PHOTO_STARTS, TOTAL];
export const slots = PHOTO_STARTS.length;
// Exported as an average for local-template tooling. The exact source cuts above drive playback.
export const step = (TOTAL - TITLE_CARD_END) / slots;

function slotAt(frame: number) {
  if (frame < TITLE_CARD_END || frame >= TOTAL) return -1;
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
  if (!photo.samples) return undefined;
  const seconds = photo.videoSeconds && Number.isFinite(photo.videoSeconds) && photo.videoSeconds > 0
    ? photo.videoSeconds
    : photo.samples / FPS;
  const elapsed = Math.max(0, (frame - start) / FPS);
  // Advance video samples at 1x speed and hold the last frame if the clip is shorter than its slot.
  return Math.min(photo.samples - 1, Math.floor((elapsed / seconds) * photo.samples));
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

function intro(ctx: Ctx2D, frame: number, year: string) {
  const alpha = frame < TITLE_CARD_END
    ? 1
    : 1 - ease.smooth((frame - TITLE_CARD_END) / Math.max(1, INTRO_END - TITLE_CARD_END));
  const scale = 0.76 + 0.24 * ease.outCubic(frame / (FPS * 0.65));
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(W / 2, 330);
  ctx.scale(scale, scale);
  ctx.translate(-W / 2, -330);
  line(ctx, 'R E C A P   O F', W / 2, 158, 20, RED, 400, 520);
  line(ctx, year, W / 2, 315, 132, RED, 700, 750, HEADLINE);
  line(ctx, 'A  Y E A R  I N  F R A M E S', W / 2, 414, 15, WHITE, 400, 520);
  line(ctx, 'ME, THE PEOPLE I LOVE', W / 2, 543, 17, WHITE, 400, 640);
  line(ctx, '& THE PEOPLE WHO LOVE ME', W / 2, 568, 17, WHITE, 400, 640);
  ctx.restore();
}

const CREDIT_ROWS = [
  ['STARRING', 'ME, THE PEOPLE I LOVE & THE PEOPLE WHO LOVE ME'],
  ['DIRECTED BY', 'MY OWN EYES'],
  ['CINEMATOGRAPHY', 'EVERY STREET I WANDERED'],
  ['LOCATIONS', ''],
  ['LIGHTING', 'golden hour'],
  ['MUSIC', '’BOUT IT  —  JMSN'],
  ['WRITTEN BY', 'THE PEOPLE I MET ON THE WAY'],
  ['EDITED BY', 'THE MOMENTS THAT STAYED'],
  ['SPONSORED BY', 'MY BANK ACCOUNT'],
  ['SPECIAL THANKS', 'anyone who watched'],
  ['IN LOVING MEMORY OF', 'EVERY SHOT I MISSED'],
] as const;

const CREDIT_ROW_STEP = 85;
const CREDIT_REFERENCE_SECOND = 8.7;
const CREDIT_REFERENCE_Y = 34;
const CREDIT_SCROLL_SPEED = 52;
const AWARD_ROW_START = CREDIT_ROWS.length * CREDIT_ROW_STEP + CREDIT_ROW_STEP;

function rollingCredits(ctx: Ctx2D, frame: number, scene: Scene) {
  if (frame < INTRO_END || frame >= THANKS_START) return;
  const seconds = frame / FPS;
  const scrollY = CREDIT_REFERENCE_Y + CREDIT_SCROLL_SPEED * (CREDIT_REFERENCE_SECOND - seconds);
  const fadeOut = 1 - ease.smooth((frame - (THANKS_START - 12)) / 12);
  const location = scene.subtitle.trim() || 'PLACES I REMEMBER';
  ctx.save();
  ctx.globalAlpha *= fadeOut;
  CREDIT_ROWS.forEach(([label, value], index) => {
    const y = scrollY + index * CREDIT_ROW_STEP;
    if (y < -36 || y > H + 36) return;
    const text = index === 3 ? location : value;
    line(ctx, label, W / 2, y, 11, RED, 700, 760);
    line(ctx, text, W / 2, y + 24, 16, WHITE, 400, 900,
      index === 4 || index === 9 ? 'Georgia, serif' : SANS);
  });
  for (let row = 0; row < 3; row++) {
    const y = scrollY + AWARD_ROW_START + row * 160;
    if (y < -70 || y > H + 70) continue;
    const rowAwards = AWARDS.slice(row * 2, row * 2 + 2);
    for (const award of rowAwards) {
      drawLaurel(ctx, award.x, y, 1.5, 1);
      line(ctx, award.first, award.x, y - 3, 10, WHITE, 500, 142);
      line(ctx, award.second, award.x, y + 11, 10, WHITE, 500, 142);
    }
  }
  ctx.restore();
}

function drawLaurel(ctx: Ctx2D, x: number, y: number, scale: number, alpha: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = WHITE;
  ctx.fillStyle = WHITE;
  ctx.lineWidth = 1.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const side of [-1, 1]) {
    ctx.moveTo(0, 28);
    ctx.bezierCurveTo(side * 17, 20, side * 24, -13, side * 37, -34);
  }
  ctx.stroke();

  ctx.beginPath();
  for (const side of [-1, 1]) {
    for (let index = 0; index < 7; index++) {
      const t = (index + 0.65) / 7.7;
      const bx = side * (3 + 31 * t);
      const by = 25 - 56 * t;
      const reach = 7 + (1 - t) * 2;
      ctx.moveTo(bx, by);
      ctx.quadraticCurveTo(bx + side * reach * 0.58, by - 5, bx + side * reach, by - 9);
      ctx.quadraticCurveTo(bx + side * reach * 0.72, by - 1, bx, by);
    }
  }
  ctx.fill();
  ctx.restore();
}

const AWARDS = [
  { x: 398, y: 256, first: 'STILL CHASING', second: 'THE LIGHT' },
  { x: 882, y: 256, first: 'STILL REFINING', second: 'MY GRADING' },
  { x: 398, y: 443, first: 'FALLING HARDER', second: 'FOR THE CAMERA' },
  { x: 882, y: 443, first: 'BEST NEW', second: 'FRIENDSHIP' },
  { x: 398, y: 625, first: 'LONGEST WALK', second: 'FOR ONE SHOT' },
  { x: 882, y: 625, first: 'CAPTURING THE', second: 'BEAUTY OF LIFE' },
] as const;

function closingCard(ctx: Ctx2D, frame: number, year: string) {
  if (frame < THANKS_START) return;
  const visible = ease.smooth((frame - THANKS_START) / 12);
  const transition = ease.smooth((frame - NEXT_YEAR_START) / 12);
  const alpha = visible * (1 - ease.smooth((frame - FADE_START) / Math.max(1, TOTAL - FADE_START - 1)));
  if (alpha <= 0) return;
  const nextYear = /^\d{4}$/u.test(year) ? String(Number(year) + 1) : '2027';
  drawLaurel(ctx, W / 2, 366, 3.05, alpha);
  ctx.save();
  ctx.globalAlpha *= alpha * (1 - transition);
  line(ctx, 'T H A N K   Y O U', W / 2, 301, 22, WHITE, 400, 480);
  line(ctx, year, W / 2, 365, 65, WHITE, 700, 380, HEADLINE);
  ctx.restore();
  if (transition > 0) {
    ctx.save();
    ctx.globalAlpha *= alpha * transition;
    line(ctx, 'S E E   Y O U   I N', W / 2, 301, 22, WHITE, 400, 520);
    line(ctx, nextYear, W / 2, 365, 65, WHITE, 700, 380, HEADLINE);
    ctx.restore();
  }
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
    ctx.fillStyle = '#06070b';
    ctx.fillRect(0, 0, W, H);
    const year = scene.title.trim() || '2026';
    const index = slotAt(frame);
    const photo = index >= 0 ? scene.photos[index] : undefined;
    if (photo && index >= 0) {
      const start = PHOTO_STARTS[index]!;
      const end = BOUNDARIES[index + 1]!;
      const progress = Math.max(0, Math.min(1, (frame - start) / Math.max(1, end - start - 1)));
      const zoom = photo.samples ? 1 : 1.025 + 0.035 * ease.inOutCubic(progress);
      coverPhoto(ctx, get(photo.id, 'L', sampleAt(photo, start, frame)), photo, 0, 0, W, H, zoom);
      ctx.fillStyle = 'rgba(5,8,13,.14)';
      ctx.fillRect(0, 0, W, H);
    }
    if (frame < INTRO_END) intro(ctx, frame, year);
    rollingCredits(ctx, frame, scene);
    closingCard(ctx, frame, year);
    if (frame >= FADE_START) {
      const alpha = ease.smooth((frame - FADE_START) / Math.max(1, TOTAL - FADE_START - 1));
      ctx.fillStyle = 'rgba(0,0,0,' + alpha + ')';
      ctx.fillRect(0, 0, W, H);
    }
  },
};
