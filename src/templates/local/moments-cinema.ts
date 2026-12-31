import { FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, Template } from '../contract';
import { TITLE, titleLine } from '../shared/title-line';
import { paintSlot, requestFor } from './recap-cut-utils';

const W = 1080;
const H = 1920;
const TOTAL = 784;
const OPEN_TITLE_END = 12;
const OPEN_MONTAGE_END = 105;
const MAIN_TITLE_END = 192;
const OPEN_SLOTS = 13;
const MAIN_SLOTS = 20;

export const slots = 35;
/** Two quarter-note beats at the source's 123 BPM. */
export const step = 3600 / 123;

function openingSlot(frame: number) {
  return Math.min(OPEN_SLOTS - 1, Math.max(0,
    Math.floor((frame - OPEN_TITLE_END) / ((OPEN_MONTAGE_END - OPEN_TITLE_END) / OPEN_SLOTS))));
}

function mainSlot(frame: number) {
  return Math.min(MAIN_SLOTS - 1, Math.max(0, Math.floor((frame - MAIN_TITLE_END) / step)));
}

function titleCard(ctx: Ctx2D, scene: Scene, frame: number, start: number, end: number) {
  const p = Math.max(0, Math.min(1, (frame - start) / Math.max(1, end - start)));
  const shade = ctx.createLinearGradient(0, 0, W, H);
  shade.addColorStop(0, 'rgba(5,8,8,.72)');
  shade.addColorStop(0.48, 'rgba(6,9,10,.28)');
  shade.addColorStop(1, 'rgba(2,4,5,.76)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = `rgba(0,0,0,${0.12 + 0.18 * p})`;
  ctx.fillRect(0, 0, W, H);

  const shadow = { x: 3, y: 3, color: 'rgba(0,0,0,.45)' };
  const white = { color: '#fff', maxWidth: W * 0.86, shadow };
  titleLine(ctx, 'MAKE', { ...white, x: 397, y: 877, size: 131, family: TITLE.condensed, weight: 900, stretch: 0.86, tracking: 7 });
  titleLine(ctx, 'EVERY', { ...white, x: 688, y: 864, size: 75, family: TITLE.sans, weight: 300, stretch: 1.04 });
  titleLine(ctx, scene.title.toUpperCase(), {
    ...white, x: 543, y: 1008, size: 147, family: TITLE.poster, weight: 700, stretch: 0.93, color: '#f2d013',
  });
  titleLine(ctx, scene.subtitle.toUpperCase(), {
    ...white, x: 542, y: 1106, size: 88, family: TITLE.sans, weight: 300, stretch: 1.04, tracking: 6,
  });
  const small = { ...white, size: 30.5, family: TITLE.poster, weight: 700 };
  titleLine(ctx, 'DAILY CINEMA', { ...small, x: 540, y: 385 });
  titleLine(ctx, 'ARCHIVE', { ...small, x: 541, y: 1550 });
}

function draw(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  ctx.fillStyle = '#080a0a';
  ctx.fillRect(0, 0, W, H);
  if (frame < OPEN_TITLE_END) {
    paintSlot(ctx, scene, get, 0, frame, 0, OPEN_TITLE_END, { x: 0, y: 0, width: W, height: H }, 1.04 + frame / OPEN_TITLE_END * 0.035);
    titleCard(ctx, scene, frame, 0, OPEN_TITLE_END);
    return;
  }
  if (frame < OPEN_MONTAGE_END) {
    const slot = openingSlot(frame);
    const start = OPEN_TITLE_END + slot * ((OPEN_MONTAGE_END - OPEN_TITLE_END) / OPEN_SLOTS);
    const end = Math.min(OPEN_MONTAGE_END, OPEN_TITLE_END + (slot + 1) * ((OPEN_MONTAGE_END - OPEN_TITLE_END) / OPEN_SLOTS));
    const progress = (frame - start) / Math.max(1, end - start);
    paintSlot(ctx, scene, get, slot + 1, frame, start, end, { x: -12, y: -12, width: W + 24, height: H + 24 }, 1.04 + 0.025 * progress);
    return;
  }
  if (frame < MAIN_TITLE_END) {
    paintSlot(ctx, scene, get, 14, frame, OPEN_MONTAGE_END, MAIN_TITLE_END,
      { x: -15, y: -15, width: W + 30, height: H + 30 }, 1.04);
    titleCard(ctx, scene, frame, OPEN_MONTAGE_END, MAIN_TITLE_END);
    return;
  }

  const slot = mainSlot(frame);
  const start = MAIN_TITLE_END + slot * step;
  const end = Math.min(TOTAL, MAIN_TITLE_END + (slot + 1) * step);
  const p = (frame - start) / Math.max(1, end - start);
  const direction = slot % 2 === 0 ? 1 : -1;
  ctx.save();
  ctx.translate(direction * (p - 0.5) * W * 0.018, Math.sin(p * Math.PI) * H * 0.006);
  paintSlot(ctx, scene, get, 15 + slot, frame, start, end,
    { x: -15, y: -15, width: W + 30, height: H + 30 }, 1.035 + p * 0.035);
  ctx.restore();
}

export const template: Template = {
  id: 'moments-cinema',
  soundtrack: 'moments-cinema',
  stage: { width: W, height: H },
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  partialFrames(count) {
    if (count >= slots) return undefined;
    if (count <= 1) return OPEN_TITLE_END;
    if (count <= 14) return Math.ceil(OPEN_TITLE_END + (count - 1) * ((OPEN_MONTAGE_END - OPEN_TITLE_END) / OPEN_SLOTS));
    if (count === 15) return MAIN_TITLE_END;
    return Math.min(TOTAL, Math.ceil(MAIN_TITLE_END + (count - 15) * step));
  },
  assetsAt(frame, scene): AssetReq[] {
    if (frame < OPEN_TITLE_END) return requestFor(scene, 0, frame, 0, OPEN_TITLE_END);
    if (frame < OPEN_MONTAGE_END) {
      const slot = openingSlot(frame);
      const start = OPEN_TITLE_END + slot * ((OPEN_MONTAGE_END - OPEN_TITLE_END) / OPEN_SLOTS);
      const end = Math.min(OPEN_MONTAGE_END, OPEN_TITLE_END + (slot + 1) * ((OPEN_MONTAGE_END - OPEN_TITLE_END) / OPEN_SLOTS));
      return requestFor(scene, slot + 1, frame, start, end);
    }
    if (frame < MAIN_TITLE_END) return requestFor(scene, 14, frame, OPEN_MONTAGE_END, MAIN_TITLE_END);
    const slot = mainSlot(frame);
    const start = MAIN_TITLE_END + slot * step;
    const end = Math.min(TOTAL, MAIN_TITLE_END + (slot + 1) * step);
    return requestFor(scene, 15 + slot, frame, start, end);
  },
  draw,
};
