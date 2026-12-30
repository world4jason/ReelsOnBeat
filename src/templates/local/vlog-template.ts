import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template, TemplateId } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';

type VlogSpec = {
  id: TemplateId;
  total: number;
  slots: number;
  step: number;
  /** Frame boundaries between rendered scenes. A collage is one scene with multiple photo slots. */
  boundaries: readonly number[];
  openerPhotos: number;
  openerLayout: 'single' | 'three' | 'four';
  titleStyle: 'small-serif' | 'sans' | 'script';
  titleStart: number;
  titleEnd: number;
};

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));

function sampleAt(photo: ScenePhoto, start: number, end: number, frame: number): number | undefined {
  if (!photo.samples) return undefined;
  const progress = clamp((frame - start) / Math.max(1, end - start), 0, .999999);
  return Math.min(photo.samples - 1, Math.floor(progress * photo.samples));
}

function request(photo: ScenePhoto, sample?: number): AssetReq {
  return { id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) };
}

function sceneAt(spec: VlogSpec, frame: number) {
  let index = 0;
  while (index < spec.boundaries.length - 2 && frame >= spec.boundaries[index + 1]!) index++;
  return index;
}

function photoAt(spec: VlogSpec, sceneIndex: number) {
  if (spec.openerLayout !== 'single' && sceneIndex === 0) return -1;
  return spec.openerLayout === 'single' ? sceneIndex : spec.openerPhotos + sceneIndex - 1;
}

function drawTracked(ctx: Ctx2D, text: string, x: number, y: number, spacing: number) {
  const chars = Array.from(text);
  const widths = chars.map(char => ctx.measureText(char).width);
  const total = widths.reduce((sum, width) => sum + width, 0) + spacing * Math.max(0, widths.length - 1);
  let at = x - total / 2;
  chars.forEach((char, index) => {
    ctx.fillText(char, at, y);
    at += widths[index]! + spacing;
  });
}

function drawPhoto(ctx: Ctx2D, image: CanvasImageSource, photo: ScenePhoto,
  frame: number, start: number, end: number, x: number, y: number, width: number, height: number) {
  const progress = clamp((frame - start) / Math.max(1, end - start - 1));
  // Keep the motion restrained so the reference's fast cuts remain readable.
  coverPhoto(ctx, image, photo, x, y, width, height, 1.025 + .025 * ease.inOutCubic(progress));
}

function drawOpening(ctx: Ctx2D, frame: number, spec: VlogSpec, scene: Scene, assets: AssetLookup) {
  const W = 1080, H = 1920;
  ctx.fillStyle = '#08090c';
  ctx.fillRect(0, 0, W, H);
  const end = spec.boundaries[1]!;
  const count = Math.min(spec.openerPhotos, scene.photos.length);
  if (spec.openerLayout === 'single') {
    const photo = scene.photos[0];
    if (photo) drawPhoto(ctx, assets(photo.id, 'L', sampleAt(photo, 0, end, frame)), photo,
      frame, 0, end, 0, 0, W, H);
    return;
  }
  // The first reference uses three cells of a 2×2 collage; the lower-left
  // cell intentionally stays black. The other reference uses all four.
  const cells = spec.openerLayout === 'three'
    ? [[0, 0], [1, 0], [1, 1]] as const
    : [[0, 0], [1, 0], [0, 1], [1, 1]] as const;
  for (let i = 0; i < count; i++) {
    const photo = scene.photos[i]!;
    const [column, row] = cells[i]!;
    drawPhoto(ctx, assets(photo.id, 'L', sampleAt(photo, 0, end, frame)), photo,
      frame, 0, end, column * W / 2, row * H / 2, W / 2, H / 2);
  }
}

function drawTitle(ctx: Ctx2D, title: string, style: VlogSpec['titleStyle']) {
  if (!title.trim()) return;
  const W = 1080, H = 1920;
  ctx.save();
  ctx.fillStyle = 'rgba(255,255,255,.96)';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,.68)';
  ctx.shadowBlur = 8;
  if (style === 'small-serif') {
    ctx.font = '400 40px "Instrument Serif", Georgia, serif';
    drawTracked(ctx, title.toLocaleLowerCase(), W / 2, H * .505, 2.5);
  } else if (style === 'sans') {
    fitText(ctx, title, W / 2, H * .535, {
      size: 42, family: 'Arial, sans-serif', color: 'rgba(255,255,255,.96)', maxWidth: W * .65, weight: 400,
    });
  } else {
    fitText(ctx, title, W / 2, H * .515, {
      size: 92, family: 'Brush Script MT, Segoe Script, cursive', color: 'rgba(255,255,255,.98)', maxWidth: W * .72, weight: 500,
    });
  }
  ctx.restore();
}

/** Reference-based vlog timing. Each photo slot is consumed once; collages use several slots at once. */
export function makeVlogTemplate(spec: VlogSpec): Template & { slots: number; step: number } {
  const sceneCount = spec.openerLayout === 'single' ? spec.slots : 1 + spec.slots - spec.openerPhotos;
  if (spec.boundaries.length !== sceneCount + 1 || spec.boundaries[0] !== 0 || spec.boundaries.at(-1) !== spec.total) {
    throw new Error(`Invalid vlog timing for ${spec.id}`);
  }
  const partial = (count: number) => {
    if (count <= 0) return 0;
    if (count >= spec.slots) return undefined;
    if (spec.openerLayout === 'single') return spec.boundaries[count];
    if (count <= spec.openerPhotos) return spec.boundaries[1];
    return spec.boundaries[count - spec.openerPhotos + 1];
  };
  return {
    id: spec.id,
    soundtrack: spec.id,
    stage: { width: 1080, height: 1920 },
    slots: spec.slots,
    step: spec.step,
    partialFrames: partial,
    frames: () => spec.total,
    durationFor: () => spec.total / FPS,
    assetsAt(frame, scene) {
      if (!scene.photos.length) return [];
      const index = sceneAt(spec, frame);
      const start = spec.boundaries[index]!;
      const end = spec.boundaries[index + 1]!;
      if (index === 0 && spec.openerLayout !== 'single') {
        return scene.photos.slice(0, spec.openerPhotos).map(photo => request(photo, sampleAt(photo, start, end, frame)));
      }
      const photo = scene.photos[photoAt(spec, index)];
      return photo ? [request(photo, sampleAt(photo, start, end, frame))] : [];
    },
    draw(ctx, frame, scene, assets) {
      const W = 1080, H = 1920;
      ctx.fillStyle = '#08090c';
      ctx.fillRect(0, 0, W, H);
      const index = sceneAt(spec, frame);
      const start = spec.boundaries[index]!;
      const end = spec.boundaries[index + 1]!;
      if (index === 0 && spec.openerLayout !== 'single') {
        drawOpening(ctx, frame, spec, scene, assets);
      } else {
        const photo = scene.photos[photoAt(spec, index)];
        if (photo) drawPhoto(ctx, assets(photo.id, 'L', sampleAt(photo, start, end, frame)), photo,
          frame, start, end, 0, 0, W, H);
      }
      if (frame >= spec.titleStart && frame < spec.titleEnd) drawTitle(ctx, scene.title, spec.titleStyle);
    },
  };
}
