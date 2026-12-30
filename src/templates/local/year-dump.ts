import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';

const width = 720, height = 1280;
type Panel = { index: number; x: number; y: number; w: number; h: number; t: number };
const tile = (index: number, t: number, x = 0, y = 0, w = 1, h = 1): Panel =>
  ({index, t, x: x * width, y: y * height, w: w * width, h: h * height});
const FIRST_BEAT_FRAME = Math.round(5.95 * FPS);
const SOURCE_FRAMES = 1911;
const BEAT_SECONDS = 0.503;
const MAX_FRAMES = SOURCE_FRAMES;

type TimedPhoto = { index: number; startBeat: number; beats: number; videoSeconds: number };
type YearDumpBeatPlan = { items: TimedPhoto[]; beatFrames: number; total: number; used: number; clipped: boolean };

const mediaSeconds = (photo: ScenePhoto) => {
  const stored = (photo as ScenePhoto & { videoSeconds?: number }).videoSeconds;
  return stored && Number.isFinite(stored) && stored > 0 ? stored : photo.samples ? photo.samples / FPS : 0;
};

/** Maximum number of stills that fit the original 63.7-second source. */
export function yearDumpPhotoCapacity() {
  const beatFrames = FPS * BEAT_SECONDS;
  return Math.ceil((MAX_FRAMES - FIRST_BEAT_FRAME) / beatFrames);
}

function yearDumpBeatPlan(scene: Scene): YearDumpBeatPlan {
  const beatFrames = FPS * BEAT_SECONDS;
  const maxBeats = yearDumpPhotoCapacity();
  const items: TimedPhoto[] = [];
  let nextBeat = 0;
  let clipped = false;
  for (let index = 0; index < scene.photos.length; index++) {
    const duration = mediaSeconds(scene.photos[index]!);
    const beats = duration ? Math.max(1, Math.ceil(duration / BEAT_SECONDS)) : 1;
    if (nextBeat >= maxBeats) break;
    const available = Math.min(beats, maxBeats - nextBeat);
    items.push({ index, startBeat: nextBeat, beats: available, videoSeconds: duration });
    if (available < beats && duration) clipped = true;
    nextBeat += available;
    if (available < beats) break;
  }
  return {
    items,
    beatFrames,
    total: Math.min(MAX_FRAMES, FIRST_BEAT_FRAME + Math.round(nextBeat * beatFrames)),
    used: items.length,
    clipped,
  };
}

function mediaForBeat(scene: Scene, plan: YearDumpBeatPlan, beat: number, outputFrame: number) {
  const target = Math.max(0, beat);
  const item = plan.items.find(({ startBeat, beats }) => target >= startBeat && target < startBeat + beats)
    ?? plan.items.at(-1);
  if (!item) return undefined;
  const photo = scene.photos[item.index]!;
  let sample: number | undefined;
  if (photo.samples && item.videoSeconds) {
    const itemStartFrame = FIRST_BEAT_FRAME + Math.round(item.startBeat * plan.beatFrames);
    const elapsed = Math.max(0, Math.min(item.videoSeconds, (outputFrame - itemStartFrame) / FPS));
    sample = Math.min(photo.samples - 1, Math.floor(elapsed / item.videoSeconds * photo.samples));
  }
  return { photo, sample };
}

function scheduledResolve(scene: Scene, panel: Panel, plan: YearDumpBeatPlan, outputFrame: number) {
  // The source design's primary panel is 22 + beat. Neighboring panels retain their layered offsets.
  return mediaForBeat(scene, plan, panel.index - 22, outputFrame);
}

/** Retain the animated collage, mapping its rhythmic layers to the supplied media in order. */
export function yearDumpOnBeat(base: Template, scene: Scene): Template {
  const plan = yearDumpBeatPlan(scene);
  // The title montage cuts every .52s, then accelerates to 7.5 shots/sec.
  // Stop before it wraps onto the first image in an incomplete preview.
  const count = scene.photos.length;
  if (count && count < 20) {
    const end = Math.ceil(FPS * (count < 8 ? count * .52 : 4.14 + (count - 8) / 7.5));
    return { ...base, frames: () => end, durationFor: () => end / FPS };
  }
  // The schedule and visual cut map share the source's 0.503-second beat clock.
  const timedAssetsAt = (frame: number, current: Scene): AssetReq[] => layout(frame).flatMap(panel => {
    const resolved = scheduledResolve(current, panel, plan, frame);
    return resolved ? [{ id: resolved.photo.id, tier: 'L' as const, ...(resolved.sample === undefined ? {} : { sample: resolved.sample }) }] : [];
  });
  const drawTimed = (ctx: Ctx2D, frame: number, current: Scene, get: AssetLookup) => {
    if (frame < FIRST_BEAT_FRAME) {
      base.draw(ctx, frame, current, get);
      return;
    }
    for (const panel of layout(frame)) {
      const resolved = scheduledResolve(current, panel, plan, frame);
      if (!resolved) continue;
      coverPhoto(ctx, get(resolved.photo.id, 'L', resolved.sample), resolved.photo,
        panel.x, panel.y, panel.w, panel.h, 1 + .046 * panel.t);
    }
  };
  return {
    ...base,
    paced: { used: plan.used, clipped: plan.clipped },
    frames: () => plan.total,
    durationFor: () => plan.total / FPS,
    assetsAt(frame, current) {
      return frame < FIRST_BEAT_FRAME ? base.assetsAt(frame, current) : timedAssetsAt(frame, current);
    },
    draw: drawTimed,
  };
}

