import { ease } from '../../core/timeline';
import type { Ctx2D, ScenePhoto } from '../contract';
import { coverPhoto } from '../shared/draw';

/** First frame of the credits. The opening keeps this length in every version. */
export const INTRO = 171;

const W = 1080;
const H = 1920;
const FONT = 'Anton, Impact, "Arial Black", sans-serif';
const SIZE = 322;
const SPACING = 12;
const CENTER = 526;
const BASELINE = 1095;
const MAX_WIDTH = 900;

// The last digit rolls through the five previous years and one blank step.
const PITCH = 489;
const LOOP = 6.77;
const REEL = { top: 678, bottom: 1242, start: 8, solid: 22, settle: 72, stop: 77, overshoot: 0.12 };

const ZOOM_START = 118;
const FILL_START = 147;
const FILL_END = 152;
const FADE_START = 162;

// A point inside a thick stroke of each Anton digit, in em from its left edge
// and baseline. Zooming around it fills the frame with the photo.
const STROKES: readonly (readonly [number, number])[] = [
  [0.386, 0.43], [0.196, 0.43], [0.148, 0.109], [0.293, 0.468], [0.351, 0.208],
  [0.136, 0.765], [0.405, 0.26], [0.363, 0.757], [0.128, 0.73], [0.378, 0.443],
];

const clip = (value: number) => Math.max(0, Math.min(1, value));

/** Reel position measured from the reference: 6 is the final digit at rest. */
function reelAt(frame: number) {
  const { settle, stop, overshoot } = REEL;
  if (frame >= stop) return 6;
  if (frame >= settle) return 6 + overshoot * (1 - ((frame - settle) / (stop - settle)) ** 2);
  const x = settle - frame;
  return 6 + overshoot - (0.00825 * x ** 2 - 8.986e-5 * x ** 3 + 2.007e-6 * x ** 4);
}

type Glyph = { text: string; x: number; width: number };

function layout(ctx: Ctx2D, title: string) {
  const letters = Array.from(title);
  ctx.font = `400 ${SIZE}px ${FONT}`;
  const widths = letters.map(letter => ctx.measureText(letter).width + SPACING);
  const total = widths.reduce((sum, width) => sum + width, 0);
  const fit = Math.min(1, MAX_WIDTH / total);
  const left = (fit < 1 ? W / 2 : CENTER) - total * fit / 2;
  const glyphs: Glyph[] = letters.map((text, index) => ({
    text,
    x: left + widths.slice(0, index).reduce((sum, width) => sum + width, SPACING / 2) * fit,
    width: (widths[index]! - SPACING) * fit,
  }));
  return { glyphs, size: SIZE * fit };
}

function drawReel(ctx: Ctx2D, glyph: Glyph, frame: number) {
  const digit = Number(glyph.text);
  const position = reelAt(frame);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, REEL.top, W, REEL.bottom - REEL.top);
  ctx.clip();
  ctx.globalAlpha = clip((frame - REEL.start) / (REEL.solid - REEL.start));
  ctx.textAlign = 'center';
  const loop = Math.floor((position - 1) / LOOP);
  for (const turn of [loop, loop + 1]) for (let step = 1; step <= 6; step++) {
    if (turn > 0) continue;
    const offset = (position - step - turn * LOOP) * PITCH;
    if (Math.abs(offset) >= PITCH) continue;
    ctx.fillText(String((digit + step + 4) % 10), glyph.x + glyph.width / 2, BASELINE + offset);
  }
  ctx.restore();
}

function drawYear(ctx: Ctx2D, title: string, frame: number) {
  const { glyphs, size } = layout(ctx, title);
  const last = glyphs.at(-1)!;
  const rolls = /^[0-9]$/.test(last.text);
  const [strokeX, strokeY] = rolls ? STROKES[Number(last.text)]! : [last.width / 2 / size, 0.4];
  const anchorX = last.x + strokeX * size;
  const anchorY = BASELINE - strokeY * size;
  const scale = 1 + 0.00186 * Math.max(0, frame - ZOOM_START) ** 2.56;
  ctx.save();
  ctx.translate(anchorX, anchorY);
  ctx.scale(scale, scale);
  ctx.translate(-anchorX, -anchorY);
  ctx.font = `400 ${size}px ${FONT}`;
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  for (const glyph of glyphs) {
    if (glyph === last && rolls && frame < REEL.stop) drawReel(ctx, glyph, frame);
    else ctx.fillText(glyph.text, glyph.x, BASELINE);
  }
  ctx.restore();
}

// Reuse one transparent mask for each preview or export canvas.
const layers = new WeakMap<Ctx2D, OffscreenCanvas | HTMLCanvasElement>();
function maskFor(ctx: Ctx2D, pixelScale: number) {
  let layer = layers.get(ctx);
  if (!layer) {
    const scale = Math.max(1, pixelScale);
    layer = typeof OffscreenCanvas === 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1, 1);
    layer.width = Math.round(W * scale);
    layer.height = Math.round(H * scale);
    layers.set(ctx, layer);
  }
  return layer;
}

/** The first photo seen through the year, which rolls, holds and grows to full frame. */
export function drawIntro(ctx: Ctx2D, frame: number, title: string, photo: ScenePhoto, image: CanvasImageSource, pixelScale: number) {
  const year = title.trim();
  if (!year || frame >= FILL_END) {
    coverPhoto(ctx, image, photo, 0, 0, W, H);
  } else {
    const layer = maskFor(ctx, pixelScale);
    const mask = layer.getContext('2d') as Ctx2D;
    const scale = layer.width / W;
    mask.setTransform(scale, 0, 0, scale, 0, 0);
    mask.imageSmoothingQuality = 'high';
    mask.clearRect(0, 0, W, H);
    drawYear(mask, year, frame);
    // Counters and titles without a stroke at the anchor still fill in time.
    const fill = ease.smooth(clip((frame - FILL_START) / (FILL_END - FILL_START)));
    if (fill > 0) {
      mask.save();
      mask.globalAlpha = fill;
      mask.fillStyle = '#fff';
      mask.fillRect(0, 0, W, H);
      mask.restore();
    }
    mask.save();
    mask.globalCompositeOperation = 'source-in';
    // coverPhoto clips to the full stage, so the mask outside it stays empty.
    coverPhoto(mask, image, photo, 0, 0, W, H);
    mask.restore();
    ctx.drawImage(layer, 0, 0, W, H);
  }
  const fade = clip((frame - FADE_START) / (INTRO - FADE_START));
  if (fade > 0) {
    ctx.fillStyle = `rgba(0,0,0,${fade})`;
    ctx.fillRect(0, 0, W, H);
  }
}
