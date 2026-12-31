import { rng } from '../../core/rng';
import type { Ctx2D } from '../contract';

/**
 * Film textures built from seeded noise. Everything here uses blend modes instead of `ctx.filter`,
 * which older Safari versions ignore, so the preview and the export stay the same on a phone.
 */
export type Paint = (ctx: Ctx2D) => void;
type Canvas = OffscreenCanvas | HTMLCanvasElement;

export function makeCanvas(width: number, height: number): { canvas: Canvas; ctx: Ctx2D } {
  const canvas = typeof OffscreenCanvas === 'undefined'
    ? Object.assign(document.createElement('canvas'), { width, height })
    : new OffscreenCanvas(width, height);
  return { canvas, ctx: canvas.getContext('2d') as Ctx2D };
}

const layers = new WeakMap<Ctx2D, { canvas: Canvas; ctx: Ctx2D }>();

/** Paints a full-stage picture away from the stage, so its blend modes cannot touch what is already there. */
export function onLayer(ctx: Ctx2D, W: number, H: number, scale: number, paint: Paint) {
  const width = Math.round(W * scale), height = Math.round(H * scale);
  let layer = layers.get(ctx);
  if (!layer || layer.canvas.width !== width || layer.canvas.height !== height) {
    layer = makeCanvas(width, height);
    layers.set(ctx, layer);
  }
  const c = layer.ctx;
  c.setTransform(width / W, 0, 0, height / H, 0, 0);
  c.clearRect(0, 0, W, H);
  c.save();
  paint(c);
  c.restore();
  ctx.drawImage(layer.canvas, 0, 0, W, H);
}

const TILE = 256;
let noise: Canvas | undefined;
function noiseTile() {
  if (noise) return noise;
  const { canvas, ctx } = makeCanvas(TILE, TILE);
  const image = ctx.createImageData(TILE, TILE);
  const random = rng(20250901);
  for (let i = 0; i < image.data.length; i += 4) {
    // The sum of three draws clusters around grey, as film grain does.
    const value = 255 * (random() + random() + random()) / 3;
    image.data.set([value, value, value, 255], i);
  }
  ctx.putImageData(image, 0, 0);
  return (noise = canvas);
}

/** Noise blended over the current clip. A new `seed` moves it. */
export function grain(ctx: Ctx2D, W: number, H: number, seed: number, alpha: number, size = 1.6) {
  const random = rng(seed);
  const x = Math.floor(random() * TILE) * size, y = Math.floor(random() * TILE) * size;
  ctx.save();
  ctx.globalCompositeOperation = 'overlay';
  ctx.globalAlpha *= alpha;
  ctx.translate(-x, -y);
  ctx.scale(size, size);
  ctx.fillStyle = ctx.createPattern(noiseTile(), 'repeat')!;
  ctx.fillRect(x / size, y / size, W / size, H / size);
  ctx.restore();
}

/** Specks and the odd hair, different on every frame. */
export function dust(ctx: Ctx2D, W: number, H: number, seed: number) {
  const random = rng(seed * 7919 + 17);
  ctx.save();
  ctx.fillStyle = ctx.strokeStyle = '#f4f1ea';
  ctx.lineCap = 'round';
  for (let i = 3 + Math.floor(random() * 7); i > 0; i--) {
    const x = random() * W, y = random() * H, r = 1 + random() ** 3 * 6;
    ctx.globalAlpha = 0.35 + random() * 0.5;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.5 + random() * 0.5), random() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  if (random() < 0.25) {
    const x = random() * W, y = random() * H;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 22 * random(), y + 26 * random(), x + 34 * random() - 17, y + 38);
    ctx.stroke();
  }
  ctx.restore();
}

