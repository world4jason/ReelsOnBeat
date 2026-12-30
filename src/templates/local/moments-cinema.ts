import { FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, Template } from '../contract';
import { fitText } from '../shared/draw';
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

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = 14;
  fitText(ctx, 'MAKE EVERY', W / 2, H * 0.435, {
    size: 52, family: 'Arial, sans-serif', color: '#fff', maxWidth: W * 0.72, weight: 500,
  });
  fitText(ctx, scene.title.toUpperCase(), W / 2, H * 0.49, {
    size: 142, family: 'Anton, Impact, sans-serif', color: '#f3d939', maxWidth: W * 0.86, weight: 700,
  });
  fitText(ctx, scene.subtitle.toUpperCase(), W / 2, H * 0.542, {
    size: 46, family: 'Arial, sans-serif', color: '#fff', maxWidth: W * 0.82, weight: 500,
  });
  ctx.shadowBlur = 0;
  fitText(ctx, 'ARCHIVE', W / 2, H * 0.79, {
    size: 19, family: 'Arial, sans-serif', color: 'rgba(255,255,255,.74)', maxWidth: W * 0.28, weight: 600,
  });
  ctx.restore();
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
