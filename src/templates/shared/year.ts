import { type Ctx2D, type Scene, STAGE } from '../contract';
import { displayFont, measure } from './draw';

/** A title that is a year splits into the digits that stay and the ones that roll, before and after. */
function yearOf(title: string) {
  if (!/^\d{1,6}$/.test(title)) return null;
  const next = String(Number(title) + 1);
  if (next.length !== title.length) return { stays: '', from: title, to: next };
  let same = 0;
  while (title[same] === next[same]) same++;
  return { stays: title.slice(0, same), from: title.slice(same), to: next.slice(same) };
}

// Sizes of the title block. Widths are shares of the stage or of the title, the rest are digit heights.
const DEFAULT_LAYOUT = { width: 0.34, centre: 0.512, gap: 0.08, subtitle: 0.16, fadeEdges: false };
const WIDEST = 0.6;
/** How far the old digit climbs, and how far below the new one starts. */
const CLIMB = 1;
const RISE = 1.09;
const COUNT = { cap: 0.26, above: 0.07, indent: 0.06, slashGap: 0.046 };
const LINE = { ideograph: 0.2, below: 0.1, width: 0.72 };

/** The ink of a text set at `px`: how far it reaches from the point it is drawn at. */
function ink(ctx: Ctx2D, text: string, px: number, family: string, weight = 400) {
  // A canvas reports ink in whole pixels, so it is measured large and scaled down.
  ctx.font = `${weight} 1000px ${family}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const m = measure(ctx, text);
  const k = px / 1000;
  return {
    left: m.actualBoundingBoxLeft * k,
    width: (m.actualBoundingBoxLeft + m.actualBoundingBoxRight) * k,
    ascent: m.actualBoundingBoxAscent * k,
    height: (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) * k,
  };
}

/** Digits set ink to ink with one gap between them. `x` is where each one is drawn, from the left of the first. */
function setDigits(ctx: Ctx2D, text: string, px: number, family: string, gap: number) {
  let end = -gap;
  const digits = [...text].map((char) => {
    const box = ink(ctx, char, px, family);
    const x = end + gap + box.left;
    end += gap + box.width;
    return { char, x, end };
  });
  return { digits, width: Math.max(0, end) };
}

/** The size of the title, its digit height and its width. A four-digit year fills the requested width. */
function measureTitle(ctx: Ctx2D, title: string, isYear: boolean, family: string, layout: typeof DEFAULT_LAYOUT) {
  const digit = ink(ctx, '2026', 100, family).height / 100;
  const widthOf = (text: string, px: number) => setDigits(ctx, text, px, family, layout.gap * digit * px).width;
  const yearWidth = layout.width * STAGE.width;
  let px = (yearWidth / widthOf('2026', 100)) * 100;
  const natural = isYear ? widthOf(title, px) : ink(ctx, title, px, family).width;
  px *= Math.min(1, (WIDEST * STAGE.width) / natural);
  const width = isYear ? widthOf(title, px) : ink(ctx, title, px, family).width;
  return { px, height: digit * px, width: width || yearWidth };
}

/** Day counter, its ink starting at `x` and ending at `bottom`. */
function drawCount(ctx: Ctx2D, x: number, bottom: number, digit: number, maxWidth: number, family: string, day: number) {
  const probe = ink(ctx, '365', 100, family);
  const set = (px: number) => {
    const gap = (COUNT.slashGap / COUNT.cap) * ((probe.height * px) / 100);
    const parts = ['365', '/', '365'].map((text) => ({ text, ...ink(ctx, text, px, family) }));
    return { parts, gap, width: parts.reduce((sum, part) => sum + part.width, 2 * gap) };
  };
  let px = (COUNT.cap * digit * 100) / probe.height;
  px *= Math.min(1, maxWidth / set(px).width);
  const { parts, gap } = set(px);
  const number = parts[0]!;
  const baseline = bottom - (number.height - number.ascent);
  // Reserve three digits so the slash never moves as days advance.
  const current = day === 365 ? number : { text: String(day), ...ink(ctx, String(day), px, family) };
  let at = x + number.width - current.width;
  parts[0] = current;
  ctx.font = `400 ${px}px ${family}`;
  for (const part of parts) {
    ctx.fillText(part.text, at + part.left, baseline);
    at += part.width + gap;
  }
}

/** The subtitle, its ink starting at `x` and hanging from `top`. A long one gets smaller, not squeezed. */
function drawLine(ctx: Ctx2D, text: string, x: number, top: number, digit: number, maxWidth: number, family: string, cap: number) {
  // Ideographs fill their square, so they stand a little taller than capitals to look the same size.
  const ideographs = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/u.test(text);
  const sample = ideographs ? '我' : 'H';
  let px = ((ideographs ? LINE.ideograph : cap) * digit * 100) / ink(ctx, sample, 100, family, 700).height;
  px *= Math.min(1, maxWidth / ink(ctx, text, px, family, 700).width);
  const { ascent } = ink(ctx, sample, px, family, 700);
  const { left } = ink(ctx, text, px, family, 700);
  ctx.font = `700 ${px}px ${family}`;
  ctx.fillText(text, x + left, top + ascent);
}

type YearMotion = {
  rolled: number;
  oldOpacity: number;
  day?: number;
  layout?: typeof DEFAULT_LAYOUT;
};

export function drawYear(ctx: Ctx2D, scene: Scene, motion: YearMotion) {
  const { rolled, oldOpacity, day = 365, layout = DEFAULT_LAYOUT } = motion;
  const { width, height } = STAGE;
  const family = displayFont(scene);
  const year = yearOf(scene.title);
  const title = measureTitle(ctx, scene.title, year !== null, family, layout);
  const digit = title.height;
  const left = (width - title.width) / 2;
  const box = ink(ctx, year ? scene.title : scene.title || '2026', title.px, family);
  const top = layout.centre * height - box.height / 2;
  const baseline = top + box.ascent;
  const bottom = top + box.height;

  const set = (text: string) => setDigits(ctx, text, title.px, family, layout.gap * digit);
  const stays = year ? set(year.stays).width : 0;
  // The rolling digits pass above and below their own column, so the small lines keep to the digits that stay.
  // When every digit rolls there is no such column, and the lines stand clear of the whole way instead.
  const allRoll = year !== null && !year.stays;
  const room = Math.min(LINE.width * title.width, stays || Infinity);
  const indent = COUNT.indent * digit;
  drawCount(ctx, left + indent, top - (COUNT.above + (allRoll ? CLIMB : 0)) * digit, digit, room - indent, family, day);
  drawLine(ctx, scene.subtitle, left, bottom + (LINE.below + (allRoll ? RISE : 0)) * digit, digit, room, family, layout.subtitle);

  if (!year) {
    ctx.font = `400 ${title.px}px ${family}`;
    ctx.fillText(scene.title, left + box.left, baseline);
    return;
  }
  const before = set(year.stays + year.from).digits;
  const after = set(year.stays + year.to).digits;
  ctx.font = `400 ${title.px}px ${family}`;
  const kept = year.stays.length;
  for (const { char, x } of before.slice(0, kept)) ctx.fillText(char, left + x, baseline);
  // The moving digits pass through a stationary band of light. The day,
  // subtitle and unchanged digits stay solid white.
  ctx.save();
  if (layout.fadeEdges) {
    const fade = ctx.createLinearGradient(0, top - digit * 0.6, 0, bottom + digit * 0.69);
    fade.addColorStop(0, 'rgba(255,255,255,0)');
    fade.addColorStop(0.25, '#fff');
    fade.addColorStop(0.75, '#fff');
    fade.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = fade;
  }
  if (rolled < 1) {
    ctx.save();
    ctx.globalAlpha *= oldOpacity;
    for (const { char, x } of before.slice(kept)) ctx.fillText(char, left + x, baseline - rolled * CLIMB * digit);
    ctx.restore();
  }
  for (const { char, x } of after.slice(kept)) ctx.fillText(char, left + x, baseline + (1 - rolled) * RISE * digit);
  ctx.restore();
}
