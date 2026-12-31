import { ease, FPS } from '../../core/timeline';
import type { AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, displayFont } from '../shared/draw';

/** The reference has 32 photo-bearing shots; the final 0.2s is only a fade. */
export const slots = 32;
export const step = FPS;

const W = 1280;
const H = 720;
const SECONDS = 34.8;
const FRAMES = Math.round(SECONDS * FPS);
const CUTS = [
  0.8, 1.68, 2.6, 4.08, 4.56, 5, 6.64, 7.52, 7.76, 8.32, 9.2, 9.84,
  10.8, 11.76, 12.72, 13.68, 14.44, 14.92, 16.8, 17.76, 19.2, 20.16,
  20.64, 22.08, 22.52, 23.48, 23.96, 24.44, 25.4, 26.12, 31.6, 34.6,
].map((seconds) => Math.round(seconds * FPS));
const BOUNDARIES = [0, ...CUTS, FRAMES];
const END_CARD_START = Math.round(31.6 * FPS);
const BLACKOUT_START = Math.round(34.6 * FPS);

function slotAt(frame: number) {
  const found = BOUNDARIES.findIndex((end, index) => index > 0 && frame < end);
  return Math.max(0, Math.min(slots - 1, found - 1));
}

function shotProgress(frame: number, slot: number) {
  const start = BOUNDARIES[slot]!;
  const end = BOUNDARIES[slot + 1]!;
  return Math.max(0, Math.min(1, (frame - start) / Math.max(1, end - start - 1)));
}

function sampleAt(photo: ScenePhoto, frame: number, slot: number) {
  if (!photo.samples) return undefined;
  return Math.min(photo.samples - 1, Math.floor(shotProgress(frame, slot) * photo.samples));
}

