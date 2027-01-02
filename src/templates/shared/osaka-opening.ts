import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, Ctx2D, Scene, ScenePhoto } from '../contract';
import { coverPhoto, displayFont } from './draw';

const W = 1280;
const H = 720;
/** The reference runs at 25 fps. Every time below is one of its frames, read off the footage. */
const SOURCE_FPS = 25;
const at = (sourceFrame: number) => Math.round(sourceFrame / SOURCE_FPS * FPS);
export const sourceFrame = (frame: number) => frame / FPS * SOURCE_FPS;
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const mix = (from: number, to: number, p: number) => from + (to - from) * p;
/** Panel edges were measured on a 384 px wide proof. */
const px = (proof: number) => proof / 384 * W;

export const POSTER_CUTS = [0, 20, 42].map(at);
export const MONTAGE = at(65);
const TRIPTYCHS = [at(102), at(114)] as const;
export const OPENING_END = at(125);
export const TINT_END = at(129);

/** First frame of each of the 12 opening items: three posters, the wide shot, then eight strips. */
export const OPENING_STARTS = [...POSTER_CUTS, ...[65, 67, 73, 75, 80, 81, 90, 94, 97].map(at)];
export const OPENING_SLOTS = OPENING_STARTS.length;
/** Strips stay up beside later ones, and six of them come back in the tinted triptychs. */
const OPENING_ENDS = [...POSTER_CUTS.slice(1), MONTAGE,
  ...[84, 114, 114, 114, 125, 125, 125, 102, 102].map(at)];

export function openingSpan(slot: number) {
  return { start: OPENING_STARTS[slot]!, end: OPENING_ENDS[slot]! };
}

export type Panel = { slot: number; left: number; right: number; from: number; to: number; tint?: Tint };
type Tint = { light: string; shadow: string };
export const TINTS: readonly Tint[] = [
  { light: '#86cfe0', shadow: '#04202c' },
  { light: '#ff6275', shadow: '#3d0012' },
  { light: '#d3e02c', shadow: '#1b2704' },
];
export const TRIPTYCH_EDGES = [0, 114, 269, 384];

function stripsAt(t: number): Panel[] {
  // The first strip gives way as neighbours open on either side of it.
  const squeeze = ease.outCubic(clamp((t - 73) / 5));
  const left = mix(112, 145, squeeze);
  const right = mix(246, 237, squeeze);
  const opening = (start: number, from: number, to: number, frames = 5): [number, number] => {
    const p = ease.outCubic(clamp((t - start + 1) / frames));
    const middle = (from + to) / 2;
    return [mix(middle, from, p), mix(middle, to, p)];
  };
  const panels: Panel[] = [];
  const add = (slot: number, start: number, edges: [number, number], from: number, to: number) => {
    if (t >= start) panels.push({ slot, left: edges[0], right: edges[1], from, to });
  };
  add(t >= 90 ? 9 : 4, 67, t < 70 ? opening(67, 112, 246, 4) : [left, right], 112, 246);
  add(t >= 94 ? 10 : 5, 73, opening(73, 69, 145), 69, 145);
  add(t >= 97 ? 11 : 6, 75, opening(75, 237, 311), 237, 311);
  add(7, 80, opening(80, 0, 69, 3), 0, 69);
  add(8, 81, opening(81, 311, 384, 3), 311, 384);
  return panels;
}

export function panelsAt(frame: number): Panel[] {
  if (frame < MONTAGE || frame >= OPENING_END) return [];
  if (frame < TRIPTYCHS[0]) return stripsAt(sourceFrame(frame + 0.5));
  const slots = frame < TRIPTYCHS[1] ? [6, 5, 4] : [7, 9, 8];
  return slots.map((slot, index) => {
    const left = TRIPTYCH_EDGES[index]!;
    const right = TRIPTYCH_EDGES[index + 1]!;
    return { slot, left, right, from: left, to: right, tint: TINTS[index]! };
  });
}

/** Every item the opening paints on this frame, back to front. */
export function openingSlots(frame: number): number[] {
  if (frame < MONTAGE) return [frame < POSTER_CUTS[1]! ? 0 : frame < POSTER_CUTS[2]! ? 1 : 2];
  const slots = panelsAt(frame).map(panel => panel.slot);
  return frame < OPENING_ENDS[3]! ? [3, ...slots] : slots;
}

