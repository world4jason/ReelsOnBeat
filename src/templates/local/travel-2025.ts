import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, measure } from '../shared/draw';
import { TITLE, titleLine } from '../shared/title-line';
import { dust, FILM_FRAMES, filmFrames, filmGate, grain, halftone, onLayer, type Paint } from '../shared/film-look';
import { BRUSH_FRAMES, brushFlash, diagonalSplit, slatsIn, SLATS_FRAMES, SPLIT_FRAMES, stripsIn, STRIPS_FRAMES } from '../shared/photo-wipes';
import { CRUMPLE_FRAMES, crumpleOpen, NEWS_FRAMES, newsSweep, tearOpen, TEAR_FRAMES } from '../shared/torn-paper';

const W = 1080;
const H = 1920;
const TOTAL = 1184;
const INTRO = 120;
const DISSOLVE_FRAMES = 16;

/** How a shot takes over from the one before it. The frames count from the start of the shot. */
const FRAMES = {
  cut: 0, split: SPLIT_FRAMES, tear: TEAR_FRAMES, news: NEWS_FRAMES, crumple: CRUMPLE_FRAMES, dissolve: DISSOLVE_FRAMES,
  film: FILM_FRAMES, strips: STRIPS_FRAMES, slats: SLATS_FRAMES, brush: BRUSH_FRAMES,
} as const;
type Entrance = keyof typeof FRAMES;

/** Every shot of the reference, from the first frame on which its transition can be seen. */
const REFERENCE: readonly (readonly [start: number, entrance: Entrance])[] = [
  [120, 'cut'], [149, 'cut'], [183, 'cut'], [209, 'split'], [251, 'cut'], [286, 'cut'], [312, 'tear'], [354, 'cut'],
  [383, 'news'], [422, 'cut'], [447, 'crumple'], [490, 'cut'], [524, 'cut'], [558, 'cut'], [584, 'dissolve'], [626, 'cut'],
  [660, 'cut'], [694, 'cut'], [710, 'film'], [763, 'cut'], [797, 'cut'], [824, 'strips'], [865, 'cut'], [899, 'cut'],
  [931, 'cut'], [960, 'slats'], [1001, 'cut'], [1035, 'cut'], [1065, 'brush'], [1104, 'cut'], [1138, 'cut'],
];
const startOf = (entrance: Entrance) => REFERENCE.find(shot => shot[1] === entrance)![0];
/** After the reference ends, longer cuts alternate these with plain cuts, as it does itself. */
const ENCORE = (['strips', 'tear', 'slats', 'news', 'split', 'crumple', 'brush', 'film'] as const).map(startOf);
const PLAIN = startOf('cut');

type Shot = { start: number; end: number; photo: number; entrance: Entrance };
const plans = new WeakMap<Scene, Shot[]>();

/** The opening already shows photos 1-5 (hero plus four tiles); the montage continues from photo 6. */
const OPENING_PHOTOS = 5;

function planFor(scene: Scene): Shot[] {
  const known = plans.get(scene);
  if (known) return known;
  const spans = REFERENCE.map(([start, entrance], i) => ({ start, end: REFERENCE[i + 1]?.[0] ?? TOTAL, entrance }));
  // More photos than shots: halve the longest clear stretch, never a transition.
  const clear = (shot: (typeof spans)[number]) => shot.end - shot.start - FRAMES[shot.entrance];
  const target = scene.photos.length > OPENING_PHOTOS ? scene.photos.length - OPENING_PHOTOS : scene.photos.length;
  while (!scene.fixedCadence && spans.length < target) {
    const longest = spans.reduce((best, shot, i) => (clear(shot) > clear(spans[best]!) ? i : best), 0);
    const shot = spans[longest]!;
    if (clear(shot) < 6) break;
    const middle = shot.end - Math.floor(clear(shot) / 2);
    spans.splice(longest, 1, { ...shot, end: middle }, { start: middle, end: shot.end, entrance: 'cut' });
  }
  const offset = scene.photos.length > OPENING_PHOTOS ? OPENING_PHOTOS : 0;
  const plan = spans.map((shot, i) => ({ ...shot, photo: (i + offset) % Math.max(1, scene.photos.length) }));
  plans.set(scene, plan);
  return plan;
}

