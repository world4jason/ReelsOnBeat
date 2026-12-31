import { ease, FPS } from '../../core/timeline';
import type { Ctx2D } from '../contract';
import { fitText, measure } from '../shared/draw';

const W = 1280;
const CENTER = W / 2;
const RED = '#fd191a';
const WHITE = 'rgba(255,255,255,.94)';
const SANS = 'Arial, sans-serif';

/** The first photo opens from the centre here, and the whole title starts to roll. */
export const OPEN_START = 45;
const OPEN_FROM_SECOND = 1.4546;
const OPEN_SECONDS = 0.365;
const FLASH_START = 40;
const FLASH_FRAMES = 5;

const ROLL_SPEED = 80;
const ROLL_END = 26 * FPS;
/** Centre of the year before the roll starts. Every row below it is placed from here. */
export const TITLE_Y = 362;

const DIGIT_HEIGHT = 119;
const DIGIT_SCALE = DIGIT_HEIGHT / 357;
const DIGIT_PITCH = 96;
const REVEAL_BOTTOM = 429;
const REVEAL_SPEED = 101;
const UNLIT = 0.21;

/** Half of the visible photo width while it opens like a pair of curtains. */
export function openingHalfWidth(frame: number) {
  if (frame < OPEN_START) return 0;
  const progress = Math.min(1, (frame / FPS - OPEN_FROM_SECOND) / OPEN_SECONDS);
  return CENTER * (1 - (1 - progress) ** 2);
}

/** Distance the title and credits have rolled up. */
export function rollOffset(frame: number) {
  return ROLL_SPEED * Math.max(0, Math.min(frame, ROLL_END) - OPEN_START) / FPS;
}

// Condensed numerals with one thick and one hairline stroke, in a 100 x 357 box.
// The reference shows 0, 2 and 6. The others follow the same construction.
const DIGITS = [
  'M0 36A50 36 0 0 1 100 36V321A50 36 0 0 1 0 321ZM28 28A22 24 0 0 1 72 28V329A22 24 0 0 1 28 329Z',
  'M36 0H64V357H36V14L10 50V36Z',
  'M0 115V36A50 36 0 0 1 100 36V122Q100 128 96 134L22 222Q17 228 17 236V350H78V232H106V357H7V213Q7 204 13 196L66 132Q72 126 72 118V28A22 24 0 0 0 28 28V115Z',
  'M0 115V36A50 36 0 0 1 100 36V140Q100 165 80 174Q100 183 100 208V321A50 36 0 0 1 0 321V242H28V329A22 24 0 0 0 72 329V205Q72 178 40 178V170Q72 170 72 143V28A22 24 0 0 0 28 28V115Z',
  'M0 0H28V232H72V0H100V357H72V240H0Z',
  'M0 0H98V8H28V142Q40 135 50 135A50 32 0 0 1 100 167V321A50 36 0 0 1 0 321V242H28V329A22 24 0 0 0 72 329V162A22 22 0 0 0 28 162V175H0Z',
  'M0 321V36A49 36 0 0 1 98 36V80H88V28A30 24 0 0 0 28 28V142Q40 135 50 135A50 32 0 0 1 100 167V321A50 36 0 0 1 0 321ZM28 162A22 22 0 0 1 72 162V329A22 24 0 0 1 28 329Z',
  'M0 0H100V60L56 357H27L72 60V8H10V60H0Z',
  'M0 36A50 36 0 0 1 100 36V140Q100 165 82 174Q100 183 100 208V321A50 36 0 0 1 0 321V208Q0 183 18 174Q0 165 0 140ZM28 28A22 24 0 0 1 72 28V146A22 24 0 0 1 28 146ZM28 202A22 24 0 0 1 72 202V329A22 24 0 0 1 28 329Z',
  'M100 36V321A49 36 0 0 1 2 321V277H12V329A30 24 0 0 0 72 329V215Q60 222 50 222A50 32 0 0 1 0 190V36A50 36 0 0 1 100 36ZM72 195A22 22 0 0 1 28 195V28A22 24 0 0 1 72 28Z',
] as const;

const paths = new Map<string, Path2D>();
function digitPath(digit: string) {
  const cached = paths.get(digit);
  if (cached) return cached;
  const path = new Path2D(DIGITS[Number(digit)]);
  paths.set(digit, path);
  return path;
}