/** Turns what is already on the canvas into a two-ink print, inside the current clip. */
export function duotone(
  ctx: Ctx2D, light: string | CanvasGradient, shadow: string, alpha = 1, paper?: string, width = W, height = H,
) {
  ctx.save();
  ctx.globalAlpha = alpha;
  // Posters keep a paper-bright floor, so the sun still reads as a sun over a night shot. They are
  // not pushed brighter than that: clipping would erase a pale photo. Triptychs take a small push.
  const lift = paper ? ['screen', paper] as const : ['color-dodge', '#303030'] as const;
  for (const [mode, fill] of [
    ['saturation', '#808080'], lift, ['multiply', light], ['lighten', shadow],
  ] as const) {
    ctx.globalCompositeOperation = mode;
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, width, height);
  }
  ctx.restore();
}

/** A hand-torn vertical edge. The offsets are fixed, so preview and export agree. */
function tornEdge(ctx: Ctx2D, x: number, seed: number, reverse = false) {
  const steps = 44;
  for (let index = 0; index <= steps; index++) {
    const step = reverse ? steps - index : index;
    const jitter = Math.sin(step * 2.7 + seed * 78.233) * 4.5 + Math.sin(step * 0.4 + seed) * 3;
    ctx.lineTo(x + jitter, step / steps * H);
  }
}

type PhotoPainter = (slot: number) => { photo: ScenePhoto; image: CanvasImageSource } | undefined;

function drawPanel(ctx: Ctx2D, panel: Panel, find: PhotoPainter, progress: number) {
  const item = find(panel.slot);
  if (!item || panel.right - panel.left < 1) return;
  const left = panel.left <= 0 ? -12 : px(panel.left);
  const right = panel.right >= 384 ? W + 12 : px(panel.right);
  ctx.save();
  const outline = () => {
    ctx.beginPath();
    tornEdge(ctx, left, panel.from);
    tornEdge(ctx, right, panel.to, true);
    ctx.closePath();
  };
  outline();
  ctx.save();
  ctx.clip();
  const x = px(panel.from) - 14;
  // The photo keeps its place while the strip opens over it.
  coverPhoto(ctx, item.image, item.photo, x, 0, px(panel.to) + 14 - x, H, 1.03 + 0.04 * progress);
  if (panel.tint) duotone(ctx, panel.tint.light, panel.tint.shadow);
  ctx.restore();
  ctx.strokeStyle = '#080506';
  ctx.lineWidth = 7;
  outline();
  ctx.stroke();
  ctx.restore();
}

const GLYPH_ROWS = [0.167, 0.456, 0.828];

