import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, Template } from '../contract';
import { full, type Layer } from '../shared/beat-panels';
import { coverPhoto, fitText } from '../shared/draw';
import { sampleAtVideoFrame } from '../shared/video-timing';
import { FIRST_BEAT_FRAME, nextDistinctSlot, planYearDump, schedule, SOURCE_FRAMES } from './year-dump-schedule';

const width = 720, height = 1280;
type Panel = Layer & { t: number; still?: boolean };
type Plan = ReturnType<typeof planYearDump>;

// The first photo stays put until every title letter is in.
const TITLE_END = 76, TITLE_OUT = 124;
const LETTER_IN = 14, ROW_DELAY = 38;
const NEGATIVE_TITLE_START = 84, NEGATIVE_TITLE_END = 90;
const TITLE_MASK_END = 194;

/** The frame on which each of the 22 opening photos starts. */
function introStart(slot: number) {
  if (slot <= 0) return 0;
  return slot <= 8
    ? TITLE_END + (slot - 1) * (TITLE_OUT - TITLE_END) / 7
    : TITLE_OUT + (slot - 8) * (FIRST_BEAT_FRAME - TITLE_OUT) / 14;
}

export function yearDumpPhotoCapacity() {
  return 22 + schedule.slots.length;
}

function layout(frame: number, plan?: Plan): Panel[] {
  if (frame < TITLE_END) return [{ slot: 0, t: frame / TITLE_END, box: full, still: true }];
  if (frame < TITLE_OUT) {
    const position = (frame - TITLE_END) * 7 / (TITLE_OUT - TITLE_END);
    return [{ slot: 1 + Math.floor(position), t: position % 1, box: full }];
  }
  if (frame < FIRST_BEAT_FRAME) {
    return [{ slot: 8 + Math.floor((frame - TITLE_OUT) * 14 / (FIRST_BEAT_FRAME - TITLE_OUT)), t: .5, box: full }];
  }
  const single = plan?.singles.get(Math.floor(frame));
  if (single !== undefined) return [{ slot: single, box: full, t: 0 }];
  const layers = schedule.frames[Math.min(SOURCE_FRAMES - 1, Math.floor(frame))]!;
  return layers.map(layer => {
    const start = schedule.slots[layer.slot]!;
    const end = nextDistinctSlot(layer.slot);
    return { ...layer, slot: plan ? layer.slot : 22 + layer.slot, t: Math.min(1, (frame - start) / Math.max(1, end - start)) };
  });
}

function resolve(scene: Scene, panel: Panel, frame: number, plan?: Plan) {
  const item = plan?.items[panel.slot];
  const photo = scene.photos[(item?.index ?? panel.slot) % scene.photos.length]!;
  const sample = photo.samples
    ? item ? sampleAtVideoFrame(photo, frame - item.start) : Math.min(photo.samples - 1, Math.max(0, Math.floor(photo.samples * panel.t)))
    : undefined;
  return { photo, sample };
}

function assets(frame: number, scene: Scene, plan?: Plan): AssetReq[] {
  const requests: AssetReq[] = [];
  for (const panel of layout(frame, plan)) {
    const { photo, sample } = resolve(scene, panel, frame, plan);
    if (!requests.some(r => r.id === photo.id && r.sample === sample)) requests.push({ id: photo.id, tier: 'L', sample });
  }
  return requests;
}

function paint(ctx: Ctx2D, panels: Panel[], scene: Scene, get: AssetLookup, frame: number, plan?: Plan) {
  for (const panel of panels) {
    const { photo, sample } = resolve(scene, panel, frame, plan);
    if (panel.clip) {
      const [x, y, w, h] = panel.clip;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x * width, y * height, w * width, h * height);
      ctx.clip();
    }
    const [x, y, w, h] = panel.box;
    coverPhoto(ctx, get(photo.id, 'L', sample), photo, x * width, y * height, w * width, h * height, panel.still ? 1 : 1 + .046 * panel.t);
    if (panel.clip) ctx.restore();
  }
}

export function yearDumpOnBeat(base: Template, scene: Scene): Template {
  const count = scene.photos.length;
  if (count && count < 22) {
    const end = Math.ceil(introStart(count));
    return { ...base, frames: () => end, durationFor: () => end / FPS };
  }
  const plan = planYearDump(scene.photos);
  return {
    ...base,
    paced: { used: plan.used, clipped: plan.clipped },
    frames: () => plan.total,
    durationFor: () => plan.total / FPS,
    assetsAt(frame, current) {
      return frame < FIRST_BEAT_FRAME ? base.assetsAt(frame, current) : assets(frame, current, plan);
    },
    draw(ctx, frame, current, get, pixelScale = 1) {
      if (frame < TITLE_MASK_END) return drawOpening(ctx, layout(frame, plan), current, get, frame, pixelScale);
      masks.delete(ctx);
      paint(ctx, layout(frame, plan), current, get, frame, plan);
    },
  };
}

