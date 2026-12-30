import { FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, Template } from '../contract';
import { fitText } from '../shared/draw';
import { paintSlot, requestFor } from './recap-cut-utils';

const W = 1080;
const H = 1920;
const TOTAL = 589;
const INTRO_END = 66;
const TITLE_END = 114;
const MAIN_END = 552;
const INTRO_BOUNDARIES = [0, 3, 8, 13, 18, 23, 28, 33, 38, 43, 48, 53, 58, 66] as const;
const INTRO_SLOTS = INTRO_BOUNDARIES.length - 1;
const MAIN_SLOTS = 34;
const END_SLOT = INTRO_SLOTS + MAIN_SLOTS;

export const slots = 48;
/** One quarter-note beat at the source's 140 BPM. */
export const step = 1800 / 140;

function introSlot(frame: number) {
  for (let index = 0; index < INTRO_SLOTS; index++) {
    if (frame < INTRO_BOUNDARIES[index + 1]!) return index;
  }
  return INTRO_SLOTS - 1;
}

function mainSlot(frame: number) {
  return Math.min(MAIN_SLOTS - 1, Math.max(0, Math.floor((frame - TITLE_END) / step)));
}

function titleCard(ctx: Ctx2D, scene: Scene, frame: number) {
  const fadeIn = Math.min(1, (frame - INTRO_END) / 9);
  const fadeOut = Math.min(1, (MAIN_END - frame) / 8);
  const alpha = Math.max(0, Math.min(fadeIn, fadeOut));
  ctx.fillStyle = '#030303';
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(255,255,255,.12)';
  ctx.shadowBlur = 10;
  fitText(ctx, scene.title, W / 2, H * 0.485, {
    size: 118, family: 'Georgia, serif', color: '#f6f3ed', maxWidth: W * 0.82, weight: 700,
  });
  fitText(ctx, scene.subtitle, W / 2, H * 0.535, {
    size: 52, family: 'Georgia, serif', color: '#f6f3ed', maxWidth: W * 0.72, weight: 500,
  });
  ctx.restore();
}

function draw(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  ctx.fillStyle = '#050505';
  ctx.fillRect(0, 0, W, H);
  if (frame < INTRO_END) {
    const slot = introSlot(frame);
    const start = INTRO_BOUNDARIES[slot]!;
    const end = INTRO_BOUNDARIES[slot + 1]!;
    const p = (frame - start) / Math.max(1, end - start);
    ctx.save();
    ctx.filter = 'grayscale(100%)';
    paintSlot(ctx, scene, get, slot, frame, start, end,
      { x: -14, y: -14, width: W + 28, height: H + 28 }, 1.04 + p * 0.035);
    ctx.restore();
    const vignette = ctx.createRadialGradient(W / 2, H / 2, W * 0.14, W / 2, H / 2, H * 0.75);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,.5)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, W, H);
    return;
  }
  if (frame < TITLE_END) {
    titleCard(ctx, scene, frame);
    return;
  }
  if (frame < MAIN_END) {
    const slot = mainSlot(frame);
    const start = TITLE_END + slot * step;
    const end = Math.min(MAIN_END, TITLE_END + (slot + 1) * step);
    const p = (frame - start) / Math.max(1, end - start);
    const direction = slot % 2 === 0 ? 1 : -1;
    ctx.save();
    ctx.filter = 'saturate(1.06) contrast(1.025)';
    ctx.translate(direction * (p - 0.5) * W * 0.016, Math.sin(p * Math.PI) * H * 0.004);
    paintSlot(ctx, scene, get, INTRO_SLOTS + slot, frame, start, end,
      { x: -14, y: -14, width: W + 28, height: H + 28 }, 1.035 + p * 0.035);
    ctx.restore();
    return;
  }

  const start = MAIN_END;
  paintSlot(ctx, scene, get, END_SLOT, frame, start, TOTAL,
    { x: -12, y: -12, width: W + 24, height: H + 24 }, 1.03 + (frame - MAIN_END) / (TOTAL - MAIN_END) * 0.035);
}

export const template: Template = {
  id: 'recap-2025',
  soundtrack: 'recap-2025',
  stage: { width: W, height: H },
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  partialFrames(count) {
    if (count >= slots) return undefined;
    if (count < INTRO_SLOTS) return INTRO_BOUNDARIES[Math.max(0, count)] ?? 1;
    if (count < INTRO_SLOTS + 1) return TITLE_END;
    if (count < slots - 1) return Math.min(MAIN_END, Math.ceil(TITLE_END + (count - INTRO_SLOTS) * step));
    return MAIN_END;
  },
  assetsAt(frame, scene): AssetReq[] {
    if (frame < INTRO_END) {
      const slot = introSlot(frame);
      return requestFor(scene, slot, frame, INTRO_BOUNDARIES[slot]!, INTRO_BOUNDARIES[slot + 1]!);
    }
    if (frame < TITLE_END) return [];
    if (frame < MAIN_END) {
      const slot = mainSlot(frame);
      const start = TITLE_END + slot * step;
      const end = Math.min(MAIN_END, TITLE_END + (slot + 1) * step);
      return requestFor(scene, INTRO_SLOTS + slot, frame, start, end);
    }
    return requestFor(scene, END_SLOT, frame, MAIN_END, TOTAL);
  },
  draw,
};