function shotAt(scene: Scene, frame: number) {
  const plan = planFor(scene);
  const found = plan.findIndex(shot => frame < shot.end);
  const index = found < 0 ? plan.length - 1 : found;
  const shot = plan[index]!;
  const step = Math.floor(frame - shot.start);
  return { shot, previous: step < FRAMES[shot.entrance] ? plan[index - 1] : undefined, step };
}

const sampleAt = (photo: ScenePhoto, frame: number, start: number, end: number) => photo.samples
  ? Math.min(photo.samples - 1, Math.floor(Math.max(0, Math.min(1, (frame - start) / Math.max(1, end - start))) * photo.samples))
  : undefined;

/** The four tiles of the title grid, in the order they pop in: photo 2 to 5. */
const TILES = [
  { from: 57, x: 0, y: 0 }, { from: 62, x: 1, y: 0 }, { from: 69, x: 1, y: 1 }, { from: 75, x: 0, y: 1 },
] as const;
const BRUSH_FROM = 115;
const NEXT_FROM = 118;

function assetsAt(frame: number, scene: Scene): AssetReq[] {
  if (!scene.photos.length) return [];
  const list: AssetReq[] = [];
  const add = (index: number, start: number, end: number) => {
    const photo = scene.photos[index % scene.photos.length]!;
    if (list.some(item => item.id === photo.id)) return;
    const sample = sampleAt(photo, Math.min(frame, end - 1), start, end);
    list.push({ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) });
  };
  if (frame < INTRO) {
    add(0, 0, INTRO);
    if (frame < NEXT_FROM) TILES.forEach((tile, i) => { if (frame >= tile.from) add(i + 1, 0, INTRO); });
    return list;
  }
  const { shot, previous } = shotAt(scene, frame);
  add(shot.photo, shot.start, shot.end);
  if (previous) add(previous.photo, previous.start, previous.end);
  return list;
}

/** Every step of the brush flash is held a little differently in the opening, so it is spelled out. */
const INTRO_BRUSH = [4, 6, 6, 7, 9, 10, 10, 11] as const;

function drawShot(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup, scale: number) {
  const { shot, previous, step } = shotAt(scene, frame);
  const painter = (part: Shot): Paint => {
    const photo = scene.photos[part.photo]!;
    const at = Math.min(frame, part.end - 1);
    const image = get(photo.id, 'L', sampleAt(photo, at, part.start, part.end));
    const zoom = 1.02 + 0.04 * Math.min(1, (frame - part.start) / (part.end - part.start));
    return c => coverPhoto(c, image, photo, 0, 0, W, H, zoom);
  };
  const after = painter(shot);
  if (!previous) {
    after(ctx);
    // The last strokes of the opening flash fall on the first photo.
    if (shot.start === INTRO && step < 3) brushFlash(ctx, W, H, INTRO_BRUSH[step + INTRO - BRUSH_FROM]!, after, after);
    return;
  }
  const before = painter(previous);
  switch (shot.entrance) {
    case 'split': return diagonalSplit(ctx, W, H, step, before, after);
    case 'tear': return tearOpen(ctx, W, H, step, before, c => {
      // The clip belongs to the stage; the print is made on its own layer and shows through the rip.
      onLayer(c, W, H, scale, layer => { after(layer); halftone(layer, W, H, '#151515', '#eceae4', 10); });
    }, after);
    case 'news': return newsSweep(ctx, W, H, step, before, after);
    case 'crumple': return crumpleOpen(ctx, W, H, step, before, after);
    case 'film': {
      const old = scene.photos[previous.photo]!;
      const image = get(old.id, 'L', sampleAt(old, previous.end - 1, previous.start, previous.end));
      return filmFrames(ctx, W, H, step, before, turnedPhoto(image, old));
    }
    case 'strips': return stripsIn(ctx, W, H, step, before, after);
    case 'slats': return slatsIn(ctx, W, H, step, before, after);
    case 'brush': return brushFlash(ctx, W, H, step, before, after);
    default:
      before(ctx);
      ctx.save();
      ctx.globalAlpha = (step + 1) / (DISSOLVE_FRAMES + 1);
      after(ctx);
      ctx.restore();
  }
}

