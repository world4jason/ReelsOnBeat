import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, Ctx2D, Scene, ScenePhoto, Template, TemplateId } from '../contract';
import type { ReferenceCadence, ReferencePlan } from '../reference-extension';
import {
  BLACKOUT_START, END_CARD_START, FRAMES, sampleAt, shotProgress, slotAt, slots, template as wide,
} from '../local/osaka-neon';
import { coverPhoto, displayFont } from './draw';
import {
  duotone, MONTAGE, OPENING_END, openingSlots, openingSpan, type Panel, panelsAt, sourceFrame,
  TINT_END, TINTS, TRIPTYCH_EDGES,
} from './osaka-opening';

/**
 * Osaka Neon turned a quarter for 9:16. The landscape cut puts its lettering left and right of the sun
 * and tears the frame into columns; here the lettering sits above and below it and the tears run across.
 * Timing, media order and colours all come from the landscape cut.
 */
const W = 1080;
const H = 1920;
/** fill: crop the photo to cover its area. stretch: show the whole photo, scaled unevenly to its area. */
export type PhotoFit = 'fill' | 'stretch';

const SUN = { x: W / 2, y: H * 0.485 };
const ROWS = { top: H * 0.17, bottom: H * 0.8, inner: 222 };
const GLYPH = { size: 310, tall: 1.16, maxWidth: W * 0.92 };
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const mix = (from: number, to: number, p: number) => from + (to - from) * p;
/** Panel edges come from a 384 px proof of the landscape frame, whose width maps to our height. */
const py = (proof: number) => proof / 384 * H;