// These cuts follow the source's uncompressed timeline and 0.503-second beat grid.
function layout(frame: number) {
  const s = frame / FPS;
  if (s < 4.14) return [tile(Math.floor(s / .52), (s % .52) / .52)];
  const beat = Math.floor((s - 5.95) / BEAT_SECONDS);
  const t = ((s - 5.95) / BEAT_SECONDS) - beat;
  if (s < 5.95) return [tile(8 + Math.max(0, Math.floor((s - 4.14) * 7.5)), .5)];
  const base = 22 + beat;
  if ((s >= 9 && s < 12.6) || (s >= 21 && s < 22) || (s >= 25 && s < 26.6) || (s >= 28 && s < 31.1)) {
    // Reveal and then replace individual quadrants on successive beats.
    const first = s < 13 ? 6 : s < 23 ? 30 : s < 27 ? 38 : 44;
    return [tile(21 + first, t), ...Array.from({length: Math.min(4, Math.max(0, beat - first + 1))}, (_, j) => {
      const age = (beat - first - j) % 4;
      return tile(base - age, (age + t) / 4, j % 2 / 2, Math.floor(j / 2) / 2, .5, .5);
    })];
  }
  if ((s >= 15 && s < 17.1) || (s >= 19 && s < 21) || (s >= 36.5 && s < 38.1)) {
    const n = Math.min(3, 1 + (beat % 3));
    return [tile(base - n, t), ...Array.from({length:n}, (_, j) =>
      tile(base - n + 1 + j, t, .06 + j * .255, .035 + j * .29, .41, .39))];
  }
  if ([33,35,39].includes(Math.floor(s))) {
    return [tile(base-1,t),tile(base,t,beat%2*.5,0,.5,1)];
  }
  return [tile(base,t)];
}

function resolve(scene: Scene, p: Panel) {
  const photo = scene.photos[p.index % scene.photos.length]!;
  const sample = photo.samples ? Math.min(photo.samples - 1, Math.floor(photo.samples * p.t)) : undefined;
  return {photo,sample};
}
function paint(ctx: Ctx2D, panels: Panel[], scene: Scene, get: AssetLookup) {
  for (const p of panels) {
    const {photo,sample} = resolve(scene,p);
    coverPhoto(ctx,get(photo.id,'L',sample),photo,p.x,p.y,p.w,p.h,1 + .046 * p.t);
  }
}

const masks = new WeakMap<Ctx2D, OffscreenCanvas | HTMLCanvasElement>();
export const template: Template = {
  id: 'year-dump', soundtrack:'year-dump', stage:{width,height},
  frames: () => SOURCE_FRAMES, durationFor: () => SOURCE_FRAMES / FPS,
  assetsAt(f, scene) {
    return layout(f).map(p => {
      const {photo,sample} = resolve(scene,p);
      return {id:photo.id,tier:'L',sample};
    });
  },
  draw(ctx,f,scene,get) {
    const panels = layout(f);
    if (f < 124) {
      ctx.fillStyle = '#000';
      ctx.fillRect(0,0,width,height);
      let layer = masks.get(ctx);
      if (!layer) {
        layer = typeof OffscreenCanvas === 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(width,height);
        layer.width = width; layer.height = height; masks.set(ctx,layer);
      }
      const mask = layer.getContext('2d') as Ctx2D;
      mask.clearRect(0,0,width,height);
      mask.save();
      mask.translate(360,570);
      const scale = 1 + 14 * ease.inOutCubic((f - 75)/49);
      mask.scale(scale,scale);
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
      paint(mask,panels,scene,get);
      mask.restore();
      ctx.drawImage(layer,0,0);
    } else paint(ctx,panels,scene,get);
  },
};
