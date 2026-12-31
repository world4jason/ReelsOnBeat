import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, measure } from '../shared/draw';
import { TITLE, titleLine } from '../shared/title-line';
import { sampleAtVideoFrame } from '../shared/video-timing';

/**
 * 城市旅誌 — dedicated storyboard, restored from the reference cut.
 *
 * The reference is not a plain full-screen montage. Its opening uses two
 * collages on black, then a two-photo split before the full-screen sequence:
 *
 *   frames   0–4    triptych + big title flash (the reference's first frames)
 *   frames   5–20   black
 *   frames  21–32   middle strip (photo 2)
 *   frames  33–44   top + middle strips (photos 1, 2)
 *   frames  45–103  full triptych (photos 1, 2, 3)
 *   frames  53–103  big yellow title and rules; subtitle from 66,
 *                   upper caption from 79, credit from 91
 *   frames 104–116  second collage: upper left (photo 4)
 *   frames 117–129  + upper right (photo 5)
 *   frames 130–142  + lower right (photo 6)
 *   frames 143–153  + lower left (photo 7)
 *   frames 154–167  upper half (photo 8)
 *   frames 168–179  + lower half (photo 9)
 *   frames 180–    full-screen hard cuts from photo 10, on the authored cues
 *
 * The editor's montage scheduler treats the first nine photos as the
 * opening (`openingPhotos` in editor-template.ts) and starts its paced
 * sequence at frame 180, so the opening must consume exactly photos 1–9
 * and the main sequence must not replay them.
 */

const W = 1080;
const H = 1920;
const SECONDS = 51.166666666666664;
const TOTAL = Math.round(SECONDS * FPS);
const OPENING_END = 180;
const OPENING_PHOTOS = 9;

// Authored main-sequence cue points from the reference, in seconds.
// The 5.18–6.0s split collage is drawn above. The next full-screen cut is 6.914s.
const CUTS = [
  6.914, 7.747, 8.614, 9.48, 10.314, 11.18, 11.98, 12.18,
  12.314, 12.88, 13.747, 14.58, 15.414, 16.28, 17.147, 18.814, 20.08,
  20.947, 21.78, 22.647, 23.514, 24.347, 25.214, 26.047, 26.914, 27.78,
  29.48, 30.314, 31.18, 32.014, 32.88, 33.714, 34.58, 35.447, 36.28,
  37.114, 37.98, 38.847, 39.68, 40.547, 41.414, 42.247, 43.114, 44.814,
  45.68, 46.514, 47.347, 48.214, 49.047, 49.914, 50.78,
];

type Shot = { start: number; end: number; photo: number };
type Plan = { shots: Shot[] };
const plans = new WeakMap<Scene, Plan>();

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (n: number) => ease.smooth(clamp(n));

function planFor(scene: Scene): Plan {
  const found = plans.get(scene);
  if (found) return found;
  const count = Math.max(1, scene.photos.length);
  const boundaries = [
    ...new Set([
      OPENING_END,
      ...CUTS.map(s => Math.round(s * FPS)).filter(f => f > OPENING_END && f < TOTAL),
      TOTAL,
    ]),
  ].sort((a, b) => a - b);
  // More photos than authored main slots: split the longest main holds,
  // never the opening. The paced editor schedule sets fixedCadence and
  // maps its own shots onto these slots, so it must see them unsplit.
  while (!scene.fixedCadence && OPENING_PHOTOS + boundaries.length - 1 < count) {
    let longest = 0;
    for (let i = 1; i < boundaries.length - 1; i++) {
      if (boundaries[i + 1]! - boundaries[i]! > boundaries[longest + 1]! - boundaries[longest]!) longest = i;
    }
    if (boundaries[longest + 1]! - boundaries[longest]! < 12) break;
    boundaries.splice(longest + 1, 0, Math.floor((boundaries[longest]! + boundaries[longest + 1]!) / 2));
  }
  const shots = boundaries.slice(0, -1).map((start, i) => ({
    start,
    end: boundaries[i + 1]!,
    photo: (OPENING_PHOTOS + i) % count,
  }));
  const result = { shots };
  plans.set(scene, result);
  return result;
}

function shotAt(plan: Plan, frame: number): Shot {
  return plan.shots.find(s => frame < s.end) ?? plan.shots.at(-1)!;
}

function sampleFor(photo: ScenePhoto, start: number, end: number, frame: number, localVideoClock = false) {
  if (!photo.samples) return undefined;
  if (localVideoClock) return sampleAtVideoFrame(photo, frame - start);
  const progress = clamp((frame - start) / Math.max(1, end - start));
  return Math.min(photo.samples - 1, Math.floor(progress * photo.samples));
}

type Cell = { photo: number; x: number; y: number; w: number; h: number; from: number; localVideoClock?: boolean };