type CanvasLayer = OffscreenCanvas | HTMLCanvasElement;
type OpeningLayers = { glyph: CanvasLayer; positive: CanvasLayer; negative: CanvasLayer };
const masks = new WeakMap<Ctx2D, OpeningLayers>();

function makeLayer(width: number, height: number): CanvasLayer {
  const canvas = typeof OffscreenCanvas === 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(width, height);
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function openingLayers(ctx: Ctx2D, outputScale: number): OpeningLayers {
  const scale = Math.max(1, outputScale);
  const w = Math.round(width * scale), h = Math.round(height * scale);
  let layers = masks.get(ctx);
  if (!layers || layers.glyph.width !== w || layers.glyph.height !== h) {
    layers = { glyph: makeLayer(w, h), positive: makeLayer(w, h), negative: makeLayer(w, h) };
    masks.set(ctx, layers);
  }
  return layers;
}

function clearLayer(layer: CanvasLayer, scale: number): Ctx2D {
  const context = layer.getContext('2d') as Ctx2D;
  context.setTransform(scale, 0, 0, scale, 0, 0);
  context.globalAlpha = 1;
  context.globalCompositeOperation = 'source-over';
  context.clearRect(0, 0, width, height);
  return context;
}

function drawOpening(
  ctx: Ctx2D,
  panels: Panel[],
  scene: Scene,
  get: AssetLookup,
  frame: number,
  outputScale: number,
) {
  const scale = Math.max(1, outputScale);
  const { glyph, positive, negative } = openingLayers(ctx, scale);
  const mask = clearLayer(glyph, scale);
  mask.imageSmoothingQuality = 'high';
  const zoomProgress = Math.max(0, Math.min(1, (frame - TITLE_END) / (TITLE_OUT - TITLE_END)));
  const zoom = 1 + 14 * ease.smooth(zoomProgress);
  mask.save();
  // The source pushes through the RECAP line, leaving the year above the frame.
  mask.translate(360, 633);
  mask.scale(zoom, zoom);
  const words = [scene.title, scene.subtitle];
  words.forEach((word, row) => {
    const chars = Array.from(word);
    const step = 608 / chars.length;
    // Long copy enters faster so it also finishes by TITLE_END.
    const stagger = Math.min(6, (TITLE_END - LETTER_IN - row * ROW_DELAY) / Math.max(1, chars.length - 1));
    chars.forEach((char, i) => {
      const alpha = ease.outCubic((frame - row * ROW_DELAY - i * stagger) / LETTER_IN);
      if (!alpha) return;
      mask.globalAlpha = alpha;
      fitText(mask, char, (i - (chars.length - 1) / 2) * step, (row ? 158 : -49) + 65 * (1 - alpha),
        { size: row ? 190 : 278, family: 'Anton, Impact, sans-serif', color: '#fff', weight: 400, maxWidth: step * .99 });
    });
  });
  mask.restore();

  const positiveContext = clearLayer(positive, scale);
  positiveContext.drawImage(glyph, 0, 0, width, height);
  positiveContext.globalCompositeOperation = 'source-in';
  paint(positiveContext, panels, scene, get, frame);
  positiveContext.globalCompositeOperation = 'source-over';

  const negativeAmount = ease.smooth((frame - NEGATIVE_TITLE_START) / (NEGATIVE_TITLE_END - NEGATIVE_TITLE_START));
  if (negativeAmount > 0) {
    const negativeContext = clearLayer(negative, scale);
    paint(negativeContext, panels, scene, get, frame);
    negativeContext.globalCompositeOperation = 'destination-out';
    const maskOpacity = 1 - ease.smooth((frame - (TITLE_MASK_END - 14)) / 14);
    negativeContext.globalAlpha = maskOpacity;
    negativeContext.drawImage(glyph, 0, 0, width, height);
    negativeContext.globalAlpha = 1;
  }

  ctx.save();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, width, height);
  ctx.globalAlpha = 1 - negativeAmount;
  ctx.drawImage(positive, 0, 0, width, height);
  if (negativeAmount > 0) {
    ctx.globalAlpha = negativeAmount;
    ctx.drawImage(negative, 0, 0, width, height);
  }
  ctx.restore();
}

export const template: Template = {
  id: 'year-dump', soundtrack:'year-dump', stage:{width,height},
  frames: () => SOURCE_FRAMES, durationFor: () => SOURCE_FRAMES / FPS,
  assetsAt(f, scene) { return assets(f, scene); },
  draw(ctx,f,scene,get,outputScale = 1) {
    const panels = layout(f);
    if (f < TITLE_MASK_END) drawOpening(ctx, panels, scene, get, f, outputScale);
    else {
      masks.delete(ctx);
      paint(ctx,panels,scene,get,f);
    }
  },
};
