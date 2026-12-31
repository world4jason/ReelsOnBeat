import type { Ctx2D } from '../contract';
import { measure } from './draw';

/** Open fonts closest to the lettering of the reference films. The fallback covers scripts they lack. */
const face = (name: string) => `"${name}", Arial, sans-serif`;
export const TITLE = {
  condensed: face('Fira Sans Extra Condensed'),
  garamond: face('EB Garamond'),
  serif: face('Source Serif 4'),
  poster: face('League Spartan'),
  sans: face('Figtree'),
  rounded: face('Rubik'),
  dryBrush: face('Protest Revolution'),
  brush: face('Kaushan Script'),
  marker: face('Square Peg'),
  pen: face('Ms Madi'),
  racing: face('Racing Sans One'),
  script: face('Mr Dafoe'),
} as const;

export type TitleLine = {
  /** Horizontal centre of the ink, and the baseline. */
  x: number; y: number;
  size: number; family: string; color: string; maxWidth: number;
  weight?: number; italic?: boolean;
  /** Horizontal scale, slant to the right and extra space between letters. */
  stretch?: number; skew?: number; tracking?: number;
  /** Thickens the strokes. */
  stroke?: number;
  /** A hard copy behind the text. */
  shadow?: { x: number; y: number; color: string };
};

/** One line placed by its visible ink. Returns the edges of the first `visible` characters. */
export function titleLine(ctx: Ctx2D, text: string, style: TitleLine, visible = Infinity) {
  const { x, y, size, family, color, maxWidth, weight = 400, italic, stretch = 1, skew = 0, tracking = 0, stroke = 0, shadow } = style;
  ctx.save();
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px ${family}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const letters = Array.from(text);
  const whole = measure(ctx, text);
  const spread = tracking * Math.max(0, letters.length - 1);
  const left = -whole.actualBoundingBoxLeft;
  const right = whole.actualBoundingBoxRight + spread;
  const fit = Math.min(1, maxWidth / Math.max(1, (right - left) * stretch));
  const middle = (left + right) / 2;
  const shown = letters.slice(0, visible).join('');
  // Prefix widths keep the kerning that single letters would lose.
  const offset = (index: number) => measure(ctx, letters.slice(0, index).join('')).width + tracking * index;
  const paint = (dx: number, dy: number, fill: string) => {
    ctx.save();
    ctx.translate(x + dx, y + dy);
    ctx.transform(stretch * fit, 0, -skew * fit, fit, 0, 0);
    ctx.fillStyle = ctx.strokeStyle = fill;
    ctx.lineWidth = stroke;
    ctx.lineJoin = 'round';
    const put = (part: string, at: number) => {
      if (stroke) ctx.strokeText(part, at - middle, 0);
      ctx.fillText(part, at - middle, 0);
    };
    if (tracking) Array.from(shown).forEach((letter, index) => put(letter, offset(index)));
    else if (shown) put(shown, 0);
    ctx.restore();
  };
  if (shadow) paint(shadow.x, shadow.y, shadow.color);
  paint(0, 0, color);
  const end = shown ? offset(Array.from(shown).length) : left;
  ctx.restore();
  return { left: x + (left - middle) * stretch * fit, right: x + (end - middle) * stretch * fit };
}
