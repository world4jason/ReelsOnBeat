import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';

/**
 * 城市旅誌 — dedicated storyboard, restored from the reference cut.
 *
 * The reference is not a plain full-screen montage. Its first 155 frames are
 * two collages on black, and only then does the full-screen sequence start:
 *
 *   frames   0–4    triptych + big title flash (the reference's first frames)
 *   frames   5–20   black
 *   frames  21–32   middle strip (photo 2)
 *   frames  33–44   top + middle strips (photos 1, 2)
 *   frames  45–59   full triptych (photos 1, 2, 3)
 *   frames  60–74   big yellow title joins
 *   frames  75–104  subtitle joins, triptych holds
 *   frames 105–119  second collage: left tall cell (photo 4)
 *   frames 120–135  + right-top cell (photo 5)
 *   frames 136–143  + right-bottom cell (photo 6)
 *   frames 144–154  right-bottom splits (photos 6, 7)
 *   frames 155–    full-screen hard cuts from photo 8, on the authored cues
 *
 * The editor's montage scheduler treats the first seven photos as the
 * opening (`openingPhotos` in editor-template.ts) and starts its paced
 * sequence at frame 155, so the opening must consume exactly photos 1–7
 * and the main sequence must not replay them.
 */

const W = 1080;
const H = 1920;
const SECONDS = 51.166666666666664;
const TOTAL = Math.round(SECONDS * FPS);
const OPENING_END = 155;
const OPENING_PHOTOS = 7;