// Clockwise reveal. Each photo stays in its quadrant as the next one enters.
const QUADRANTS: Cell[] = [
  { photo: 3, x: 0, y: 0, w: W / 2, h: H / 2, from: 104, localVideoClock: true },
  { photo: 4, x: W / 2, y: 0, w: W / 2, h: H / 2, from: 117, localVideoClock: true },
  { photo: 5, x: W / 2, y: H / 2, w: W / 2, h: H / 2, from: 130, localVideoClock: true },
  { photo: 6, x: 0, y: H / 2, w: W / 2, h: H / 2, from: 143, localVideoClock: true },
];
const QUADRANT_START = QUADRANTS[0]!.from;

/** Collage cells visible at an opening frame, in entrance order. */
function openingCells(frame: number): Cell[] {
  const strip = H / 3;
  if (frame < 5) {
    // Reference's opening flash: the finished triptych, title included.
    return [0, 1, 2].map(i => ({ photo: i, x: 0, y: i * strip, w: W, h: strip, from: 0 }));
  }
  if (frame < QUADRANT_START) {
    const cells: Cell[] = [];
    if (frame >= 33) cells.push({ photo: 0, x: 0, y: 0, w: W, h: strip, from: 33 });
    if (frame >= 21) cells.push({ photo: 1, x: 0, y: strip, w: W, h: strip, from: 21 });
    if (frame >= 45) cells.push({ photo: 2, x: 0, y: strip * 2, w: W, h: strip, from: 45 });
    return cells;
  }
  if (frame < 154) return QUADRANTS.filter(cell => frame >= cell.from);
  const cells: Cell[] = [{ photo: 7, x: 0, y: 0, w: W, h: H / 2, from: 154, localVideoClock: true }];
  if (frame >= 168) cells.push({ photo: 8, x: 0, y: H / 2, w: W, h: H / 2, from: 168, localVideoClock: true });
  return cells;
}

function photoAt(scene: Scene, index: number): ScenePhoto {
  return scene.photos[index % scene.photos.length]!;
}

function imageFor(get: AssetLookup, photo: ScenePhoto, start: number, end: number, frame: number, localVideoClock = false) {
  return get(photo.id, 'L', sampleFor(photo, start, end, frame, localVideoClock));
}