function paint(
  ctx: Ctx2D, fit: PhotoFit, image: CanvasImageSource, photo: ScenePhoto,
  x: number, y: number, width: number, height: number, zoom: number,
) {
  if (fit === 'fill') {
    coverPhoto(ctx, image, photo, x, y, width, height, zoom);
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.drawImage(image, x - width * (zoom - 1) / 2, y - height * (zoom - 1) / 2, width * zoom, height * zoom);
  ctx.restore();
}

type Painter = (slot: number, x: number, y: number, width: number, height: number, zoom: number) => boolean;

function painterFor(ctx: Ctx2D, fit: PhotoFit, scene: Scene, frame: number, get: AssetLookup): Painter {
  return (slot, x, y, width, height, zoom) => {
    const photo = scene.photos[slot];
    if (!photo) return false;
    paint(ctx, fit, get(photo.id, 'L', sampleAt(photo, frame, slot)), photo, x, y, width, height, zoom);
    return true;
  };
}

/** One line of poster lettering. `away` moves each glyph off its own side, 0 at rest and 1 gone. */
function lettering(
  ctx: Ctx2D, scene: Scene, value: string, side: -1 | 1, color: string, away: (order: number) => number,
) {
  const chars = Array.from(value.trim());
  if (!chars.length) return;
  ctx.save();
  ctx.font = `900 ${GLYPH.size}px ${displayFont(scene)}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const widths = chars.map(char => ctx.measureText(char).width * 1.02);
  const total = widths.reduce((sum, width) => sum + width, 0);
  const fit = Math.min(1, GLYPH.maxWidth / total);
  ctx.fillStyle = color;
  // No system face is as heavy as the poster lettering, so an outline adds the weight.
  ctx.strokeStyle = color;
  ctx.lineWidth = GLYPH.size * 0.03;
  ctx.lineJoin = 'round';
  let left = W / 2 - total * fit / 2;
  chars.forEach((char, index) => {
    const x = left + widths[index]! * fit / 2;
    left += widths[index]! * fit;
    const offset = away(index * 3 / chars.length);
    if (offset >= 1) return;
    ctx.save();
    ctx.translate(x, (side < 0 ? ROWS.top : ROWS.bottom) + side * offset * H * 0.34);
    ctx.scale(fit, fit * GLYPH.tall);
    ctx.strokeText(char, 0, 0);
    ctx.fillText(char, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}

/** The small romaji line belongs to the original place names, so custom titles go without it. */
function romaji(ctx: Ctx2D, value: string, name: string, line: string, y: number, t: number, color: string) {
  if (value.trim() !== name) return;
  const typed = Math.floor(Math.min(clamp((t - 6) / 6), 1 - clamp((t - 56) / 4)) * line.length);
  if (typed <= 0) return;
  ctx.save();
  ctx.font = '700 32px Figtree, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  const gap = 560 / (line.length - 1);
  Array.from(line).slice(0, typed).forEach((char, index) => ctx.fillText(char, W / 2 - 280 + index * gap, y));
  ctx.restore();
}

function drawPoster(ctx: Ctx2D, scene: Scene, frame: number, photo: Painter) {
  const variant = openingSlots(frame)[0]!;
  const t = sourceFrame(frame);
  const push = variant === 0 ? 1.03 + 0.24 * (1 - ease.outCubic(clamp(t / 10)))
    : variant === 1 ? mix(1.03, 1.08, clamp((t - 20) / 22))
      : 1.03 + 0.24 * clamp((t - 60) / 5) ** 2;
  photo(variant, 0, 0, W, H, push);
  if (variant === 1) {
    ctx.fillStyle = 'rgba(4,4,10,.3)';
    ctx.fillRect(0, 0, W, H);
  } else {
    const first = variant === 0;
    const grow = first ? clamp(t / 19) : clamp((t - 42) / 22);
    const radius = first ? mix(190, 348, 1 - (1 - grow) ** 2.2) : mix(325, 262, grow);
    const paper = ctx.createLinearGradient(0, 0, 0, H);
    const stops = first ? ['#ff6a48', '#ffb06a', '#ee4c30'] : ['#2674ad', '#2bb8e2', '#2283a6'];
    stops.forEach((color, index) => paper.addColorStop([0, 0.47, 1][index]!, color));
    const ink = first ? '#4a0a12' : '#0b2b3a';
    // Outside the sun first, then the sun, so the photo reads as ink over a solid disc.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.arc(SUN.x, SUN.y, radius, 0, Math.PI * 2, true);
    ctx.clip('evenodd');
    duotone(ctx, paper, ink, 1, '#c4c4c4', W, H);
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.arc(SUN.x, SUN.y, radius, 0, Math.PI * 2);
    ctx.clip();
    duotone(ctx, first ? '#fff8ac' : '#ffda92', ink, 1, '#e2e2e2', W, H);
    ctx.restore();
  }
  const color = ['#86071c', '#fdf4dc', '#f6f5f0'][variant]!;
  const away = (order: number) => Math.max(
    1 - ease.outCubic(clamp((t + 0.4 - order * 1.5) / 5)),
    clamp((t - 54.6 - (3 - order) * 1.2) / 6) ** 2,
  );
  lettering(ctx, scene, scene.title, -1, color, away);
  lettering(ctx, scene, scene.subtitle, 1, color, away);
  romaji(ctx, scene.title, '通天閣', 'TSUTENKAKU', ROWS.top + ROWS.inner, t, color);
  romaji(ctx, scene.subtitle, '新世界', 'SHINSEKAI', ROWS.bottom - ROWS.inner, t, color);
}

/** A hand-torn edge running across the frame. The offsets are fixed, so preview and export agree. */
function tornEdge(ctx: Ctx2D, y: number, seed: number, reverse = false) {
  const steps = 40;
  for (let index = 0; index <= steps; index++) {
    const step = reverse ? steps - index : index;
    const jitter = Math.sin(step * 2.7 + seed * 78.233) * 6 + Math.sin(step * 0.4 + seed) * 4;
    ctx.lineTo(step / steps * (W + 20) - 10, y + jitter);
  }
}

function drawBand(ctx: Ctx2D, panel: Panel, photo: Painter, progress: number) {
  if (panel.right - panel.left < 1) return;
  const top = panel.left <= 0 ? -16 : py(panel.left);
  const bottom = panel.right >= 384 ? H + 16 : py(panel.right);
  const outline = () => {
    ctx.beginPath();
    tornEdge(ctx, top, panel.from);
    tornEdge(ctx, bottom, panel.to, true);
    ctx.closePath();
  };
  const y = py(panel.from) - 18;
  ctx.save();
  outline();
  ctx.clip();
  // The photo keeps its place while the band opens over it.
  const drawn = photo(panel.slot, 0, y, W, py(panel.to) + 18 - y, 1.03 + 0.04 * progress);
  if (drawn && panel.tint) duotone(ctx, panel.tint.light, panel.tint.shadow, 1, undefined, W, H);
  ctx.restore();
  if (!drawn) return;
  ctx.save();
  ctx.strokeStyle = '#080506';
  ctx.lineWidth = 10;
  outline();
  ctx.stroke();
  ctx.restore();
}

function drawOpening(ctx: Ctx2D, scene: Scene, frame: number, photo: Painter) {
  if (frame < MONTAGE) {
    drawPoster(ctx, scene, frame, photo);
    return;
  }
  const progress = clamp((frame - MONTAGE) / (OPENING_END - MONTAGE));
  if (frame < openingSpan(3).end) photo(3, 0, 0, W, H, 1.03 + 0.04 * progress);
  for (const panel of panelsAt(frame)) drawBand(ctx, panel, photo, progress);
}

/** The first full shot after the triptych starts in its three inks and clears to natural colour. */
function drawTintRelease(ctx: Ctx2D, frame: number) {
  if (frame < OPENING_END || frame >= TINT_END) return;
  const alpha = 1 - (frame - OPENING_END) / (TINT_END - OPENING_END);
  TINTS.forEach((tint, index) => {
    const top = py(TRIPTYCH_EDGES[index]!);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, top, W, py(TRIPTYCH_EDGES[index + 1]!) - top);
    ctx.clip();
    duotone(ctx, tint.light, tint.shadow, alpha, undefined, W, H);
    ctx.restore();
  });
}

function drawShot(ctx: Ctx2D, slot: number, progress: number, photo: Painter) {
  const eased = ease.inOutCubic(progress);
  // The 5.5 s shot before the end card travels further, so a still does not look frozen.
  const long = slot === slots - 2;
  const dx = long ? (progress - 0.5) * W * 0.05 : Math.sin(progress * Math.PI) * W * 0.012;
  const dy = long ? (0.5 - progress) * H * 0.06 : 0;
  const bleedX = long ? 0.035 : 0.025;
  const bleedY = long ? 0.045 : 0.025;
  ctx.save();
  ctx.translate(dx, dy);
  photo(slot, -W * bleedX, -H * bleedY, W * (1 + bleedX * 2), H * (1 + bleedY * 2),
    long ? 1.04 + 0.2 * eased : 1.04 + 0.05 * eased);
  ctx.restore();
}

function drawEndCard(ctx: Ctx2D, scene: Scene, frame: number, slot: number, photo: Painter) {
  const local = frame - END_CARD_START;
  const length = BLACKOUT_START - END_CARD_START;
  const alpha = clamp(ease.smooth(clamp(local / (FPS * 0.18)))
    * (1 - ease.smooth(clamp((local - (length - FPS * 0.32)) / (FPS * 0.32)))));
  if (alpha <= 0) return;
  const radius = 340;
  const disc = (size: number) => {
    ctx.beginPath();
    ctx.arc(SUN.x, SUN.y, size, 0, Math.PI * 2);
  };
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(5,8,14,.32)';
  ctx.fillRect(0, 0, W, H);
  // The sun is a clear window, so it never buries the subject of an arbitrary photo.
  ctx.save();
  disc(radius - 9);
  ctx.clip();
  drawShot(ctx, slot, shotProgress(frame, slot), photo);
  ctx.restore();
  ctx.fillStyle = '#d62b25';
  ctx.globalAlpha = alpha * 0.1;
  disc(radius);
  ctx.fill();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = '#d62b25';
  ctx.lineWidth = 18;
  disc(radius);
  ctx.stroke();

  ctx.globalAlpha = alpha * 0.11;
  ctx.fillStyle = '#ffe3b4';
  const spacing = 54;
  for (let index = 0; index * spacing < H; index++) ctx.fillRect(0, index * spacing, W, index % 3 === 0 ? 4 : 1.5);
  ctx.globalAlpha = alpha;
  const vignette = ctx.createRadialGradient(SUN.x, SUN.y, 200, SUN.x, SUN.y, H * 0.62);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,.54)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);

  ctx.shadowColor = 'rgba(0,0,0,.68)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 3;
  lettering(ctx, scene, scene.title, -1, '#fff0d5', () => 0);
  lettering(ctx, scene, scene.subtitle, 1, '#fff0d5', () => 0);
  ctx.restore();
}

export function osakaTall(id: TemplateId, fit: PhotoFit): Template {
  return {
    ...wide,
    id,
    stage: { width: W, height: H },
    draw(ctx, frame, scene, get) {
      ctx.fillStyle = '#07090e';
      ctx.fillRect(0, 0, W, H);
      const photo = painterFor(ctx, fit, scene, frame, get);
      if (frame < OPENING_END) {
        drawOpening(ctx, scene, frame, photo);
        return;
      }
      const slot = Math.min(slotAt(frame), scene.photos.length - 1);
      if (slot >= 0) {
        drawShot(ctx, slot, shotProgress(frame, slot), photo);
        ctx.fillStyle = 'rgba(5,8,14,.12)';
        ctx.fillRect(0, 0, W, H);
        drawTintRelease(ctx, frame);
      }
      if (frame >= BLACKOUT_START) {
        ctx.fillStyle = `rgba(0,0,0,${ease.smooth((frame - BLACKOUT_START) / Math.max(1, FRAMES - BLACKOUT_START - 1))})`;
        ctx.fillRect(0, 0, W, H);
      } else if (frame >= END_CARD_START && slot >= 0) drawEndCard(ctx, scene, frame, slot, photo);
    },
  };
}

/** The long tower shot and the end card always close the cut, however many items are added. */
const TAIL_SLOTS = 2;
const HEAD_SLOTS = slots - TAIL_SLOTS;
const INSERT_AT = Math.round(26.12 * FPS);
/** A still moment of the end card, where a few spare frames can wait for the minute mark. */
const HOLD_AT = END_CARD_START + 50;
/** Two beats of the song: the spacing of most full-screen cuts in the reference. */
const STEP = 0.96 * FPS;

/** Added items continue the full-screen cuts on the beat, before the closing tower shot and end card. */
function extendTall(base: Template, plan: ReferencePlan, fit: PhotoFit): Template {
  const count = plan.extra.length;
  const inserted = Math.round(count * STEP);
  const tailStart = INSERT_AT + inserted;
  const spare = plan.frames - FRAMES - inserted;
  const cutAt = (index: number) => INSERT_AT + Math.round(index * STEP);
  const nativeFrame = (frame: number) => {
    if (frame < INSERT_AT) return frame;
    const tail = frame - inserted;
    return tail < HOLD_AT ? tail : Math.max(HOLD_AT, tail - spare);
  };
  const nativeScene = (scene: Scene): Scene => ({
    ...scene, photos: [...scene.photos.slice(0, HEAD_SLOTS), ...scene.photos.slice(plan.used - TAIL_SLOTS, plan.used)],
  });
  const added = (frame: number) => {
    if (frame < INSERT_AT || frame >= tailStart) return undefined;
    let index = Math.min(count - 1, Math.floor((frame - INSERT_AT) / STEP));
    if (index + 1 < count && frame >= cutAt(index + 1)) index++;
    if (frame < cutAt(index)) index--;
    const start = cutAt(index);
    return { slot: HEAD_SLOTS + index, progress: clamp((frame - start) / Math.max(1, cutAt(index + 1) - start - 1)) };
  };
  return {
    ...base,
    paced: { used: plan.used, clipped: plan.clipped },
    frames: () => plan.frames,
    durationFor: () => plan.frames / FPS,
    assetsAt(frame, scene) {
      const shot = added(frame);
      if (!shot) return base.assetsAt(nativeFrame(frame), nativeScene(scene));
      const photo = scene.photos[shot.slot];
      return photo ? [{ id: photo.id, tier: 'L' }] : [];
    },
    draw(ctx, frame, scene, get, pixelScale) {
      const shot = added(frame);
      if (!shot) {
        base.draw(ctx, nativeFrame(frame), nativeScene(scene), get, pixelScale);
        return;
      }
      ctx.fillStyle = '#07090e';
      ctx.fillRect(0, 0, W, H);
      drawShot(ctx, 0, shot.progress, (_, x, y, width, height, zoom) => {
        const photo = scene.photos[shot.slot];
        if (!photo) return false;
        paint(ctx, fit, get(photo.id, 'L'), photo, x, y, width, height, zoom);
        return true;
      });
      ctx.fillStyle = 'rgba(5,8,14,.12)';
      ctx.fillRect(0, 0, W, H);
    },
  };
}

export function osakaTallCadence(fit: PhotoFit): ReferenceCadence {
  return { slots, step: STEP, plainExtension: true, extend: (base, plan) => extendTall(base, plan, fit) };
}