// Authored main-sequence cue points from the reference, in seconds.
// The opening cues (0.147 / 3.48 / 5.18) are the collage boundaries above.
const CUTS = [
  5.18, 6.047, 6.914, 7.747, 8.614, 9.48, 10.314, 11.18, 11.98, 12.18,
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

function sampleFor(photo: ScenePhoto, start: number, end: number, frame: number) {
  if (!photo.samples) return undefined;
  const progress = clamp((frame - start) / Math.max(1, end - start));
  return Math.min(photo.samples - 1, Math.floor(progress * photo.samples));
}

type Cell = { photo: number; x: number; y: number; w: number; h: number; from: number };

/** Collage cells visible at an opening frame, in entrance order. */
function openingCells(frame: number): Cell[] {
  const strip = H / 3;
  if (frame < 5) {
    // Reference's opening flash: the finished triptych, title included.
    return [0, 1, 2].map(i => ({ photo: i, x: 0, y: i * strip, w: W, h: strip, from: 0 }));
  }
  if (frame < 105) {
    const cells: Cell[] = [];
    if (frame >= 33) cells.push({ photo: 0, x: 0, y: 0, w: W, h: strip, from: 33 });
    if (frame >= 21) cells.push({ photo: 1, x: 0, y: strip, w: W, h: strip, from: 21 });
    if (frame >= 45) cells.push({ photo: 2, x: 0, y: strip * 2, w: W, h: strip, from: 45 });
    return cells;
  }
  // Second collage: left tall cell, right-top, then the right-bottom
  // cell splits in two. The lower-left quadrant stays black, as authored.
  const cells: Cell[] = [{ photo: 3, x: 0, y: 0, w: W / 2, h: H * 0.55, from: 105 }];
  if (frame >= 120) cells.push({ photo: 4, x: W / 2, y: 0, w: W / 2, h: H * 0.55, from: 120 });
  if (frame >= 144) {
    cells.push({ photo: 5, x: W / 2, y: H * 0.55, w: W / 4, h: H * 0.45, from: 136 });
    cells.push({ photo: 6, x: W * 0.75, y: H * 0.55, w: W / 4, h: H * 0.45, from: 144 });
  } else if (frame >= 136) {
    cells.push({ photo: 5, x: W / 2, y: H * 0.55, w: W / 2, h: H * 0.45, from: 136 });
  }
  return cells;
}

function photoAt(scene: Scene, index: number): ScenePhoto {
  return scene.photos[index % scene.photos.length]!;
}

function imageFor(get: AssetLookup, photo: ScenePhoto, start: number, end: number, frame: number) {
  return get(photo.id, 'L', sampleFor(photo, start, end, frame));
}

function tint(ctx: Ctx2D, color: string, amount: number) {
  ctx.save();
  ctx.globalAlpha = amount;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function drawBigTitle(ctx: Ctx2D, frame: number, scene: Scene) {
  const title = (scene.title.trim() || 'TRAVEL').toUpperCase();
  const subtitle = (scene.subtitle.trim() || 'recap').toLowerCase();
  const flash = frame < 5;
  if (!flash && frame < 60) return;
  const p = flash ? 1 : smooth((frame - 60) / 4);
  ctx.save();
  ctx.globalAlpha = p;
  // Thin frame lines around the title block, as in the reference.
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 3;
  const boxW = W * 0.72;
  const boxX = (W - boxW) / 2;
  const top = H * 0.405;
  const bottom = H * 0.545;
  ctx.beginPath();
  ctx.moveTo(boxX, top); ctx.lineTo(boxX + boxW, top);
  ctx.moveTo(boxX, bottom); ctx.lineTo(boxX + boxW, bottom);
  ctx.moveTo(boxX, bottom); ctx.lineTo(boxX + boxW * 0.32, top + (bottom - top) * 0.55);
  ctx.moveTo(boxX + boxW, bottom); ctx.lineTo(boxX + boxW * 0.68, top + (bottom - top) * 0.55);
  ctx.stroke();
  // Graffiti slant for the big word.
  ctx.translate(W / 2, H * 0.475);
  ctx.transform(1, 0, -0.16, 1, 0, 0);
  ctx.translate(-W / 2, -H * 0.475);
  fitText(ctx, title, W / 2, H * 0.475, {
    size: 196, family: 'Anton, Arial, sans-serif', color: '#f5c518',
    weight: 900, align: 'center', maxWidth: W * 0.84,
  });
  ctx.restore();
  if (flash || frame >= 75) {
    const q = flash ? 1 : smooth((frame - 75) / 4);
    ctx.save();
    ctx.globalAlpha = q;
    ctx.translate(W / 2, H * 0.53);
    ctx.transform(1, 0, -0.22, 1, 0, 0);
    ctx.translate(-W / 2, -H * 0.53);
    fitText(ctx, subtitle, W / 2, H * 0.53, {
      size: 88, family: 'Georgia, serif', color: '#ffffff',
      weight: 600, align: 'center', maxWidth: W * 0.6,
    });
    ctx.restore();
  }
}

function drawOpening(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  for (const cell of openingCells(frame)) {
    const photo = photoAt(scene, cell.photo);
    const zoom = 1.05 + 0.05 * smooth((frame - cell.from) / 60);
    coverPhoto(ctx, imageFor(get, photo, cell.from, OPENING_END, frame), photo, cell.x, cell.y, cell.w, cell.h, zoom);
  }
  tint(ctx, '#0d2b33', 0.16);
  if (frame < 105) drawBigTitle(ctx, frame, scene);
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
  // Fixed small title for the whole main sequence; it never moves.
  const title = (scene.title.trim() || 'TRAVEL').toUpperCase();
  const subtitle = (scene.subtitle.trim() || 'RECAP').toUpperCase();
  fitText(ctx, `${title}  `, W / 2, H * 0.075, {
    size: 40, family: 'Anton, Arial, sans-serif', color: '#ffffff',
    weight: 700, align: 'right', maxWidth: W * 0.44,
  });
  fitText(ctx, `  ${subtitle}`, W / 2, H * 0.075, {
    size: 40, family: 'Anton, Arial, sans-serif', color: '#df8a49',
    weight: 900, align: 'left', maxWidth: W * 0.44,
  });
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
    const add = (index: number, start: number, end: number) => {
      const photo = photoAt(scene, index);
      const sample = sampleFor(photo, start, end, frame);
      const key = `${photo.id}:${sample ?? 'poster'}`;
      if (seen.has(key)) return;
      seen.add(key);
      reqs.push({ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) });
    };
    if (frame < OPENING_END) {
      for (const cell of openingCells(frame)) add(cell.photo, cell.from, OPENING_END);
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
