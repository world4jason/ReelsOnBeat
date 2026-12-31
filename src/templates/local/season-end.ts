import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, fitText, measure, SERIF_FONT } from '../shared/draw';
import { beatAt } from './batch-motion';

const W = 1080;
const H = 1920;
const TOTAL = 709;
const TITLE_END = 170;
const FADE_OUT = 10;
const CUTS = [170, 185, 200, 215, 230, 246, 260, 276, 291, 306, 321, 336, 351, 366, 383, 398, 413, 428, 443, 458, 473, 488, 503, 519, 534, 549, 564, 579, 594, 609, 624, 640, 655, 669, 684, TOTAL];
const clip = (x: number, low = 0, high = 1) => Math.max(low, Math.min(high, x));
type Shot = { start: number; end: number; photo: number };
const plans = new WeakMap<Scene, Shot[]>();

function plan(scene: Scene) {
  let shots = plans.get(scene);
  if (shots) return shots;
  const count = Math.max(1, scene.photos.length);
  const boundaries = [...CUTS];
  while (boundaries.length - 1 < count) {
    let longest = 0;
    for (let i = 1; i < boundaries.length - 1; i++) {
      if (boundaries[i + 1]! - boundaries[i]! > boundaries[longest + 1]! - boundaries[longest]!) longest = i;
    }
    const midpoint = Math.floor((boundaries[longest]! + boundaries[longest + 1]!) / 2);
    boundaries.splice(longest + 1, 0, midpoint);
  }
  // Partial previews end at CUTS[count]. Keep exactly those opening shots.
  if (scene.adjustment?.lengthMode === 'original' && count < 35) boundaries.length = count + 1;
  shots = boundaries.slice(1).map((end, i) => ({ start: boundaries[i]!, end, photo: i % count }));
  plans.set(scene, shots);
  return shots;
}

function sample(photo: ScenePhoto, shot: Shot, frame: number) {
  if (!photo.samples) return undefined;
  const p = clip((frame - shot.start) / Math.max(1, shot.end - shot.start), 0, 0.999);
  return Math.min(photo.samples - 1, Math.floor(p * photo.samples));
}

// Everything below is measured on the 720 x 1280, 24 fps reference: the frame a word
// appears on, the left edge and width of its ink, its baseline and its font size.
const REF_FPS = 24;
const UNIT = W / 720;
type Word = { text: string; at: number; x: number; width: number; base: number; size: number };
const YEAR = { at: 29, x: 240, base: 794, size: 136.5, stretch: 1.043, step: 5 };
const OPENING: readonly Word[] = [
  { text: 'And', at: 5, x: 241, width: 144, base: 472, size: 93.5 },
  { text: 'With', at: 13, x: 245, width: 230, base: 575, size: 117.3 },
  { text: 'that', at: 16, x: 238, width: 92, base: 649, size: 61.4 },
  { text: 'The', at: 26, x: 353, width: 129, base: 664, size: 93.5 },
  { text: 'season...', at: 49, x: 247, width: 224, base: 863, size: 76.2 },
];
const ENDING_TEXT = 'Comes to an End.';
const ENDING: readonly Word[] = [
  { text: 'Comes', at: 81, x: 219, width: 284, base: 620, size: 117.7 },
  { text: 'to', at: 84, x: 215, width: 50, base: 679, size: 66.7 },
  { text: 'an', at: 87, x: 251, width: 63, base: 730, size: 68.6 },
  { text: 'End.', at: 90, x: 327, width: 187, base: 728, size: 117.5 },
];
const NIGHT: readonly Word[] = [
  { text: 'Good', at: 116, x: 189, width: 150, base: 662, size: 81.9 },
  { text: 'night!', at: 119, x: 353, width: 169, base: 662, size: 81.9 },
];
const OPENING_END = 79;
const ENDING_END = 114;
// Each digit of the year flickers through these before it lands.
const ROLL = [['0', '0', '6'], ['4', '4', '3'], ['4', '9', '2'], ['1', '0']] as const;