function column(ctx: Ctx2D, scene: Scene, value: string, side: -1 | 1, t: number, color: string) {
  const chars = Array.from(value.trim());
  if (!chars.length) return;
  const rows = chars.length === 3 ? GLYPH_ROWS
    : chars.map((_, index) => (index + 0.5) / chars.length * 0.96 + 0.02);
  const size = Math.min(200, H * 0.96 / chars.length * 0.9);
  const home = W * (side < 0 ? 0.15 : 0.846);
  ctx.save();
  ctx.font = `900 ${size}px ${displayFont(scene)}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  // No system face is as heavy as the poster lettering, so an outline adds the weight.
  ctx.strokeStyle = color;
  ctx.lineWidth = size * 0.03;
  ctx.lineJoin = 'round';
  chars.forEach((char, index) => {
    const order = index * 3 / chars.length;
    const enter = 1 - ease.outCubic(clamp((t + 0.4 - order * 1.5) / 5));
    const leave = clamp((t - 54.6 - (3 - order) * 1.2) / 6) ** 2;
    const away = Math.max(enter, leave);
    if (away >= 1) return;
    ctx.save();
    ctx.translate(home + side * away * W * 0.32, rows[index]! * H);
    // The poster lettering is wide, close to 3:2.
    ctx.scale(1.48, 1);
    ctx.strokeText(char, 0, 0);
    ctx.fillText(char, 0, 0);
    ctx.restore();
  });
  ctx.restore();
}

/** The small romaji line belongs to the original place names, so custom titles go without it. */
function romaji(ctx: Ctx2D, value: string, name: string, line: string, x: number, t: number, color: string) {
  if (value.trim() !== name) return;
  const typed = Math.floor(Math.min(clamp((t - 6) / 6), 1 - clamp((t - 56) / 4)) * line.length);
  if (typed <= 0) return;
  ctx.save();
  ctx.font = '700 19px Figtree, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  const gap = 276 / (line.length - 1);
  Array.from(line).slice(0, typed).forEach((char, index) =>
    ctx.fillText(char, x - 138 + index * gap, H * 0.64));
  ctx.restore();
}

function drawPoster(ctx: Ctx2D, scene: Scene, frame: number, find: PhotoPainter) {
  const variant = openingSlots(frame)[0]!;
  const t = sourceFrame(frame);
  const item = find(variant);
  const push = variant === 0 ? 1.03 + 0.24 * (1 - ease.outCubic(clamp(t / 10)))
    : variant === 1 ? mix(1.03, 1.08, clamp((t - 20) / 22))
      : 1.03 + 0.24 * clamp((t - 60) / 5) ** 2;
  if (item) coverPhoto(ctx, item.image, item.photo, 0, 0, W, H, push);
  if (variant === 1) {
    ctx.fillStyle = 'rgba(4,4,10,.3)';
    ctx.fillRect(0, 0, W, H);
  } else {
    const first = variant === 0;
    const grow = first ? clamp(t / 19) : clamp((t - 42) / 22);
    const radius = first ? mix(140, 290, 1 - (1 - grow) ** 2.2) : mix(253, 198, grow);
    const centerY = H * mix(first ? 0.488 : 0.474, 0.4, grow);
    const paper = ctx.createLinearGradient(0, 0, 0, H);
    const stops = first ? ['#ff6a48', '#ffb06a', '#ee4c30'] : ['#2674ad', '#2bb8e2', '#2283a6'];
    stops.forEach((color, index) => paper.addColorStop([0, 0.47, 1][index]!, color));
    const ink = first ? '#4a0a12' : '#0b2b3a';
    // Outside the disc first, then the disc, so the photo reads as ink over a solid sun.
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W, H);
    ctx.arc(W / 2, centerY, radius, 0, Math.PI * 2, true);
    ctx.clip('evenodd');
    duotone(ctx, paper, ink, 1, '#9a9a9a');
    ctx.restore();
    ctx.save();
    ctx.beginPath();
    ctx.arc(W / 2, centerY, radius, 0, Math.PI * 2);
    ctx.clip();
    duotone(ctx, first ? '#fff8ac' : '#ffda92', ink, 1, '#b0b0b0');
    ctx.restore();
  }
  const color = ['#86071c', '#fdf4dc', '#f6f5f0'][variant]!;
  column(ctx, scene, scene.title, -1, t, color);
  column(ctx, scene, scene.subtitle, 1, t, color);
  romaji(ctx, scene.title, '通天閣', 'TSUTENKAKU', W * 0.15, t, color);
  romaji(ctx, scene.subtitle, '新世界', 'SHINSEKAI', W * 0.846, t, color);
}

/** Posters, strips and triptychs: the first five seconds of the reference. */
export function drawOpening(
  ctx: Ctx2D, scene: Scene, frame: number, get: AssetLookup,
  sampleFor: (photo: ScenePhoto, slot: number) => number | undefined,
) {
  const find: PhotoPainter = slot => {
    const photo = scene.photos[slot];
    return photo && { photo, image: get(photo.id, 'L', sampleFor(photo, slot)) };
  };
  if (frame < MONTAGE) {
    drawPoster(ctx, scene, frame, find);
    return;
  }
  const progress = clamp((frame - MONTAGE) / (OPENING_END - MONTAGE));
  const wide = frame < OPENING_ENDS[3]! ? find(3) : undefined;
  if (wide) coverPhoto(ctx, wide.image, wide.photo, 0, 0, W, H, 1.03 + 0.04 * progress);
  for (const panel of panelsAt(frame)) drawPanel(ctx, panel, find, progress);
}

/** The first full shot after the triptych starts in its three inks and clears to natural colour. */
export function drawTintRelease(ctx: Ctx2D, frame: number) {
  if (frame < OPENING_END || frame >= TINT_END) return;
  const alpha = 1 - (frame - OPENING_END) / (TINT_END - OPENING_END);
  TINTS.forEach((tint, index) => {
    const left = px(TRIPTYCH_EDGES[index]!);
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, 0, px(TRIPTYCH_EDGES[index + 1]!) - left, H);
    ctx.clip();
    duotone(ctx, tint.light, tint.shadow, alpha);
    ctx.restore();
  });
}
