import { FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';
import defaultCopy from './keep-smiling-default.json' with { type: 'json' };

const W = 1080;
const H = 1920;
const NATIVE_FRAMES = 661;
const FIRST_CUTS = [0, 171, 242, 311, 381, 450, 519, 591, 661] as const;
// Original title cards are hand timed. After the drop, one cut every
// five beats at 126 BPM. Round absolute positions to avoid accumulated drift.
const followBoundary = (index: number) => Math.round(NATIVE_FRAMES + (index - 8) * 5 * 60 * FPS / 126);
const FOLLOW_CAP = 24;
const CAPTION_Y = [190, 215, 247, 170, 242, 250, 195, 255] as const;
const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));

export type SmilingLengthMode = 'original' | 'minute' | 'auto' | '30' | '45';
type Plan = { total: number; starts: number[]; used: number; clipped: boolean; captions: string[][] };

function captionsFor(scene: Scene): string[][] {
  const copy = scene.credits ?? defaultCopy;
  return copy.split(/\r?\n/).map(line => line.split('|').map(value => value.trim()).filter(Boolean));
}

function planFor(count: number, mode: SmilingLengthMode, scene: Scene): Plan {
  const available = Math.max(0, Math.floor(count));
  let total: number;
  let slots: number;
  if (mode === '30' || mode === '45') {
    total = (mode === '30' ? 30 : 45) * FPS;
    slots = available ? (mode === '30' ? 11 : 18) : 0;
  } else if (mode === 'original') {
    slots = Math.min(available, 8);
    total = slots ? FIRST_CUTS[slots]! : NATIVE_FRAMES;
  } else {
    slots = available ? clamp(available, 8, FOLLOW_CAP) : 0;
    total = slots <= 8
      ? NATIVE_FRAMES
      : slots >= FOLLOW_CAP
        ? 60 * FPS
        : followBoundary(slots);
  }

  const starts: number[] = [];
  for (let index = 0; index < slots; index++) {
    if (index < FIRST_CUTS.length - 1) starts.push(FIRST_CUTS[index]!);
    else starts.push(followBoundary(index));
  }
  const used = Math.min(available, slots);
  return {
    total,
    starts,
    used,
    clipped: false,
    captions: captionsFor(scene),
  };
}

function activeSlot(plan: Plan, frame: number) {
  const index = plan.starts.findIndex((_, position) =>
    frame < (plan.starts[position + 1] ?? plan.total));
  return index < 0 ? Math.max(0, plan.starts.length - 1) : index;
}

function selectedPhoto(scene: Scene, plan: Plan, index: number) {
  if (!scene.photos.length || !plan.starts.length) return undefined;
  return scene.photos[index % scene.photos.length];
}

function videoSample(photo: ScenePhoto, start: number, end: number, frame: number) {
  if (photo.samples === undefined) return undefined;
  const progress = clamp((frame - start) / Math.max(1, end - start), 0, 0.999);
  return Math.min(photo.samples - 1, Math.floor(progress * photo.samples));
}

function drawCaption(ctx: Ctx2D, quote: readonly string[], y: number) {
  if (!quote.length) return;
  const lineHeight = Math.min(87, 590 / quote.length);
  const firstY = y * 2 - ((quote.length - 1) * lineHeight) / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.42)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.translate(W / 2, 0);
  ctx.scale(0.78, 1);
  quote.forEach((line, lineIndex) => {
    fitText(ctx, line, 0, firstY + lineIndex * lineHeight, {
      size: Math.min(86, lineHeight),
      family: 'Georgia, "Times New Roman", serif',
      color: '#f8f7f5',
      maxWidth: (W - 120) / 0.78,
      weight: 400,
    });
  });
  ctx.restore();
}

function drawSlot(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup, plan: Plan) {
  if (!plan.starts.length) {
    ctx.fillStyle = '#08090b';
    ctx.fillRect(0, 0, W, H);
    return;
  }
  const index = activeSlot(plan, frame);
  const start = plan.starts[index]!;
  const end = plan.starts[index + 1] ?? plan.total;
  const photo = selectedPhoto(scene, plan, index);
  ctx.fillStyle = '#08090b';
  ctx.fillRect(0, 0, W, H);
  if (photo) {
    const sample = videoSample(photo, start, end, frame);
    coverPhoto(ctx, get(photo.id, 'L', sample), photo, 0, 0, W, H,
      1.02 + 0.018 * clamp((frame - start) / Math.max(1, end - start), 0, 1));
    ctx.fillStyle = 'rgba(0,0,0,.24)';
    ctx.fillRect(0, 0, W, H);
  }

  const fade = clamp((frame - (end - 14)) / 13, 0, 1);
  ctx.save();
  ctx.globalAlpha *= 1 - fade;
  drawCaption(ctx, plan.captions[index] ?? [], CAPTION_Y[index] ?? CAPTION_Y.at(-1)!);
  ctx.restore();
  if (index === plan.starts.length - 1 && fade > 0) {
    ctx.fillStyle = `rgba(0,0,0,${fade})`;
    ctx.fillRect(0, 0, W, H);
  }
}

function assetsAt(frame: number, scene: Scene, plan: Plan): AssetReq[] {
  if (!scene.photos.length || !plan.starts.length || frame >= plan.total) return [];
  const index = activeSlot(plan, Math.max(0, frame));
  const photo = selectedPhoto(scene, plan, index);
  if (!photo) return [];
  const start = plan.starts[index]!;
  const end = plan.starts[index + 1] ?? plan.total;
  const sample = videoSample(photo, start, end, frame);
  return [{ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
}

function makeVariant(count: number, mode: SmilingLengthMode, scene: Scene): Template {
  const plan = planFor(count, mode, scene);
  return {
    ...template,
    paced: { used: plan.used, clipped: plan.clipped },
    frames: () => plan.total,
    durationFor: () => plan.total / FPS,
    assetsAt: (frame, currentScene) => assetsAt(frame, currentScene, plan),
    draw: (ctx, frame, currentScene, get) => drawSlot(ctx, frame, currentScene, get, plan),
  };
}

export const template: Template = {
  id: 'keep-smiling',
  soundtrack: 'keep-smiling',
  stage: { width: W, height: H },
  frames: () => NATIVE_FRAMES,
  durationFor: () => NATIVE_FRAMES / FPS,
  assetsAt(frame, scene) {
    return assetsAt(frame, scene, planFor(8, 'original', scene));
  },
  draw(ctx, frame, scene, get) {
    drawSlot(ctx, frame, scene, get, planFor(8, 'original', scene));
  },
};

/** Adjusted still count and duration for native, fixed-length, and beat-following versions. */
export function smilingCut(count: number, mode: SmilingLengthMode, scene: Scene): Template {
  return makeVariant(count, mode, scene);
}