export function roundedRect(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** The soft black edge of a projector gate. `inset` moves its top and bottom in for a slipped frame. */
export function filmGate(ctx: Ctx2D, W: number, H: number, inset = 0) {
  ctx.save();
  ctx.fillStyle = '#0d0d0d';
  const steps = 7;
  for (let i = 0; i < steps; i++) {
    const m = 6 + i * 2.6;
    ctx.globalAlpha = 0.34;
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    roundedRect(ctx, m, m + inset, W - 2 * m, H - 2 * (m + inset), 34 + inset / 8);
    ctx.fill('evenodd');
  }
  ctx.restore();
}

/** Inverts everything under the current clip, with the orange base of a colour negative. */
export function negative(ctx: Ctx2D, W: number, H: number) {
  ctx.save();
  ctx.globalCompositeOperation = 'difference';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'multiply';
  ctx.fillStyle = '#f2cbb4';
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

let dots: Canvas | undefined;
function dotTile() {
  if (dots) return dots;
  const { canvas, ctx } = makeCanvas(32, 32);
  const cone = ctx.createRadialGradient(16, 16, 0, 16, 16, 22.6);
  cone.addColorStop(0, '#fff');
  cone.addColorStop(1, '#000');
  ctx.fillStyle = cone;
  ctx.fillRect(0, 0, 32, 32);
  return (dots = canvas);
}

/** Turns an opaque layer into a two-colour print: grey, averaged with a dot screen, then pushed to a threshold. */
export function halftone(ctx: Ctx2D, W: number, H: number, dark: string, light: string, pitch = 11) {
  const wash = (mode: GlobalCompositeOperation, color: string) => {
    ctx.globalCompositeOperation = mode;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, W, H);
  };
  ctx.save();
  wash('saturation', '#808080');
  ctx.save();
  ctx.globalAlpha = 0.42;
  ctx.globalCompositeOperation = 'source-over';
  ctx.translate(W / 2, H / 2);
  ctx.rotate(Math.PI / 4);
  ctx.scale(pitch / 32, pitch / 32);
  ctx.fillStyle = ctx.createPattern(dotTile(), 'repeat')!;
  const reach = (W + H) * 32 / pitch;
  ctx.fillRect(-reach / 2, -reach / 2, reach, reach);
  ctx.restore();
  // Burn then dodge keeps the band between 0.3 and 0.6 and stretches it to the full range.
  wash('color-burn', '#b3b3b3');
  wash('color-dodge', '#8f8f8f');
  wash('multiply', light);
  wash('lighten', dark);
  ctx.restore();
}

/** The white, orange and red band where light got into the camera back. */
export function lightLeak(ctx: Ctx2D, W: number, H: number) {
  ctx.save();
  const band = ctx.createLinearGradient(0, 0, 0, H * 0.27);
  for (const [at, color] of [[0, '#dedbd7'], [0.7, '#e6e2dc'], [0.75, '#ffe23a'], [0.82, '#ff7a10'], [0.9, '#e01d10d0'], [1, '#c8100800']] as const)
    band.addColorStop(at, color);
  ctx.fillStyle = band;
  ctx.fillRect(0, 0, W, H * 0.27);
  ctx.globalCompositeOperation = 'screen';
  for (const x of [0, W]) {
    const flare = ctx.createRadialGradient(x, H * 0.83, 0, x, H * 0.83, W * 0.2);
    flare.addColorStop(0, '#ff1e14');
    flare.addColorStop(1, '#ff1e1400');
    ctx.fillStyle = flare;
    ctx.fillRect(0, H * 0.7, W, H * 0.26);
  }
  ctx.restore();
}

/** A slide's black mount and edge print around an opening. The opening itself is left alone. */
function mount(ctx: Ctx2D, x: number, y: number, w: number, h: number, edge: number) {
  ctx.save();
  ctx.fillStyle = '#0b0b0b';
  ctx.beginPath();
  ctx.rect(x - edge, y - edge, w + 2 * edge, h + 2 * edge);
  ctx.rect(x, y, w, h);
  ctx.fill('evenodd');
  ctx.fillStyle = '#d9d4c8';
  ctx.font = `700 ${edge * 0.34}px Arial, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const [cx, words] of [[x - edge / 2, ['160', '52', 'SAFETY FILM 160', '51']], [x + w + edge / 2, ['42', 'COLOR 160', '▸']]] as const)
    words.forEach((word, i) => {
      ctx.save();
      ctx.translate(cx, y + h * (0.94 - i * 0.88 / (words.length - 1)));
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(word, 0, 0);
      ctx.restore();
    });
  ctx.restore();
}

/** Length of the film-frame sequence, in frames. */
export const FILM_FRAMES = 18;

/**
 * One photo shown as a leaked frame, a mounted slide, its negative, and a second slide lying across it.
 * `photo` must fill the stage; `turned` must fill a `w` by `h` box around the origin, a quarter turn round.
 */
export function filmFrames(ctx: Ctx2D, W: number, H: number, k: number, photo: Paint, turned: (ctx: Ctx2D, w: number, h: number) => void) {
  photo(ctx);
  if (k < 5) {
    if (k >= 1 && k < 3) {
      mount(ctx, W * 0.17, -H * 0.1, W * 0.95, H * 0.72, W * 0.075);
      mount(ctx, W * 0.17, H * 0.66, W * 0.95, H * 0.5, W * 0.075);
    } else if (k >= 3) mount(ctx, W * 0.16, H * 0.05, W * 0.72, H * 0.88, W * 0.075);
    lightLeak(ctx, W, H);
    return;
  }
  if (k < 10) negative(ctx, W, H);
  if (k === 7) return;
  if (k < 15) {
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.rotate(0.035);
    ctx.translate(-W / 2, -H / 2);
    ctx.save();
    ctx.beginPath();
    ctx.rect(W * 0.16, H * 0.06, W * 0.72, H * 0.87);
    ctx.clip();
    photo(ctx);
    ctx.restore();
    mount(ctx, W * 0.16, H * 0.06, W * 0.72, H * 0.87, W * 0.075);
    ctx.restore();
  }
  if (k < 8) return;
  const [height, tilt] = k < 12 ? [0.33, -0.12] : k === 12 ? [0.48, -0.1] : k === 13 ? [0.64, -0.03] : k === 14 ? [0.88, -0.16] : [1.3, -0.16 + (k - 14) * 0.05];
  ctx.save();
  ctx.translate(W / 2, H * 0.51);
  ctx.rotate(tilt);
  const w = W * 1.36, h = H * height;
  ctx.save();
  ctx.beginPath();
  ctx.rect(-w / 2, -h / 2, w, h);
  ctx.clip();
  turned(ctx, w, h);
  ctx.restore();
  ctx.rotate(Math.PI / 2);
  mount(ctx, -h / 2, -w / 2, h, w, W * 0.055);
  ctx.restore();
}