/** The year in drawn numerals. Any other title falls back to the display font. */
function drawYear(ctx: Ctx2D, title: string, y: number, color: string) {
  if (!/^\d{1,8}$/u.test(title)) {
    fitText(ctx, title, CENTER, y, { size: 124, family: 'Anton, Impact, Arial Black, sans-serif', color, maxWidth: W - 240 });
    return;
  }
  const left = CENTER - ((title.length - 1) * DIGIT_PITCH) / 2;
  ctx.fillStyle = color;
  [...title].forEach((digit, index) => {
    ctx.save();
    ctx.translate(left + index * DIGIT_PITCH - 50 * DIGIT_SCALE, y - DIGIT_HEIGHT / 2);
    ctx.scale(DIGIT_SCALE, DIGIT_SCALE);
    ctx.fill(digitPath(digit), 'evenodd');
    ctx.restore();
  });
}

/** One centred line with extra space between letters, narrowed to fit `maxWidth`. */
export function trackedLine(
  ctx: Ctx2D,
  text: string,
  x: number,
  y: number,
  style: { size: number; tracking: number; color?: string; weight?: number; family?: string; maxWidth?: number },
) {
  const { size, tracking, color = WHITE, weight = 400, family = SANS, maxWidth = W - 80 } = style;
  const letters = [...text];
  ctx.font = `${weight} ${size}px ${family}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  const widths = letters.map((letter) => measure(ctx, letter).width);
  const total = widths.reduce((sum, width) => sum + width, 0) + tracking * (letters.length - 1);
  const scale = Math.min(1, maxWidth / Math.max(1, total));
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  let left = -total / 2;
  letters.forEach((letter, index) => {
    if (letter !== ' ') ctx.fillText(letter, left, 0);
    left += widths[index]! + tracking;
  });
  ctx.restore();
}

function glow(ctx: Ctx2D, strength: number) {
  ctx.save();
  ctx.translate(CENTER, TITLE_Y);
  ctx.scale(1, 0.52);
  const light = ctx.createRadialGradient(0, 0, 40, 0, 0, 240);
  light.addColorStop(0, `rgba(190,34,28,${0.5 * strength})`);
  light.addColorStop(0.4, `rgba(170,28,24,${0.36 * strength})`);
  light.addColorStop(0.7, `rgba(140,18,16,${0.12 * strength})`);
  light.addColorStop(1, 'rgba(120,10,10,0)');
  ctx.fillStyle = light;
  ctx.fillRect(-240, -240, 480, 480);
  ctx.restore();
}

/** Black title: the year lights up from its feet, then flashes white just before the photo opens. */
function lightUp(ctx: Ctx2D, frame: number, title: string) {
  const edge = REVEAL_BOTTOM - REVEAL_SPEED * (frame / FPS);
  ctx.save();
  ctx.globalAlpha *= UNLIT * ease.smooth((frame + 1) / 3);
  drawYear(ctx, title, TITLE_Y, RED);
  ctx.restore();
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, edge, W, REVEAL_BOTTOM + 40 - edge);
  ctx.clip();
  drawYear(ctx, title, TITLE_Y, RED);
  ctx.restore();
  if (frame < FLASH_START) return;
  const strength = 1 - (frame - FLASH_START) / FLASH_FRAMES;
  glow(ctx, strength);
  ctx.save();
  ctx.globalAlpha *= strength;
  drawYear(ctx, title, TITLE_Y, '#fff');
  ctx.restore();
}

/** Everything above the credits. The title leaves through the top as part of the roll. */
export function drawOpening(ctx: Ctx2D, frame: number, title: string) {
  if (frame < OPEN_START) {
    lightUp(ctx, frame, title);
    return;
  }
  const y = TITLE_Y - rollOffset(frame);
  if (y < -140) return;
  trackedLine(ctx, 'RECAP    OF', CENTER, y - 98, { size: 19, tracking: 27 });
  drawYear(ctx, title, y, RED);
  trackedLine(ctx, 'A   YEAR   IN   FRAMES', CENTER, y + 103, { size: 19, tracking: 13.4 });
}
