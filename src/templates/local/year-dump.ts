import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, Template } from '../contract';
import { full, type Layer } from '../shared/beat-panels';
import { coverPhoto, fitText } from '../shared/draw';
import { FIRST_BEAT_FRAME, nextDistinctSlot, planYearDump, schedule, SOURCE_FRAMES } from './year-dump-schedule';

const width = 720, height = 1280;
type Panel = Layer & { t: number };
type Plan = ReturnType<typeof planYearDump>;

export function yearDumpPhotoCapacity() {
  return 22 + schedule.slots.length;
}

function layout(frame: number, plan?: Plan): Panel[] {
  const s = frame / FPS;
  if (frame < FIRST_BEAT_FRAME) {
    return frame < 124
      ? [{ slot: Math.floor(s / .52), t: s % .52 / .52, box: full }]
      : [{ slot: 8 + Math.floor((frame - 124) * 14 / (FIRST_BEAT_FRAME - 124)), t: .5, box: full }];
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
  const progress = item && photo.samples
    ? (frame - item.start) / ((photo.videoSeconds || photo.samples / FPS) * FPS)
    : panel.t;
  const sample = photo.samples ? Math.min(photo.samples - 1, Math.max(0, Math.floor(photo.samples * progress))) : undefined;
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
    coverPhoto(ctx, get(photo.id, 'L', sample), photo, x * width, y * height, w * width, h * height, 1 + .046 * panel.t);
    if (panel.clip) ctx.restore();
  }
}

export function yearDumpOnBeat(base: Template, scene: Scene): Template {
  const count = scene.photos.length;
  if (count && count < 22) {
    const end = Math.ceil(count < 8 ? count * .52 * FPS : 124 + (count - 8) * (FIRST_BEAT_FRAME - 124) / 14);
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
      if (frame < FIRST_BEAT_FRAME) return base.draw(ctx, frame, current, get, pixelScale);
      paint(ctx, layout(frame, plan), current, get, frame, plan);
    },
  };
}

const masks = new WeakMap<Ctx2D, OffscreenCanvas | HTMLCanvasElement>();
export const template: Template = {
  id: 'year-dump', soundtrack:'year-dump', stage:{width,height},
  frames: () => SOURCE_FRAMES, durationFor: () => SOURCE_FRAMES / FPS,
  assetsAt(f, scene) { return assets(f, scene); },
  draw(ctx,f,scene,get,outputScale = 1) {
    const panels = layout(f);
    if (f < 124) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0,0,width,height);
      let layer = masks.get(ctx);
      if (!layer) {
        const pixelScale = Math.max(1, outputScale);
        layer = typeof OffscreenCanvas === 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1,1);
        layer.width = Math.round(width * pixelScale);
        layer.height = Math.round(height * pixelScale);
        masks.set(ctx,layer);
      }
      const mask = layer.getContext('2d') as Ctx2D;
      const pixelScale = layer.width / width;
      mask.setTransform(pixelScale,0,0,pixelScale,0,0);
      mask.imageSmoothingQuality = 'high';
      mask.clearRect(0,0,width,height);
      mask.save();
      mask.translate(360,570);
      const zoom = 1 + 14 * ease.inOutCubic((f - 75)/49);
      mask.scale(zoom,zoom);
      const words = [scene.title, scene.subtitle];
      words.forEach((word, row) => {
        const chars = Array.from(word);
        const step = 608 / chars.length;
        chars.forEach((char,i) => {
          const a = ease.outCubic((f - row * 38 - i * 6)/14);
          if (!a) return;
          mask.globalAlpha = a;
          fitText(mask, char, (i - (chars.length-1)/2) * step, (row ? 158 : -49) + 65*(1-a),
            { size: row ? 190 : 278, family:'Anton, Impact, sans-serif', color:'#fff', weight:400, maxWidth:step*.99 });
        });
      });
      mask.globalAlpha = ease.smooth((f-112)/12);
      mask.fillRect(-width,-height,width*2,height*2);
      mask.restore();
      mask.save();
      mask.globalCompositeOperation = 'source-in';
      paint(mask,panels,scene,get,f);
      mask.restore();
      ctx.drawImage(layer,0,0,width,height);
    } else paint(ctx,panels,scene,get,f);
  },
};