const turnedPhoto = (image: CanvasImageSource, photo: ScenePhoto) => (ctx: Ctx2D, w: number, h: number) => {
  ctx.rotate(Math.PI / 2);
  coverPhoto(ctx, image, photo, -h / 2, -w / 2, h, w, 1.05);
};

/** Step of the film-frame sequence shown on each opening frame from 36 to 53. */
const INTRO_FILM = [1, 1, 3, 3, 5, 5, 5, 7, 8, 8, 10, 10, 12, 13, 14, 15, 15, 15] as const;

function drawOpening(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup, scale: number) {
  const pick = (index: number) => {
    const photo = scene.photos[index % scene.photos.length]!;
    return { photo, image: get(photo.id, 'L', sampleAt(photo, frame, 0, INTRO)) };
  };
  const hero = pick(0);
  const full: Paint = c => coverPhoto(c, hero.image, hero.photo, 0, 0, W, H, 1.02 + 0.03 * frame / INTRO);
  const turned = turnedPhoto(hero.image, hero.photo);
  if (frame < 3) return filmFrames(ctx, W, H, 12, full, turned);
  if (frame < 36) { full(ctx); return shutter(ctx, frame); }
  if (frame < 54) return filmFrames(ctx, W, H, INTRO_FILM[frame - 36]!, full, turned);
  if (frame < 57) {
    if (frame === 54) { ctx.save(); ctx.translate(W / 2, H / 2); turned(ctx, W, H); ctx.restore(); } else full(ctx);
    return frame < 56 ? colourSpill(ctx) : undefined;
  }
  const grid: Paint = c => {
    if (frame < 58) full(c);
    else if (frame < TILES[3].from) onLayer(c, W, H, scale, layer => { full(layer); halftone(layer, W, H, '#2a160d', '#e9d59c'); });
    TILES.forEach((tile, i) => {
      if (frame < tile.from) return;
      const { image, photo } = pick(i + 1);
      coverPhoto(c, image, photo, tile.x * W / 2, tile.y * H / 2, W / 2, H / 2, 1.04);
    });
  };
  if (frame < BRUSH_FROM) return grid(ctx);
  brushFlash(ctx, W, H, INTRO_BRUSH[frame - BRUSH_FROM]!, grid, full);
}

/** A dark and a pale panel slide apart on a slant. Each row is a frame from 3: panel edges at the left and right. */
const SHUTTER = [
  [1.02, 1.02, 1.02, 1.02], [1, 1.01, 0.92, 1.02], [0.8, 0.97, 0.8, 0.97], [0.65, 0.82, 0.65, 0.82], [0.47, 0.65, 0.47, 0.65],
  [0.32, 0.52, 0.69, 0.51], [0.18, 0.36, 0.82, 0.64], [0.09, 0.26, 0.91, 0.73], [0.05, 0.21, 0.98, 0.8], [0, 0.16, 1.02, 0.85],
  [-0.05, 0.1, 1.05, 0.89], [-0.1, 0.05, 1.08, 0.93], [-0.2, 0.02, 1.1, 0.96], [-0.2, 0, 1.12, 0.985],
] as const;

function shutter(ctx: Ctx2D, frame: number) {
  const pose = SHUTTER[frame - 3];
  if (!pose) return;
  const panel = (left: number, right: number, end: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, left * H); ctx.lineTo(W, right * H); ctx.lineTo(W, end); ctx.lineTo(0, end);
    ctx.fill();
  };
  const [darkLeft, darkRight, paleLeft, paleRight] = pose;
  panel(darkLeft, darkRight, 0, '#080808');
  panel(paleLeft, paleRight, H * 1.2, '#aaa69f');
}

