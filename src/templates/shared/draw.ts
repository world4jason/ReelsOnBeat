import type { Ctx2D, Scene, ScenePhoto } from '../contract';
import { coverCrop } from './crop';

/** Fills the box with the photo and cuts off what overflows. `zoom` above 1 moves in on the centre. */
export function coverPhoto(
  ctx: Ctx2D,
  image: CanvasImageSource,
  photo: ScenePhoto,
  x: number,
  y: number,
  width: number,
  height: number,
  zoom = 1,
) {
  const h = Math.max(height, width / photo.aspect) * zoom;
  const w = h * photo.aspect;
  if (photo.framing && zoom * (photo.framing.zoom ?? 1) >= 1) {
    const crop = coverCrop(photo.aspect, width, height, zoom, photo.framing);
    const drawWidth = width / crop.width;
    const drawHeight = height / crop.height;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, width, height);
    ctx.clip();
    ctx.drawImage(image, x - crop.x * drawWidth, y - crop.y * drawHeight, drawWidth, drawHeight);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, width, height);
  ctx.clip();
  ctx.drawImage(image, x + (width - w) / 2, y + (height - h) / 2, w, h);
  ctx.restore();
}

/** Anton for Latin letters and digits, the locale's own face for the rest. */
export const displayFont = (scene: Scene) => `Anton, ${scene.fontStack}`;

export const SERIF_FONT = '"Wr Serif"';
export const POSTER_FONT = '"League Spartan"';
export const NOTE_FONT = '"Amatic SC"';

/** Canvas doesn't wait for web fonts; load the fonts templates draw before the first frame. */
export const loadCanvasFonts = () =>
  Promise.all([
    ...['Anton', SERIF_FONT, POSTER_FONT, NOTE_FONT, '"EB Garamond"', '"Protest Revolution"', '"Kaushan Script"',
      '"Square Peg"', '"Ms Madi"', '"Racing Sans One"', '"Mr Dafoe"', '"Bebas Neue"', '"UnifrakturMaguntia"',
      '"Permanent Marker"', '"Sacramento"', '"Pacifico"', '"Shadows Into Light"', '"Cookie"', '"Yellowtail"',
      '"Satisfy"'].map((family) => `400 120px ${family}`),
    '400 120px "Bodoni Moda"', '700 120px "Bodoni Moda"', '700 120px Kalam',
    '700 120px "Dancing Script"', '700 120px Caveat',
    '900 120px "Fira Sans Extra Condensed"', '800 120px "Source Serif 4"',
    '300 120px Figtree', '500 120px Figtree', '900 120px Figtree', '700 120px Rubik', 'italic 700 120px Rubik',
  ].map((font) => document.fonts.load(font)));

// Measurements belong to the canvas and its loaded fonts. Bound the working set while
// scrubbing through sizes or editing text in a long-lived preview.
const metrics = new WeakMap<Ctx2D, Map<string, TextMetrics>>();

export function measure(ctx: Ctx2D, text: string) {
  let cache = metrics.get(ctx);
  if (!cache) metrics.set(ctx, (cache = new Map()));
  const key = [ctx.font, ctx.textAlign, ctx.textBaseline, text].join('\0');
  let result = cache.get(key);
  if (!result) {
    result = ctx.measureText(text);
    if (cache.size >= 384) cache.clear();
    cache.set(key, result);
  }
  return result;
}

type TextStyle = { size: number; family: string; color: string; maxWidth: number; weight?: number; align?: CanvasTextAlign };

/** One line, centred on `y`. Text that is too wide gets smaller, not squeezed. */
export function fitText(ctx: Ctx2D, text: string, x: number, y: number, style: TextStyle) {
  const { size, family, color, maxWidth, weight = 400, align = 'center' } = style;
  const font = (px: number) => `${weight} ${px}px ${family}`;
  ctx.font = font(size);
  const { width } = measure(ctx, text);
  if (width > maxWidth) ctx.font = font(Math.floor((size * maxWidth) / width));
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(text, x, y, maxWidth);
}

/** Runs `draw` scaled and turned around the point `(x, y)`, which becomes the origin. */
export function placed(ctx: Ctx2D, x: number, y: number, scale: number, radians: number, draw: () => void) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(radians);
  ctx.scale(scale, scale);
  draw();
  ctx.restore();
}

/** The size of a photo that keeps its shape and fills a box of this size, or with `inside` fits in it. */
export function sized(aspect: number, width: number, height: number, inside = false) {
  const wide = inside ? aspect > width / height : aspect < width / height;
  return wide ? { width, height: width / aspect } : { width: height * aspect, height };
}
