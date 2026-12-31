import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template, TemplateId } from '../contract';
import { fillGrid, removeGrid, type Box, type Layer } from '../shared/beat-panels';
import { coverPhoto, fitText } from '../shared/draw';
import { sampleAtVideoFrame } from '../shared/video-timing';

type GridOpener = {
  /** Clockwise entry frames for the four 2×2 cells: TL, TR, BR, BL. */
  enterFrames: readonly [number, number, number, number];
  /**
   * Optional clockwise peel-away frames (TL, TR, BR, BL) uncovering a 5th
   * full-frame reveal shot underneath the 2×2 collage.
   */
  revealFrames?: readonly [number, number, number, number];
};

type FlashTransition = {
  /** First frame of the warm film-burn flash (inclusive). */
  start: number;
  /** Peak overexposure frame of the flash. */
  peak: number;
  /** First frame after the flash ends (exclusive). */
  end: number;
};

type VlogSpec = {
  id: TemplateId;
  total: number;
  slots: number;
  step: number;
  /** Frame boundaries between rendered scenes. The opener (scene 0) may use 4 or 5 slots. */
  boundaries: readonly number[];
  opener?: GridOpener;
  titleStyle: 'small-serif' | 'sans' | 'script';
  titleStart: number;
  titleEnd: number;
  flash?: FlashTransition;
  outroFadeFrames?: number;
};

const W = 1080;
const H = 1920;
const CLOCKWISE: readonly [Box, Box, Box, Box] = [
  [0, 0, .5, .5],
  [.5, 0, .5, .5],
  [.5, .5, .5, .5],
  [0, .5, .5, .5],
];

const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value));

function openerSlotCount(spec: VlogSpec): number {
  if (!spec.opener) return 1;
  return spec.opener.revealFrames ? 5 : 4;
}

function sampleAt(photo: ScenePhoto, start: number, frame: number): number | undefined {
  return sampleAtVideoFrame(photo, frame - start);
}

function request(photo: ScenePhoto, sample?: number): AssetReq {
  return { id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) };
}

function sceneAt(spec: VlogSpec, frame: number) {
  const at = Math.floor(frame);
  let index = 0;
  while (index < spec.boundaries.length - 2 && at >= spec.boundaries[index + 1]!) index++;
  return index;
}

function photoAt(spec: VlogSpec, sceneIndex: number) {
  if (spec.opener && sceneIndex === 0) return -1;
  return spec.opener ? openerSlotCount(spec) + sceneIndex - 1 : sceneIndex;
}

function openingLayers(opener: GridOpener, frame: number): Layer[] {
  const at = Math.floor(frame);
  const entered = opener.enterFrames.filter(cue => at >= cue).length;
  if (entered === 0) return [];
  const revealed = opener.revealFrames ? opener.revealFrames.filter(cue => at >= cue).length : 0;
  if (revealed === 0) return fillGrid(CLOCKWISE, entered - 1).filter(layer => layer.slot >= 0);
  return removeGrid(CLOCKWISE, CLOCKWISE, revealed);
}

function openingSlotRange(opener: GridOpener, slot: number, openingEnd: number): readonly [number, number] {
  if (slot < 4) {
    const start = opener.enterFrames[slot]!;
    const end = opener.revealFrames ? opener.revealFrames[slot]! : openingEnd;
    return [start, end];
  }
  return [opener.revealFrames![0]!, openingEnd];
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
  // Keep still motion restrained so fast cuts stay readable, and avoid extra zoom on clips.
  const zoom = photo.samples ? 1 : 1.025 + .025 * ease.inOutCubic(progress);
  coverPhoto(ctx, image, photo, x, y, width, height, zoom);
}

function drawOpening(ctx: Ctx2D, frame: number, opener: GridOpener, openingEnd: number, scene: Scene, assets: AssetLookup) {
  const layers = openingLayers(opener, frame);
  const revealClips = layers.filter(layer => layer.clip).map(layer => layer.clip!);
  if (revealClips.length) {
    const photo = scene.photos[4];
    if (photo) {
      const [slotStart, slotEnd] = openingSlotRange(opener, 4, openingEnd);
      // Clip the revealed quadrants in a single path so the full-frame image stays seamless.
      ctx.save();
      ctx.beginPath();
      for (const [cx, cy, cw, ch] of revealClips) ctx.rect(cx * W, cy * H, cw * W, ch * H);
      ctx.clip();
      drawPhoto(ctx, assets(photo.id, 'L', sampleAt(photo, slotStart, frame)), photo,
        frame, slotStart, slotEnd, 0, 0, W, H);
      ctx.restore();
    }
  }
  for (const layer of layers) {
    if (layer.clip) continue;
    const photo = scene.photos[layer.slot];
    if (!photo) continue;
    const [slotStart, slotEnd] = openingSlotRange(opener, layer.slot, openingEnd);
    const [bx, by, bw, bh] = layer.box;
    drawPhoto(ctx, assets(photo.id, 'L', sampleAt(photo, slotStart, frame)), photo,
      frame, slotStart, slotEnd, bx * W, by * H, bw * W, bh * H);
  }
}

function drawTitle(ctx: Ctx2D, title: string, style: VlogSpec['titleStyle']) {
  if (!title.trim()) return;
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
    fitText(ctx, title, W / 2, H * .505, {
      size: 42, family: 'Arial, sans-serif', color: 'rgba(255,255,255,.96)', maxWidth: W * .65, weight: 400,
    });
  } else {
    fitText(ctx, title, W / 2, H * .50, {
      size: 92, family: 'Brush Script MT, Segoe Script, cursive', color: 'rgba(255,255,255,.98)', maxWidth: W * .72, weight: 500,
    });
  }
  ctx.restore();
}