function colourSpill(ctx: Ctx2D) {
  ctx.save();
  ctx.globalCompositeOperation = 'screen';
  for (const [x, y, r, color] of [[0.24, 0.16, 0.42, '#e0200f'], [0.25, 0.98, 0.3, '#1a22ff'], [0.62, 0.92, 0.3, '#7a2410']] as const) {
    ctx.save();
    ctx.translate(x * W, y * H);
    ctx.scale(0.55, 1.2);
    const glow = ctx.createRadialGradient(0, 0, 0, 0, 0, r * W);
    glow.addColorStop(0, color);
    glow.addColorStop(1, `${color}00`);
    ctx.fillStyle = glow;
    ctx.fillRect(-W, -W, 2 * W, 2 * W);
    ctx.restore();
  }
  ctx.restore();
}

function drawTitle(ctx: Ctx2D, frame: number, scene: Scene) {
  // The card flashes once before the shutter; then the letters blur in from the left.
  const at = frame < 3 ? BRUSH_FROM - 1 : frame;
  if (at < 13 || at >= BRUSH_FROM) return;
  ctx.save();
  ctx.translate(W / 2, 1015);
  ctx.font = `400 250px ${TITLE.racing}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const letters = [...'TRAVEL'], widths = letters.map(letter => measure(ctx, letter).width);
  // A fallback face may be wider, so cap the stretch to the stage.
  const stretch = Math.min(0.9, W * 0.94 / widths.reduce((sum, width) => sum + width, 0));
  ctx.scale(stretch, 1);
  let x = -widths.reduce((sum, width) => sum + width, 0) / 2;
  letters.forEach((letter, i) => {
    const p = ease.outCubic((at - 13 - i * 2.8) / 9), left = x;
    x += widths[i]!;
    if (p <= 0) return;
    const blur = (1 - p) * 130;
    const copies = blur < 3 ? 1 : 14;
    if (copies === 1) { ctx.fillStyle = '#0a0a0ac0'; ctx.fillText(letter, left + 12, 11); }
    ctx.fillStyle = '#fff';
    ctx.globalAlpha = copies === 1 ? 1 : 0.16 + 0.1 * p;
    for (let copy = 0; copy < copies; copy++) ctx.fillText(letter, left + blur * (copy / Math.max(1, copies - 1) - 0.5) * 1.2, 0);
    ctx.globalAlpha = 1;
  });
  ctx.restore();
  if (at < 34) return;
  shadowed(ctx, () => {
    titleLine(ctx, scene.subtitle.trim(), {
      x: 571, y: 811, size: 37, family: TITLE.sans, weight: 500, color: '#fff', maxWidth: W * 0.6, stretch: 1.3, tracking: 5,
    });
    signature(ctx, scene.title.trim(), 1250, 34);
  });
  ctx.save();
  ctx.translate(558, 1112);
  ctx.font = `400 196px ${TITLE.script}`;
  const recapScale = Math.min(1, W * 0.8 / measure(ctx, 'recap').width);
  ctx.scale(recapScale, recapScale);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const word = [...'recap'];
  let pen = -measure(ctx, 'recap').width / 2;
  // The letters appear out of order, as if the ink were soaking through.
  word.forEach((letter, i) => {
    ctx.globalAlpha = ease.smooth((at - 36 - [0, 4, 6, 3, 1][i]!) / 6);
    ctx.fillStyle = '#0a0a0ac0';
    ctx.fillText(letter, pen + 9, 9);
    ctx.fillStyle = '#fff';
    ctx.fillText(letter, pen, 0);
    pen += measure(ctx, letter).width;
  });
  ctx.restore();
}

function shadowed(ctx: Ctx2D, draw: () => void) {
  ctx.save();
  ctx.shadowColor = '#000a';
  ctx.shadowBlur = 8;
  draw();
  ctx.restore();
}

/** "video by" and the name: a pen-written initial, the rest in a slanted sans. */
function signature(ctx: Ctx2D, name: string, y: number, size: number) {
  if (!name) return;
  const [initial = '', ...rest] = Array.from(name);
  const parts = [
    { text: 'video by ', font: `400 ${size}px Arial, sans-serif` },
    { text: initial, font: `400 ${size * 1.35}px ${TITLE.pen}` },
    { text: rest.join(''), font: `italic 400 ${size}px Arial, sans-serif` },
  ];
  ctx.save();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#fff';
  const widths = parts.map(part => { ctx.font = part.font; return measure(ctx, part.text).width; });
  const total = widths.reduce((sum, width) => sum + width, 0);
  const fit = Math.min(1, W * 0.8 / total);
  ctx.translate(W / 2 - total * fit / 2, y);
  ctx.scale(fit, fit);
  let x = 0;
  parts.forEach((part, index) => {
    ctx.font = part.font;
    ctx.fillText(part.text, x, 0);
    x += widths[index]!;
  });
  ctx.restore();
}

/** Heart, comment, share and save. One at a time is filled in, about twice a second. */
function drawIcons(ctx: Ctx2D, frame: number, y: number) {
  const s = 8.5, lit = Math.floor(frame / 14) % 4;
  const shapes: (() => void)[] = [
    () => { ctx.moveTo(0, s); ctx.bezierCurveTo(-2 * s, -s * 0.4, -s * 0.7, -s * 1.5, 0, -s * 0.4); ctx.bezierCurveTo(s * 0.7, -s * 1.5, 2 * s, -s * 0.4, 0, s); },
    () => { ctx.arc(0, 0, s * 0.9, 0.9, Math.PI * 2 + 0.35); ctx.lineTo(s * 0.95, s); ctx.closePath(); },
    () => { ctx.moveTo(-s, -s * 0.1); ctx.lineTo(s, -s * 0.9); ctx.lineTo(s * 0.25, s); ctx.lineTo(0, s * 0.2); ctx.closePath(); },
    () => { ctx.moveTo(-s * 0.7, -s); ctx.lineTo(s * 0.7, -s); ctx.lineTo(s * 0.7, s); ctx.lineTo(0, s * 0.35); ctx.lineTo(-s * 0.7, s); ctx.closePath(); },
  ];
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.lineJoin = 'round';
  shapes.forEach((shape, i) => {
    ctx.save();
    ctx.translate(W / 2 + (i - 1.5) * 27, y);
    ctx.beginPath();
    shape();
    ctx.stroke();
    if (i === lit) ctx.fill();
    ctx.restore();
  });
  ctx.restore();
}

export const template: Template = {
  id: 'travel-2025',
  soundtrack: 'travel-2025',
  stage: { width: W, height: H },
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  assetsAt,
  montageSlot(index, start, length) {
    const near = REFERENCE.reduce((best, shot) => (Math.abs(shot[0] - start) < Math.abs(best[0] - start) ? shot : best));
    const slot = start < TOTAL ? near[0] : index % 2 ? PLAIN : ENCORE[(index >> 1) % ENCORE.length]!;
    // A shot must stay clear for a while after its transition, or nobody sees the photo.
    const entrance = REFERENCE.find(shot => shot[0] === slot)![1];
    return FRAMES[entrance] + 8 > length ? PLAIN : slot;
  },
  draw(ctx, frame, scene, get, scale = 1) {
    if (!scene.photos.length) return;
    // Retimed cuts ask for fractions of a frame. Poses hold whole frames, while grain and dust keep moving.
    const seed = Math.floor(frame * 8);
    const pose = Math.floor(frame);
    if (frame < INTRO) drawOpening(ctx, pose, scene, get, scale);
    else drawShot(ctx, frame, scene, get, scale);
    grain(ctx, W, H, seed, 0.3);
    dust(ctx, W, H, seed);
    filmGate(ctx, W, H, pose === 55 || pose === 56 ? H * 0.095 : 0);
    if (frame < BRUSH_FROM) drawTitle(ctx, pose, scene);
    else shadowed(ctx, () => { signature(ctx, scene.title.trim(), 1758, 29); drawIcons(ctx, frame, 1786); });
  },
};