/** Sets the serif and draws one string from `x`, a little bolder to match the reference's stems. */
function ink(ctx: Ctx2D, text: string, x: number, base: number, size: number, stretch: number) {
  ctx.save();
  ctx.translate(x * UNIT, base * UNIT);
  ctx.scale(stretch, 1);
  ctx.lineWidth = size * UNIT * 0.018;
  ctx.strokeText(text, 0, 0);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function setSerif(ctx: Ctx2D, scene: Scene, size: number) {
  ctx.font = `400 ${size * UNIT}px ${SERIF_FONT}, ${scene.fontStack}`;
}

function drawWords(ctx: Ctx2D, scene: Scene, words: readonly Word[], time: number) {
  for (const word of words) {
    if (time < word.at) continue;
    setSerif(ctx, scene, word.size);
    const box = measure(ctx, word.text);
    const left = box.actualBoundingBoxLeft;
    const stretch = word.width * UNIT / Math.max(1, left + box.actualBoundingBoxRight);
    ink(ctx, word.text, word.x + left * stretch / UNIT, word.base, word.size, stretch);
  }
}

function drawYear(ctx: Ctx2D, scene: Scene, title: string, time: number) {
  if (time < YEAR.at) return;
  const { x, base, stretch } = YEAR;
  setSerif(ctx, scene, YEAR.size);
  const room = W - (x + 60) * UNIT;
  const width = measure(ctx, title).width * stretch;
  const size = YEAR.size * Math.min(1, room / Math.max(1, width));
  setSerif(ctx, scene, size);
  const slot = Math.floor((time - YEAR.at) / YEAR.step);
  if (!/^\d{4}$/.test(title) || slot >= title.length) {
    ink(ctx, title, x, base, size, stretch);
    return;
  }
  const landed = title.slice(0, slot);
  if (landed) ink(ctx, landed, x, base, size, stretch);
  const phase = Math.floor((time - YEAR.at - slot * YEAR.step) / 2);
  ctx.save();
  // Greys, not alpha: the outline and the fill of a glyph overlap.
  ctx.fillStyle = ctx.strokeStyle = ['#616161', '#bfbfbf', '#fff'][phase]!;
  ink(ctx, ROLL[slot]![phase] ?? title[slot]!, x + measure(ctx, landed).width * stretch / UNIT, base, size, stretch);
  ctx.restore();
}

/** Three cards on black, one after another. None of this text stays over the photos. */
function intro(ctx: Ctx2D, frame: number, scene: Scene) {
  const time = frame * REF_FPS / FPS + 1e-6;
  ctx.save();
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = '#fff';
  ctx.lineJoin = 'round';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  if (time < OPENING_END) {
    // Without a year, "season..." moves up into its row.
    drawWords(ctx, scene, scene.title ? OPENING : OPENING.map(word => word.at > YEAR.at ? { ...word, base: 738 } : word), time);
    if (scene.title) drawYear(ctx, scene, scene.title, time);
  } else if (time < ENDING_END) {
    // The staggered layout belongs to the reference's own words. Other text gets one centred line.
    if (scene.subtitle === ENDING_TEXT) drawWords(ctx, scene, ENDING, time);
    else if (scene.subtitle && time >= ENDING[0]!.at) {
      fitText(ctx, scene.subtitle, W / 2, H / 2, {
        size: 120, family: `${SERIF_FONT}, ${scene.fontStack}`, color: '#fff', maxWidth: 900,
      });
    }
  } else drawWords(ctx, scene, NIGHT, time);
  ctx.restore();
}

function montage(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  const shot = beatAt(plan(scene), frame).beat;
  const photo = scene.photos[shot.photo];
  if (!photo) return;
  const t = clip((frame - shot.start) / Math.max(1, shot.end - shot.start - 1));
  coverPhoto(ctx, get(photo.id, 'L', sample(photo, shot, frame)), photo, -20, -20, W + 40, H + 40, 1.06 + 0.08 * ease.inOutCubic(t));
}

export const template: Template = {
  id: 'season-end',
  soundtrack: 'season-end',
  stage: { width: W, height: H },
  partialFrames: n => CUTS[n],
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  assetsAt(frame, scene): AssetReq[] {
    if (!scene.photos.length || frame < TITLE_END) return [];
    const { beat } = beatAt(plan(scene), frame);
    const photo = scene.photos[beat.photo]!;
    const photoSample = sample(photo, beat, frame);
    return [{ id: photo.id, tier: 'L', ...(photoSample === undefined ? {} : { sample: photoSample }) }];
  },
  draw(ctx, frame, scene, get) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    if (frame < TITLE_END) intro(ctx, frame, scene);
    else if (scene.photos.length) montage(ctx, frame, scene, get);
    const fade = clip((FADE_OUT - (scene.remainingFrames ?? TOTAL - frame)) / FADE_OUT);
    if (fade > 0) {
      ctx.fillStyle = 'rgba(0,0,0,' + ease.smooth(fade) + ')';
      ctx.fillRect(0, 0, W, H);
    }
  },
};