function drawFilmBurn(ctx: Ctx2D, frame: number, flash: FlashTransition) {
  if (frame < flash.start || frame >= flash.end) return;
  const strength = frame <= flash.peak
    ? clamp((frame - flash.start + 1) / Math.max(1, flash.peak - flash.start + 1))
    : clamp((flash.end - frame) / Math.max(1, flash.end - flash.peak));
  if (strength <= 0) return;

  const progress = clamp((frame - flash.start) / Math.max(1, flash.end - flash.start - 1));
  ctx.save();
  ctx.globalCompositeOperation = 'screen';

  const wash = ctx.createLinearGradient(0, 0, W, H);
  wash.addColorStop(0, `rgba(255, 92, 24, ${0.78 * strength})`);
  wash.addColorStop(0.45, `rgba(255, 166, 56, ${0.88 * strength})`);
  wash.addColorStop(1, `rgba(235, 68, 16, ${0.82 * strength})`);
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, W, H);

  const cx = W * (0.28 + 0.44 * progress);
  const cy = H * (0.38 + 0.16 * Math.sin(Math.PI * progress));
  const bloom = ctx.createRadialGradient(cx, cy, 24, cx, cy, W * 1.15);
  bloom.addColorStop(0, `rgba(255, 246, 196, ${0.95 * strength})`);
  bloom.addColorStop(0.45, `rgba(255, 168, 48, ${0.65 * strength})`);
  bloom.addColorStop(1, 'rgba(255, 90, 20, 0)');
  ctx.fillStyle = bloom;
  ctx.fillRect(0, 0, W, H);

  const peakVeil = Math.pow(strength, 2.4) * 0.92;
  if (peakVeil > 0.01) {
    ctx.globalCompositeOperation = 'source-over';
    ctx.fillStyle = `rgba(255, 246, 214, ${peakVeil})`;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

function drawOutroFade(ctx: Ctx2D, frame: number, spec: VlogSpec, scene: Scene) {
  const fadeFrames = spec.outroFadeFrames ?? 0;
  if (!fadeFrames) return;
  const remaining = scene.remainingFrames ?? (spec.total - frame);
  if (remaining > fadeFrames) return;
  const fade = ease.smooth(clamp((fadeFrames - remaining + 1) / fadeFrames));
  if (fade <= 0) return;
  ctx.fillStyle = `rgba(0,0,0,${fade})`;
  ctx.fillRect(0, 0, W, H);
}

/** Reference-based vlog timing. Each photo slot is consumed once; collages use several slots at once. */
export function makeVlogTemplate(spec: VlogSpec): Template & { slots: number; step: number } {
  const openerSlots = openerSlotCount(spec);
  const sceneCount = spec.opener ? 1 + spec.slots - openerSlots : spec.slots;
  if (spec.boundaries.length !== sceneCount + 1 || spec.boundaries[0] !== 0 || spec.boundaries.at(-1) !== spec.total) {
    throw new Error(`Invalid vlog timing for ${spec.id}`);
  }
  const partial = (count: number) => {
    if (count <= 0) return 0;
    if (count >= spec.slots) return undefined;
    if (!spec.opener) return spec.boundaries[count];
    if (spec.opener.revealFrames) {
      if (count < 4) return spec.opener.enterFrames[count]!;
      if (count === 4) return spec.opener.revealFrames[0]!;
      return spec.boundaries[count - openerSlots + 1];
    }
    if (count <= 4) return spec.boundaries[1];
    return spec.boundaries[count - openerSlots + 1];
  };
  return {
    id: spec.id,
    soundtrack: spec.id,
    stage: { width: W, height: H },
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
      if (index === 0 && spec.opener) {
        const seen = new Set<number>();
        const requests: AssetReq[] = [];
        for (const layer of openingLayers(spec.opener, frame)) {
          if (seen.has(layer.slot)) continue;
          seen.add(layer.slot);
          const photo = scene.photos[layer.slot];
          if (!photo) continue;
          const [slotStart] = openingSlotRange(spec.opener, layer.slot, end);
          requests.push(request(photo, sampleAt(photo, slotStart, frame)));
        }
        return requests;
      }
      const photo = scene.photos[photoAt(spec, index)];
      return photo ? [request(photo, sampleAt(photo, start, frame))] : [];
    },
    draw(ctx, frame, scene, assets) {
      ctx.fillStyle = '#08090c';
      ctx.fillRect(0, 0, W, H);
      const index = sceneAt(spec, frame);
      const start = spec.boundaries[index]!;
      const end = spec.boundaries[index + 1]!;
      if (index === 0 && spec.opener) {
        drawOpening(ctx, frame, spec.opener, end, scene, assets);
      } else {
        const photo = scene.photos[photoAt(spec, index)];
        if (photo) drawPhoto(ctx, assets(photo.id, 'L', sampleAt(photo, start, frame)), photo,
          frame, start, end, 0, 0, W, H);
      }
      if (frame >= spec.titleStart && frame < spec.titleEnd) drawTitle(ctx, scene.title, spec.titleStyle);
      if (spec.flash) drawFilmBurn(ctx, frame, spec.flash);
      drawOutroFade(ctx, frame, spec, scene);
    },
  };
}