function verticalCopy(
  ctx: Ctx2D,
  value: string,
  family: string,
  x: number,
  centerY: number,
  maxHeight: number,
  size: number,
  color: string,
) {
  const chars = Array.from(value.trim());
  if (!chars.length) return;
  const spacing = Math.min(size * 1.1, maxHeight / chars.length);
  const fontSize = Math.min(size, spacing * 0.82);
  ctx.save();
  ctx.font = `800 ${fontSize}px ${family}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.shadowColor = 'rgba(0,0,0,.68)';
  ctx.shadowBlur = 9;
  ctx.shadowOffsetY = 2;
  const firstY = centerY - (chars.length - 1) * spacing / 2;
  chars.forEach((char, index) => ctx.fillText(char, x, firstY + index * spacing));
  ctx.restore();
}

function paintPhoto(
  ctx: Ctx2D,
  photo: ScenePhoto,
  frame: number,
  slot: number,
  get: Parameters<Template['draw']>[3],
) {
  const progress = shotProgress(frame, slot);
  // 26.12-31.6s is one continuous whip-pan/zoom around the tower in the
  // reference; a still needs a much stronger pan and push to avoid a
  // 5.5s freeze. Other shots get a modest push-in.
  const longShot = slot === slots - 2;
  const drift = longShot
    ? (progress - 0.5) * W * 0.09
    : Math.sin(progress * Math.PI) * W * 0.012;
  const dy = longShot ? (0.5 - progress) * H * 0.03 : 0;
  const zoom = longShot
    ? 1.04 + 0.2 * ease.inOutCubic(progress)
    : 1.04 + 0.05 * ease.inOutCubic(progress);
  const bleedX = longShot ? 0.06 : 0.025;
  const bleedY = longShot ? 0.03 : 0.025;
  ctx.save();
  ctx.translate(drift, dy);
  const sample = sampleAt(photo, frame, slot);
  coverPhoto(
    ctx,
    get(photo.id, 'L', sample),
    photo,
    -W * bleedX,
    -H * bleedY,
    W * (1 + bleedX * 2),
    H * (1 + bleedY * 2),
    zoom,
  );
  ctx.restore();
}

function drawPoster(
  ctx: Ctx2D, scene: Scene, frame: number, ending: boolean, openingVariant: number,
  photo: ScenePhoto | undefined, get: Parameters<Template['draw']>[3],
) {
  const localFrame = ending ? frame - END_CARD_START : frame;
  const fadeIn = ease.smooth(localFrame / Math.max(1, FPS * 0.18));
  const duration = ending ? BLACKOUT_START - END_CARD_START : Math.round(2.6 * FPS);
  const fadeOut = ending
    ? 1 - ease.smooth((localFrame - (duration - FPS * 0.32)) / (FPS * 0.32))
    : 1;
  const alpha = Math.max(0, Math.min(1, fadeIn * fadeOut));
  if (alpha <= 0) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  // Printed vermilion disc and restrained ink texture echo the source poster.
  const posterTint = ending
    ? 'rgba(5,8,14,.32)'
    : [ 'rgba(175,62,34,.38)', 'rgba(5,8,17,.52)', 'rgba(38,99,148,.54)' ][openingVariant] ?? 'rgba(5,8,14,.2)';
  ctx.fillStyle = posterTint;
  ctx.fillRect(0, 0, W, H);
  // The reference disc sits behind the tower subject; an opaque disc would
  // bury an arbitrary user photo, so the disc becomes a ringed circular
  // window that redraws the aligned photo at full strength without double-scale ghosting.
  const discColor = ending ? '#d62b25' : openingVariant === 1 ? '#bf3933' : '#edcf83';
  const discRadius = ending ? 206 : openingVariant === 1 ? 184 : 211;
  if (photo) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(W * 0.5, H * 0.48, discRadius - 7, 0, Math.PI * 2);
    ctx.clip();
    paintPhoto(ctx, photo, frame, slotAt(frame), get);
    ctx.restore();
  }
  ctx.fillStyle = discColor;
  ctx.globalAlpha = alpha * 0.10;
  ctx.beginPath();
  ctx.arc(W * 0.5, H * 0.48, discRadius, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = discColor;
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.arc(W * 0.5, H * 0.48, discRadius, 0, Math.PI * 2);
  ctx.stroke();

  // Fine printed stripes give the blue poster beat its distinctive graphic texture.
  ctx.save();
  ctx.globalAlpha = ending ? 0.11 : openingVariant === 2 ? 0.2 : 0.08;
  ctx.fillStyle = ending ? '#ffe3b4' : openingVariant === 2 ? '#d7ebfa' : '#ffe3b4';
  const stripeSpacing = openingVariant === 2 && !ending ? 25 : 42;
  for (let x = 0; x < W; x += stripeSpacing) {
    const stripeWidth = x % (stripeSpacing * 3) === 0 ? 3 : 1;
    ctx.fillRect(x, 0, stripeWidth, H);
  }
  ctx.restore();

  const vignette = ctx.createRadialGradient(W * 0.5, H * 0.48, 90, W * 0.5, H * 0.48, W * 0.72);
  vignette.addColorStop(0, 'rgba(0,0,0,0)');
  vignette.addColorStop(1, 'rgba(0,0,0,.54)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, W, H);

  // Japanese-poster inspired vertical type remains editable through the two copy fields.
  verticalCopy(ctx, scene.title, displayFont(scene), W * 0.18, H * 0.5, H * 0.78, ending ? 134 : 156, '#fff0d5');
  verticalCopy(ctx, scene.subtitle, displayFont(scene), W * 0.82, H * 0.5, H * 0.78, ending ? 134 : 156, '#fff0d5');

  ctx.restore();
}

function photoAt(scene: Scene, frame: number) {
  if (!scene.photos.length) return undefined;
  return scene.photos[Math.min(slotAt(frame), scene.photos.length - 1)];
}

function imageRequest(photo: ScenePhoto): AssetReq {
  return { id: photo.id, tier: 'L' };
}

export const template: Template = {
  id: 'osaka-neon',
  soundtrack: 'osaka-neon',
  stage: { width: W, height: H },
  frames: () => FRAMES,
  durationFor: () => SECONDS,
  partialFrames(count) {
    if (count >= slots) return undefined;
    const filled = Math.max(0, Math.min(slots, Math.floor(count)));
    return filled ? BOUNDARIES[filled]! : 0;
  },
  assetsAt(frame, scene) {
    const photo = photoAt(scene, frame);
    if (!photo) return [];
    const slot = slotAt(frame);
    const sample = sampleAt(photo, frame, slot);
    return [{ ...imageRequest(photo), ...(sample === undefined ? {} : { sample }) }];
  },
  draw(ctx, frame, scene, get) {
    ctx.fillStyle = '#07090e';
    ctx.fillRect(0, 0, W, H);
    const photo = photoAt(scene, frame);
    if (photo) {
      paintPhoto(ctx, photo, frame, slotAt(frame), get);
      ctx.fillStyle = 'rgba(5,8,14,.12)';
      ctx.fillRect(0, 0, W, H);
    }

    if (frame < Math.round(2.6 * FPS)) drawPoster(ctx, scene, frame, false, slotAt(frame), photo, get);
    else if (frame >= END_CARD_START && frame < BLACKOUT_START) drawPoster(ctx, scene, frame, true, 0, photo, get);
    else if (frame >= BLACKOUT_START) {
      ctx.fillStyle = `rgba(0,0,0,${ease.smooth((frame - BLACKOUT_START) / Math.max(1, FRAMES - BLACKOUT_START - 1))})`;
      ctx.fillRect(0, 0, W, H);
    }
  },
};

/**
 * Overlay for appended extension beats (photos beyond the 32 reference
 * slots): keep the neon poster identity instead of plain slideshow frames,
 * and fade to black over the final frames like the reference ending.
 */
export function drawExtensionOverlay(
  ctx: Ctx2D, scene: Scene, beatProgress: number, framesLeft: number,
) {
  void beatProgress;
  ctx.save();
  ctx.fillStyle = 'rgba(5,8,14,.18)';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#d62b25';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.arc(W * 0.5, H * 0.48, 206, 0, Math.PI * 2);
  ctx.stroke();
  ctx.globalAlpha = 0.10;
  ctx.fillStyle = '#d62b25';
  ctx.beginPath();
  ctx.arc(W * 0.5, H * 0.48, 206, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  verticalCopy(ctx, scene.title, displayFont(scene), W * 0.18, H * 0.5, H * 0.78, 134, '#fff0d5');
  verticalCopy(ctx, scene.subtitle, displayFont(scene), W * 0.82, H * 0.5, H * 0.78, 134, '#fff0d5');
  if (framesLeft < FPS * 0.2) {
    ctx.fillStyle = `rgba(0,0,0,${1 - Math.max(0, framesLeft) / (FPS * 0.2)})`;
    ctx.fillRect(0, 0, W, H);
  }
}