function tint(ctx: Ctx2D, color: string, amount: number) {
  ctx.save();
  ctx.globalAlpha = amount;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

const SHADOW = { x: 5, y: 6, color: 'rgba(0,0,0,.6)' };
const SOFT_SHADOW = { x: 2, y: 2, color: 'rgba(0,0,0,.5)' };

/** A thin rule with a dot at each end, and a heart in the middle of the small ones. */
function rule(ctx: Ctx2D, y: number, half: number, line: number, dot: number, heart = 0) {
  ctx.fillStyle = '#fff';
  const gap = heart * 1.5;
  ctx.fillRect(W / 2 - half, y - line / 2, half - gap, line);
  ctx.fillRect(W / 2 + gap, y - line / 2, half - gap, line);
  for (const x of [W / 2 - half, W / 2 + half]) {
    ctx.beginPath(); ctx.arc(x, y, dot, 0, Math.PI * 2); ctx.fill();
  }
  if (!heart) return;
  ctx.beginPath();
  ctx.moveTo(W / 2, y + heart);
  ctx.bezierCurveTo(W / 2 - heart * 2, y - heart * 0.3, W / 2 - heart * 0.8, y - heart * 1.6, W / 2, y - heart * 0.5);
  ctx.bezierCurveTo(W / 2 + heart * 0.8, y - heart * 1.6, W / 2 + heart * 2, y - heart * 0.3, W / 2, y + heart);
  ctx.fill();
}

/** Each part of the card cuts in on its own beat. The whole card flashes first. */
function drawBigTitle(ctx: Ctx2D, frame: number, scene: Scene) {
  const shows = (from: number) => frame < 5 || frame >= from;
  if (!shows(53)) return;
  rule(ctx, 775, 258, 4, 7);
  rule(ctx, 1174, 258, 4, 7);
  rule(ctx, 206, 54, 2, 3, 7);
  rule(ctx, 1751, 54, 2, 3, 7);
  titleLine(ctx, (scene.title.trim() || 'TRAVEL').toUpperCase(), {
    x: 490, y: 1031, size: 205, family: TITLE.dryBrush, color: '#f0cb14', maxWidth: W * 0.84,
    stretch: 0.8, skew: 0.24, stroke: 2, shadow: SHADOW,
  });
  if (shows(66)) titleLine(ctx, (scene.subtitle.trim() || 'recap').toLowerCase(), {
    x: 540, y: 1086, size: 93, stroke: 3, family: TITLE.brush, color: '#fff', maxWidth: W * 0.6, stretch: 1.18, shadow: SHADOW,
  });
  const small = { family: TITLE.rounded, weight: 700, color: '#fff', maxWidth: W * 0.5, shadow: SOFT_SHADOW };
  if (shows(79)) titleLine(ctx, 'TRAVEL VLOG', { ...small, x: 538, y: 244, size: 34, stretch: 1 });
  if (shows(91)) titleLine(ctx, 'a video by me', { ...small, x: 540, y: 1730, size: 22, stretch: 0.93 });
}

function drawOpening(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  for (const cell of openingCells(frame)) {
    const photo = photoAt(scene, cell.photo);
    const zoom = 1.05 + 0.05 * smooth((frame - cell.from) / 60);
    coverPhoto(ctx, imageFor(get, photo, cell.from, OPENING_END, frame, cell.localVideoClock), photo, cell.x, cell.y, cell.w, cell.h, zoom);
  }
  tint(ctx, '#0d2b33', 0.16);
  if (frame < QUADRANT_START) drawBigTitle(ctx, frame, scene);
}

/** Two differently set words, centred together on one baseline. */
function runningLine(ctx: Ctx2D, y: number, parts: { text: string; font: string; color: string }[], gap: number, stretch: number) {
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const widths = parts.map(part => { ctx.font = part.font; return measure(ctx, part.text).width; });
  const total = widths.reduce((sum, width) => sum + width, gap * (parts.length - 1));
  const fit = Math.min(1, W * 0.88 / (total * stretch));
  ctx.translate(W / 2, y);
  ctx.scale(stretch * fit, fit);
  let x = -total / 2;
  parts.forEach((part, index) => {
    ctx.font = part.font;
    ctx.fillStyle = SOFT_SHADOW.color;
    ctx.fillText(part.text, x + SOFT_SHADOW.x, SOFT_SHADOW.y);
    ctx.fillStyle = part.color;
    ctx.fillText(part.text, x, 0);
    x += widths[index]! + gap;
  });
  ctx.restore();
}

function drawMain(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  const shot = shotAt(planFor(scene), frame);
  const photo = photoAt(scene, shot.photo);
  const p = clamp((frame - shot.start) / Math.max(1, shot.end - shot.start - 1));
  // Hard cuts, as authored. Motion inside the shot replaces the
  // reference's moving footage: a slow push-in with a slight pan.
  const direction = shot.photo % 2 === 0 ? 1 : -1;
  const dx = direction * (p - 0.5) * W * 0.02;
  ctx.save();
  ctx.translate(dx, 0);
  coverPhoto(ctx, imageFor(get, photo, shot.start, shot.end, frame), photo, -24, -24, W + 48, H + 48, 1.04 + 0.05 * ease.inOutCubic(p));
  ctx.restore();
  tint(ctx, frame < TOTAL * 0.5 ? '#173a44' : '#0b1224', 0.2);
  // Fixed small title and credit for the whole main sequence; they never move.
  const title = (scene.title.trim() || 'TRAVEL').toUpperCase();
  const subtitle = (scene.subtitle.trim() || 'RECAP').toUpperCase();
  runningLine(ctx, 184, [
    { text: title, font: `italic 700 34px ${TITLE.rounded}`, color: '#fff' },
    { text: subtitle, font: `italic 700 34px ${TITLE.rounded}`, color: '#ee8412' },
  ], 9, 0.98);
  runningLine(ctx, 1758, [
    { text: 'a video by', font: `500 23px ${TITLE.sans}`, color: '#fff' },
    { text: 'me', font: `900 23px ${TITLE.sans}`, color: '#fff' },
  ], 6, 1);
}

export const template: Template = {
  id: 'city-recap',
  soundtrack: 'city-recap',
  stage: { width: W, height: H },
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  assetsAt(frame, scene): AssetReq[] {
    if (!scene.photos.length) return [];
    const reqs: AssetReq[] = [];
    const seen = new Set<string>();
    const add = (index: number, start: number, end: number, localVideoClock = false) => {
      const photo = photoAt(scene, index);
      const sample = sampleFor(photo, start, end, frame, localVideoClock);
      const key = `${photo.id}:${sample ?? 'poster'}`;
      if (seen.has(key)) return;
      seen.add(key);
      reqs.push({ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) });
    };
    if (frame < OPENING_END) {
      for (const cell of openingCells(frame)) add(cell.photo, cell.from, OPENING_END, cell.localVideoClock);
    } else {
      const shot = shotAt(planFor(scene), frame);
      add(shot.photo, shot.start, shot.end);
    }
    return reqs;
  },
  draw(ctx, frame, scene, get) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);
    if (!scene.photos.length) return;
    if (frame < OPENING_END) drawOpening(ctx, frame, scene, get);
    else drawMain(ctx, frame, scene, get);
  },
};
