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
// The zoom moves toward the stem of the P in RECAP, gradually filling the frame.
const MASK_END = 168;
const LETTER_IN = 14, ROW_DELAY = 38;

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
    if (f < MASK_END) {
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
      const elapsed = Math.max(0, f - TITLE_END);
      const zoom = 1 + elapsed * .19 + .0054 * Math.max(0, elapsed - 16) ** 2;
      const recap = scene.subtitle.trim().toUpperCase() === 'RECAP';
      const focus = recap ? 217 : 0;
      // Bring the stem over the subject during the rapid cuts, then let the zoom fill the screen.
      const push = ease.smooth((elapsed - 9) / 12) * (1 - ease.smooth((elapsed - 25) / 19));
      mask.translate(360 - focus * (zoom - 1 + ease.smooth(elapsed / 60) * .8 + push * .66),
        602 - 150 * (zoom - 1));
      mask.scale(zoom,zoom);
      const words = [scene.title, scene.subtitle];
      words.forEach((word, row) => {
        mask.save();
        if (row && recap) {
          mask.scale(1.18, 1);
        }
        const chars = Array.from(word);
        const step = 608 / chars.length / (row && recap ? 1.18 : 1);
        // Long copy enters faster so it also finishes by TITLE_END.
        const stagger = Math.min(6, (TITLE_END - LETTER_IN - row * ROW_DELAY) / Math.max(1, chars.length - 1));
        chars.forEach((char,i) => {
          const a = ease.outCubic((f - row * ROW_DELAY - i * stagger)/LETTER_IN);
          if (!a) return;
          mask.globalAlpha = a;
          fitText(mask, char, (i - (chars.length-1)/2) * step, (row ? 158 : -49) + 65*(1-a),
            { size: row ? 190 : 278, family:'Anton, Impact, sans-serif', color:'#fff', weight:400, maxWidth:step*.99 });
        });
        mask.restore();
      });
      mask.restore();
      // Personalised text may have a gap at the focus, so release its mask earlier.
      mask.save();
      mask.globalAlpha = recap ? ease.smooth((f-124)/44) : ease.smooth((f-83)/18);
      mask.fillRect(0, 0, width, height);
      mask.restore();
      mask.save();
      mask.globalCompositeOperation = 'source-in';
      paint(mask,panels,scene,get,f);
      mask.restore();
      ctx.drawImage(layer,0,0,width,height);
    } else paint(ctx,panels,scene,get,f);
  },
};
