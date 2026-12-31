import { FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template, TemplateId } from '../contract';
import { coverPhoto } from '../shared/draw';

/**
 * 紅字奔月 — four designs, mother orientation only (4 ids):
 * condensed-wide (v1), ghost (v2), serif-wide (v3), lyric (portrait).
 * The first three are 1:1 mother reproductions re-measured frame by
 * frame 2027-01-01 after Jason rejected the first cut's composition;
 * lyric is the free merged design. Do not add alternate orientations.
 *
 * Measured composition (analysis-redo/v1|v2|v3):
 *  v1 condensed 960x720: background ALWAYS full-bleed, main word dead
 *     centre (cx 49.6%, cy 49.8%), cap height 18.3% of frame height
 *     (TAKE/ME 24%), zoom segments scale word+background together.
 *     TO collage: 3x3 grid over the full-frame main shot; the 8 outer
 *     cells pop in clockwise from top-left, one per half beat, hold,
 *     then pop out in reverse 2.5x faster. Centre cell is the main
 *     shot showing through, never a shrunk band. TO is RED + white
 *     script "to". THE..IN share one night shot (only the word
 *     changes), LOVE one sunset long hold, MIND'S/AWAKE one shot.
 *  v2 ghost 720x1280: full-bleed, main word white condensed in
 *     DIFFERENCE blend (no chromatic offset), cap 9.5%H, cy ~48.5%.
 *     MOON/FEEL pale white giant behind; LOVE/SO solid red giant
 *     whose face rotates every 3-4 frames, small difference word on
 *     top. Full lyric present (FELL/MY/IN/THE all there). TO is 14
 *     fast cuts with jumping word size/position. ALIVE red on pure
 *     black. Beat grid 10 frames (178 BPM).
 *  v3 serif 1280x720: full-bleed, narrow Didone. TAKE cap 34%H at
 *     cy 37.7% with mask/invert flash frames 0-11. TO collage same
 *     3x3 composition as v1 but main shot alone 2.25 beats first,
 *     tiles clockwise (bottom row BL before BM), then the main shot
 *     expands back over the tiles; TO is small white Didone, no
 *     script, never grows. LOVE ~26 half-beat style flashes at
 *     constant cap 20%H (width jumps 14-40%W), incl. picture-in-
 *     picture and 3-column split. MY small purple, Minds wide black
 *     serif, AWAKE/I/FEEL difference blend, SO dark blinking 2f
 *     on/off, ALIVE fixed size, tail fade to black.
 *
 * Shots, not slots, consume media: hold segments (THE..IN, LOVE long
 * hold, MY..FEEL pan in v2, ...) keep one photo while words change.
 * Collage tiles preview the next 8 shots, which then play in order.
 * Outro is always the last photo. Extension follows lyric order in
 * each design's grammar to 60s (175 beats; ghost 178).
 */

export const BPM = 175;
export const BEAT_FRAMES = (FPS * 60) / BPM;
export const MOTHER_BEATS = 67;
export const MOTHER_FRAMES = Math.round(MOTHER_BEATS * BEAT_FRAMES);
export const MINUTE_FRAMES = 60 * FPS;

export type Layout = {
  width: number;
  height: number;
  cols: number;
  rows: number;
  band: number;
  lyricY: number;
  aliveY: number;
};
export const PORTRAIT: Layout = {
  width: 1080, height: 1920, cols: 3, rows: 3, band: 1 / 3, lyricY: 0.5, aliveY: 0.5,
};
export const WIDE: Layout = {
  width: 1920, height: 1080, cols: 3, rows: 3, band: 1 / 3, lyricY: 0.5, aliveY: 0.5,
};

type Kind = 'word' | 'collage' | 'repeat' | 'outro';
export type Variant = 'condensed' | 'ghost' | 'serif' | 'lyric';
type Block = {
  kind: Kind; text: string; beats: number[];
  /** All slots in the block share one shot. */
  hold?: boolean;
  /** First slot continues the previous block's shot. */
  holdPrev?: boolean;
  /** Per-slot: slot i continues the previous slot's shot. */
  holdSlots?: boolean[];
};

function motherBlocks(variant: Variant): Block[] {
  if (variant === 'ghost') {
    // v2 frames/10 = beats. TO 14 fast cuts, LOVE 24 half-beat cuts,
    // SO 12 half-beat cuts; FELL/IN/LOVE-small one shot; MY..FEEL
    // one continuous pan shot.
    return [
      { kind: 'word', text: 'TAKE', beats: [2.2] },
      { kind: 'word', text: 'ME', beats: [2.1] },
      { kind: 'repeat', text: 'TO', beats: [5, 5, 5, 6, 5, 5, 5, 3, 2, 3, 2, 3, 2, 10].map(f => f / 10) },
      { kind: 'word', text: 'THE', beats: [1] },
      { kind: 'word', text: 'MOON', beats: [2] },
      { kind: 'word', text: 'WHERE', beats: [1] },
      { kind: 'word', text: 'WE', beats: [1] },
      { kind: 'word', text: 'BOTH', beats: [2] },
      { kind: 'word', text: 'FELL', beats: [1] },
      { kind: 'word', text: 'IN', beats: [1], holdPrev: true },
      { kind: 'word', text: 'LOVE', beats: [1], holdPrev: true },
      { kind: 'repeat', text: 'LOVE', beats: Array(24).fill(0.5) },
      { kind: 'word', text: 'MY', beats: [1.1] },
      { kind: 'word', text: "MIND'S", beats: [0.9], holdPrev: true },
      { kind: 'word', text: 'AW-', beats: [1], holdPrev: true },
      { kind: 'word', text: 'AWAKE', beats: [2.1], holdPrev: true },
      { kind: 'word', text: 'I', beats: [2], holdPrev: true },
      { kind: 'word', text: 'FEEL', beats: [4], holdPrev: true },
      { kind: 'word', text: 'SO', beats: [1] },
      { kind: 'repeat', text: 'SO', beats: Array(12).fill(0.5) },
    ]; // body 50.5 beats, 60 shots
  }
  if (variant === 'serif') {
    // Frame-accurate mother schedule (682f): beats = frames*7/72.
    const f = (frames: number) => frames * 7 / 72;
    return [
      { kind: 'word', text: 'TAKE', beats: [f(31)] },
      { kind: 'collage', text: 'TO', beats: [f(85)] },
      { kind: 'word', text: 'THE', beats: [f(14)] },
      { kind: 'word', text: 'MOON', beats: [f(17)] },
      { kind: 'word', text: 'MOON', beats: [f(20)] },
      { kind: 'word', text: 'Both', beats: [f(20)] },
      { kind: 'word', text: 'Fall', beats: [f(20)] },
      // LOVE 25 runs / 132f: script hold 13, thin 5, inset 4,
      // insetScript 5, then 12-style cycle x5f repeated truncated.
      // Slot 0 holds the Fall shot; split pair (7,8) shares triptych.
      { kind: 'repeat', text: 'LOVE',
        beats: [13, 5, 4, 5, ...Array(21).fill(5)].map(f),
        holdPrev: true,
        holdSlots: Array.from({ length: 25 }, (_, i) => i === 7) },
      { kind: 'word', text: 'MY', beats: [f(12)] },
      { kind: 'word', text: 'Minds', beats: [f(12)] },
      { kind: 'word', text: 'AWAKE', beats: [f(29)] },
      { kind: 'word', text: 'I', beats: [f(24)] },
      { kind: 'word', text: 'FEEL', beats: [f(35)] },
      { kind: 'word', text: 'SO', beats: [f(79)] },
    ]; // body 530f, outro 152f, total 682f
  }
  if (variant === 'condensed') {
    return [
      { kind: 'word', text: 'TAKE', beats: [1.94] },
      { kind: 'word', text: 'ME', beats: [2.14] },
      { kind: 'collage', text: 'TO', beats: [6.13], holdPrev: true },
      { kind: 'word', text: 'THE', beats: [0.97] },
      { kind: 'word', text: 'MOON', beats: [2.04], holdPrev: true },
      { kind: 'word', text: 'MOON_WHERE', beats: [1.17], holdPrev: true },
      { kind: 'word', text: 'MOON_WE', beats: [0.88], holdPrev: true },
      { kind: 'word', text: 'BOTH', beats: [1.94], holdPrev: true },
      { kind: 'word', text: 'FELL', beats: [1.26], holdPrev: true },
      { kind: 'word', text: 'IN', beats: [0.88], holdPrev: true },
      { kind: 'word', text: 'LOVE', beats: [12.83] },
      { kind: 'word', text: 'MY', beats: [0.68] },
      { kind: 'word', text: "MIND'S", beats: [1.56] },
      { kind: 'word', text: 'AWAKE', beats: [3.01], holdPrev: true },
      { kind: 'word', text: 'I', beats: [1.75] },
      { kind: 'word', text: 'FEEL', beats: [3.99] },
      { kind: 'word', text: 'SO', beats: [7] },
    ]; // body 50.17 beats (ALIVE at 17.2s), 9 shots
  }
  // lyric: free merged design, one shot per slot.
  return [
    { kind: 'word', text: 'TAKE', beats: [2] },
    { kind: 'word', text: 'ME', beats: [2] },
    { kind: 'collage', text: 'TO', beats: [6] },
    { kind: 'word', text: 'THE', beats: [2] },
    { kind: 'word', text: 'MOON', beats: [3] },
    { kind: 'word', text: 'BOTH', beats: [3] },
    { kind: 'word', text: 'FELL', beats: [2] },
    { kind: 'word', text: 'IN', beats: [1] },
    { kind: 'repeat', text: 'LOVE', beats: [2, 1, 1, 2, 1, 1, 2, 2] },
    { kind: 'word', text: 'MY', beats: [2] },
    { kind: 'word', text: "MIND'S", beats: [2] },
    { kind: 'word', text: 'AWAKE', beats: [3] },
    { kind: 'word', text: 'I', beats: [1] },
    { kind: 'word', text: 'FEEL', beats: [2, 2] },
    { kind: 'repeat', text: 'SO', beats: [1, 1, 1, 1, 2] },
  ]; // body 51 beats, 29 shots
}

// Extension in song order, 108 beats (body 51 + 108 + outro 16 = 175).
// Uncertain lyric phrases are never shown whole: TONGUE-TIED and
// FELL IN LOVE only.
const EXTENSION: Block[] = [
  { kind: 'word', text: 'ALIVE', beats: [6] },
  { kind: 'word', text: 'CHASING', beats: [2] },
  { kind: 'word', text: 'HEARTS', beats: [2] },
  { kind: 'word', text: 'UNDER', beats: [2] },
  { kind: 'word', text: 'INFLUENCE', beats: [3] },
  { kind: 'collage', text: '', beats: [4] },
  { kind: 'word', text: "I'M", beats: [2] },
  { kind: 'word', text: 'OUT', beats: [2] },
  { kind: 'word', text: 'MY DAMN MIND', beats: [3] },
  { kind: 'word', text: 'TONGUE-TIED', beats: [4] },
  { kind: 'word', text: 'YOU TOOK', beats: [2] },
  { kind: 'word', text: 'MY BREATH', beats: [2] },
  { kind: 'word', text: 'AWAY', beats: [3] },
  { kind: 'word', text: 'FELL', beats: [2] },
  { kind: 'word', text: 'IN', beats: [1], holdPrev: true },
  { kind: 'word', text: 'LOVE', beats: [6] },
  { kind: 'word', text: 'I LOST', beats: [2] },
  { kind: 'word', text: 'MY SIGHT', beats: [2] },
  { kind: 'word', text: 'IN FLASHING', beats: [2] },
  { kind: 'word', text: 'LIGHTS', beats: [5] },
  // Second chorus appended per variant.
];

type Slot = {
  start: number; end: number; shot: number; photo: number; shotStart?: number;
  kind: Kind; text: string; inBlock: number; blockSlots: number;
};
type Plan = { slots: Slot[]; total: number };

const clamp = (n: number) => Math.max(0, Math.min(1, n));
export const BPM_BY_VARIANT: Record<Variant, number> = {
  condensed: 175, ghost: 180, serif: 175, lyric: 175,
};
const beatFramesFor = (v: Variant) => (FPS * 60) / BPM_BY_VARIANT[v];
const beatFrame = (beat: number, v: Variant) => Math.round(beat * beatFramesFor(v));
export const MOTHER_FRAMES_BY_VARIANT: Record<Variant, number> = {
  condensed: 672, ghost: 553,
  serif: 682, lyric: MOTHER_FRAMES,
};
const OUTRO_BEATS_BY_VARIANT: Record<Variant, number> = {
  condensed: 15.17, ghost: 4.2, serif: 152 * 7 / 72, lyric: 16,
};

function blocksFor(variant: Variant): Block[] {
  if (variant === 'ghost') {
    // D A N N Y chorus-repeat structure on the mother 10-frame grid
    // (180 BPM edit grid): 50.5 + ALIVE 6 + chorus 50.5 + drop 12 +
    // chorus 50.5 + ALIVE 6.3 + outro 4.2 = 180 beats = 1800f.
    return [
      ...motherBlocks(variant),
      { kind: 'word', text: 'ALIVE', beats: [6] },
      ...motherBlocks(variant),
      { kind: 'repeat', text: '', beats: Array(24).fill(0.5) },
      ...motherBlocks(variant),
      { kind: 'word', text: 'ALIVE', beats: [6.3] },
    ];
  }
  if (variant === 'serif') {
    // Body 51.5 + extension 56.5 (LIGHTS tail -0.5) + chorus 51.5
    // + outro 15.5 = 175.
    return [...motherBlocks(variant),
      ...EXTENSION.map(b => b.text === 'LIGHTS' ? { ...b, beats: [5.15] } : b),
      ...motherBlocks(variant)];
  }
  if (variant === 'condensed') {
    // Mother body is 50.17 beats; LIGHTS tail +2.53 keeps 1800f.
    return [...motherBlocks(variant),
      ...EXTENSION.map(b => b.text === 'LIGHTS' ? { ...b, beats: [7.53] } : b),
      ...motherBlocks(variant)];
  }
  return [...motherBlocks(variant), ...EXTENSION, ...motherBlocks(variant)];
}

function buildSlots(variant: Variant, blocks: Block[]): Omit<Slot, 'photo'>[] {
  const slots: Omit<Slot, 'photo'>[] = [];
  let beat = 0;
  let shot = -1;
  let shotStart = 0;
  for (const block of blocks) {
    block.beats.forEach((beats, i) => {
      const newShot = i === 0
        ? (!block.holdPrev || shot < 0)
        : (!block.hold && !block.holdSlots?.[i]);
      if (newShot) { shot++; shotStart = beatFrame(beat, variant); }
      slots.push({
        start: beatFrame(beat, variant), end: beatFrame(beat + beats, variant),
        shot, shotStart, kind: block.kind, text: block.text, inBlock: i,
        blockSlots: block.beats.length,
      });
      beat += beats;
    });
  }
  return slots;
}

const AUTHORED: Record<Variant, Omit<Slot, 'photo'>[]> = {
  condensed: buildSlots('condensed', blocksFor('condensed')),
  ghost: buildSlots('ghost', blocksFor('ghost')),
  serif: buildSlots('serif', blocksFor('serif')),
  lyric: buildSlots('lyric', blocksFor('lyric')),
};
const motherShots = (v: Variant) =>
  Math.max(...buildSlots(v, motherBlocks(v)).map(s => s.shot)) + 2; // + outro
/** Minimum media = mother shots incl. outro. */
export const MOTHER_SLOTS_BY_VARIANT: Record<Variant, number> = {
  condensed: motherShots('condensed'), ghost: motherShots('ghost'),
  serif: motherShots('serif'), lyric: motherShots('lyric'),
};
export const MOTHER_SLOTS = MOTHER_SLOTS_BY_VARIANT.lyric;
/** Media at the 60-second ceiling, outro included. */
export const CAPACITY_BY_VARIANT: Record<Variant, number> = {
  condensed: Math.max(...AUTHORED.condensed.map(s => s.shot)) + 2,
  ghost: Math.max(...AUTHORED.ghost.map(s => s.shot)) + 2,
  serif: Math.max(...AUTHORED.serif.map(s => s.shot)) + 2,
  lyric: Math.max(...AUTHORED.lyric.map(s => s.shot)) + 2,
};
export const CAPACITY = CAPACITY_BY_VARIANT.lyric;
export const slots = MOTHER_SLOTS;
export const step = BEAT_FRAMES;
export function aliveLyricPhotoCapacity(variant: Variant = 'lyric'): number {
  return CAPACITY_BY_VARIANT[variant];
}

const plans = new WeakMap<Scene, Map<string, Plan>>();
function planFor(scene: Scene, variant: Variant): Plan {
  const byKey = plans.get(scene) ?? new Map<string, Plan>();
  plans.set(scene, byKey);
  const found = byKey.get(variant);
  if (found) return found;
  const authored = AUTHORED[variant];
  const mother = MOTHER_SLOTS_BY_VARIANT[variant];
  const count = Math.max(1, scene.photos.length);
  let body: Slot[];
  let outroEnd: number;
  if (count <= mother) {
    // Full mother schedule; shots cycle over the available media,
    // outro keeps the last photo.
    const motherBody = buildSlots(variant, motherBlocks(variant));
    body = motherBody.map(s => ({
      ...s, photo: count === 1 ? 0 : s.shot % (count - 1),
    }));
    outroEnd = MOTHER_FRAMES_BY_VARIANT[variant];
  } else {
    body = authored
      .filter(s => s.shot < count - 1)
      .map(s => ({ ...s, photo: s.shot }));
    outroEnd = Math.min(MINUTE_FRAMES,
      body.at(-1)!.end + beatFrame(OUTRO_BEATS_BY_VARIANT[variant], variant));
  }
  const bodyEnd = body.at(-1)!.end;
  body.push({
    start: bodyEnd, end: outroEnd, shot: count - 1, photo: count - 1,
    kind: 'outro', text: 'ALIVE', inBlock: 0, blockSlots: 1,
  });
  const plan = { slots: body, total: outroEnd };
  byKey.set(variant, plan);
  return plan;
}
function slotAt(plan: Plan, frame: number): Slot {
  return plan.slots.find(s => frame < s.end) ?? plan.slots.at(-1)!;
}
function photoAt(scene: Scene, index: number): ScenePhoto {
  return scene.photos[Math.max(0, Math.min(index, scene.photos.length - 1))]!;
}
function sampleFor(photo: ScenePhoto, slot: Slot, frame: number) {
  if (!photo.samples) return undefined;
  const seconds = photo.videoSeconds && photo.videoSeconds > 0
    ? photo.videoSeconds : (slot.end - slot.start) / FPS;
  const t = Math.min(seconds, Math.max(0, (frame - (slot.shotStart ?? slot.start)) / FPS));
  return Math.min(photo.samples - 1, Math.round((t / seconds) * photo.samples));
}
/** Collage tiles preview the next 8 shots (they play right after). */
function tilePhotos(scene: Scene, slot: Slot): number[] {
  const out: number[] = [];
  for (let i = 1; i <= 8; i++) {
    const idx = Math.min(slot.photo + i, scene.photos.length - 1);
    if (!out.includes(idx)) out.push(idx);
  }
  return out;
}

const RED = '#e8000d';
const COND_RED = '#a20004';
const WHITE = '#ffffff';

type Face = 'condensed' | 'ghostCond' | 'brush' | 'didone' | 'didoneThin' | 'didoneWide'
  | 'blackletter' | 'bebasWide' | 'serifWide' | 'boldSans' | 'script'
  | 'scriptKalam' | 'scriptDancing' | 'scriptMarker' | 'scriptCaveat'
  | 'scriptPacifico' | 'scriptShadows' | 'scriptCookie' | 'scriptYellowtail' | 'scriptSatisfy';
const FACES: Record<Face, { family: string; weight: number; squeeze: number; cap: number; shift: number }> = {
  condensed: { family: '"Bebas Neue", "Arial Narrow", Arial, sans-serif', weight: 400, squeeze: 0.65, cap: 0.70, shift: 0.145 },
  ghostCond: { family: 'Anton, Impact, "Arial Narrow", sans-serif', weight: 400, squeeze: 0.68, cap: 0.72, shift: 0.145 },
  brush: { family: '"Permanent Marker", "Amatic SC", cursive', weight: 400, squeeze: 0.9, cap: 0.66, shift: 0.15 },
  didone: { family: '"Bodoni Moda", "Playfair Display", Georgia, serif', weight: 700, squeeze: 0.45, cap: 0.72, shift: 0.19 },
  didoneThin: { family: '"Bodoni Moda", "Playfair Display", Georgia, serif', weight: 400, squeeze: 1.1, cap: 0.72, shift: 0.19 },
  didoneWide: { family: '"Bodoni Moda", "Playfair Display", Georgia, serif', weight: 700, squeeze: 1.0, cap: 0.72, shift: 0.19 },
  blackletter: { family: 'UnifrakturMaguntia, "Old English Text MT", serif', weight: 400, squeeze: 0.95, cap: 0.66, shift: 0.15 },
  bebasWide: { family: '"Bebas Neue", "Arial Narrow", Arial, sans-serif', weight: 400, squeeze: 0.95, cap: 0.70, shift: 0.145 },
  serifWide: { family: 'Georgia, "Times New Roman", serif', weight: 400, squeeze: 1.0, cap: 0.69, shift: 0.17 },
  boldSans: { family: 'Arial, Helvetica, sans-serif', weight: 800, squeeze: 1.0, cap: 0.716, shift: 0.15 },
  // Handwriting faces: mother script is thin elegant cursive with a
  // long t-cross (Sacramento closest); rotation neighbours are
  // deliberately far apart (Jason: adjacent styles must differ a lot).
  script: { family: 'Sacramento, "Snell Roundhand", cursive', weight: 400, squeeze: 1.0, cap: 0.72, shift: 0.08 },
  scriptKalam: { family: 'Kalam, cursive', weight: 700, squeeze: 1.0, cap: 0.81, shift: 0.08 },
  scriptDancing: { family: '"Dancing Script", cursive', weight: 700, squeeze: 1.0, cap: 0.72, shift: 0.08 },
  scriptMarker: { family: '"Permanent Marker", cursive', weight: 400, squeeze: 1.0, cap: 0.62, shift: 0.08 },
  scriptCaveat: { family: 'Caveat, cursive', weight: 700, squeeze: 1.0, cap: 0.66, shift: 0.08 },
  scriptPacifico: { family: 'Pacifico, cursive', weight: 400, squeeze: 1.0, cap: 0.95, shift: 0.08 },
  scriptShadows: { family: '"Shadows Into Light", cursive', weight: 400, squeeze: 1.0, cap: 0.86, shift: 0.08 },
  scriptCookie: { family: 'Cookie, cursive', weight: 400, squeeze: 1.0, cap: 0.61, shift: 0.08 },
  scriptYellowtail: { family: 'Yellowtail, cursive', weight: 400, squeeze: 1.0, cap: 0.74, shift: 0.08 },
  scriptSatisfy: { family: 'Satisfy, cursive', weight: 400, squeeze: 1.0, cap: 0.69, shift: 0.08 },
};

/** Reference-frame height: mother aspect fitted into the stage. */
function refH(layout: Layout, variant: Variant): number {
  // Cap fractions are mother-frame %H; scale so measured cap %H and
  // word width %W both land within ~3% of the mother on each stage.
  const factor = variant === 'condensed' ? 1.0 : variant === 'serif' ? 0.92
    : variant === 'lyric' ? 0.85 : 1;
  return layout.height * factor;
}
/** Cap-height in px for a fraction of the mother frame height. */
const capPx = (layout: Layout, variant: Variant, frac: number) =>
  refH(layout, variant) * frac;

function drawWord(
  ctx: Ctx2D, text: string, cx: number, cy: number,
  opts: { cap: number; face: Face; color: string; maxWidth: number;
    alpha?: number; blend?: GlobalCompositeOperation; outline?: boolean; squeeze?: number; weight?: number },
): { size: number; width: number } {
  const face = { ...FACES[opts.face], squeeze: opts.squeeze ?? FACES[opts.face].squeeze, weight: opts.weight ?? FACES[opts.face].weight };
  ctx.save();
  ctx.globalAlpha = opts.alpha ?? 1;
  if (opts.blend) ctx.globalCompositeOperation = opts.blend;
  ctx.fillStyle = opts.color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  let size = opts.cap / face.cap;
  ctx.font = `${face.weight} ${size}px ${face.family}`;
  let width = ctx.measureText(text).width * face.squeeze;
  if (width > opts.maxWidth) {
    size = Math.floor(size * (opts.maxWidth / width));
    ctx.font = `${face.weight} ${size}px ${face.family}`;
    width = ctx.measureText(text).width * face.squeeze;
  }
  ctx.translate(cx, cy + face.shift * size * face.cap);
  ctx.scale(face.squeeze, 1);
  if (opts.outline) {
    ctx.strokeStyle = opts.color;
    ctx.lineWidth = Math.max(2, size * 0.015);
    ctx.strokeText(text, 0, 0);
  } else {
    ctx.fillText(text, 0, 0);
  }
  ctx.restore();
  return { size, width };
}

/** Background zoom per segment (mother zoom segments scale word too). */
function zoomFor(variant: Variant, _slot: Slot, _p: number): number {
  // Mother zoom is word-only; background is the clip's own motion.
  if (variant === 'condensed') return 1;
  if (variant === 'ghost') return 1;
  return 1;
}
const wordZoom = (variant: Variant, slot: Slot, p: number) => {
  if (variant !== 'condensed') return 1;
  if (slot.text === 'TAKE' || slot.text === 'ME') return 1 + 0.19 * p;
  if (slot.text === 'LOVE' && slot.kind === 'word') return 1 + 0.39 * p;
  if (slot.text === 'SO') return 1 + 0.29 * p;
  return 1;
};

// v2 TO fast-cut word size (x standard cap) and centre-x per slot.
const GHOST_TO: [number, number][] = [
  [0.38, 0.44], [0.38, 0.40], [0.84, 0.50], [0.95, 0.50], [1.05, 0.60],
  [1.35, 0.50], [1.55, 0.50], [0.74, 0.49], [0.63, 0.68], [0.63, 0.61],
  [0.53, 0.44], [0.42, 0.50], [0.42, 0.50], [0.84, 0.50],
];
// Red giant: mother has 4 faces (D thin Didone, B brush, C bold
// condensed, O outline) in a measured per-frame sequence.
type GiantFace = 'D' | 'B' | 'C' | 'O';
const GIANT_LOVE_SEQ: [number, GiantFace][] = [
  [0,'D'],[8,'B'],[12,'D'],[15,'O'],[20,'C'],[24,'O'],[25,'B'],[28,'D'],
  [30,'C'],[32,'B'],[35,'C'],[39,'B'],[43,'C'],[47,'B'],[50,'C'],[54,'D'],
  [59,'B'],[63,'O'],[67,'D'],[74,'B'],[78,'D'],[82,'O'],[85,'C'],[89,'D'],
  [95,'C'],[102,'B'],[109,'C'],[113,'B'],[117,'C'],
];
const GIANT_SO_SEQ: [number, GiantFace][] = [
  [0,'D'],[7,'B'],[9,'D'],[12,'O'],[15,'C'],[17,'B'],[19,'D'],[22,'B'],
  [25,'C'],[28,'B'],[30,'D'],[33,'B'],[35,'C'],[38,'D'],[40,'C'],[43,'O'],
  [45,'D'],[52,'B'],[54,'D'],[57,'O'],[59,'C'],
];
function giantFaceAt(text: string, offset: number): GiantFace {
  const seq = text === 'LOVE' ? GIANT_LOVE_SEQ : GIANT_SO_SEQ;
  const len = text === 'LOVE' ? 120 : 60;
  const o = ((offset % len) + len) % len;
  let face: GiantFace = 'D';
  for (const [at, f] of seq) if (o >= at) face = f;
  return face;
}
// v3 LOVE 25 runs measured frame by frame: face, shown text,
// max width fraction (mother bbox), geometry, invert-flash frames.
export const SERIF_LOVE_RUNS: {
  face: Face; shown: string; maxW: number;
  geo?: 'inset' | 'inset2' | 'split'; flash?: number[];
}[] = [
  { face: 'scriptYellowtail', shown: 'Love', maxW: 0.30 },
  { face: 'didoneThin', shown: 'Love', maxW: 0.31 },
  { face: 'didoneWide', shown: 'Love', maxW: 0.36, geo: 'inset' },
  { face: 'scriptSatisfy', shown: 'ove', maxW: 0.24, geo: 'inset2', flash: [0, 2, 4] },
  { face: 'bebasWide', shown: 'LOVE', maxW: 0.24 },
  { face: 'scriptPacifico', shown: 'Love', maxW: 0.30 },
  { face: 'blackletter', shown: 'Love', maxW: 0.29, geo: 'split' },
  { face: 'didoneWide', shown: 'Love', maxW: 0.27, geo: 'split' },
  { face: 'didone', shown: 'Love', maxW: 0.165 },
  { face: 'didoneThin', shown: 'LOVE', maxW: 0.31 },
  { face: 'serifWide', shown: 'love', maxW: 0.27 },
  { face: 'boldSans', shown: 'Love', maxW: 0.41 },
  { face: 'condensed', shown: 'LOVE', maxW: 0.145 },
  { face: 'didoneThin', shown: 'LOVE', maxW: 0.38 },
  { face: 'didoneWide', shown: 'Love', maxW: 0.32, flash: [0, 2, 4] },
  { face: 'didone', shown: 'Love', maxW: 0.165 },
  { face: 'bebasWide', shown: 'LOVE', maxW: 0.24, flash: [0, 1] },
  { face: 'scriptPacifico', shown: 'Love', maxW: 0.30 },
  { face: 'blackletter', shown: 'Love', maxW: 0.29 },
  { face: 'didoneWide', shown: 'Love', maxW: 0.27 },
  { face: 'didone', shown: 'Love', maxW: 0.165 },
  { face: 'didoneThin', shown: 'LOVE', maxW: 0.31 },
  { face: 'serifWide', shown: 'love', maxW: 0.27 },
  { face: 'boldSans', shown: 'Love', maxW: 0.41 },
  { face: 'condensed', shown: 'LOVE', maxW: 0.145 },
];

function drawScript(
  ctx: Ctx2D, text: string, layout: Layout, variant: Variant,
  capFrac = 0.05, cyFrac = 0.52, cxFrac = 0.496, rotateFrame?: number,
) {
  // Mother script cycles 8 styles every 4 frames. Adjacent phases
  // use deliberately distant handwriting families (thin cursive ->
  // bold round -> flowing -> marker -> narrow hand -> fat brush ->
  // tall thin -> round script), not one face tweaked.
  const SCRIPT_ROTATION: Face[] = ['script', 'scriptKalam', 'scriptDancing',
    'scriptMarker', 'scriptCaveat', 'scriptPacifico', 'scriptShadows', 'scriptCookie'];
  const phase = rotateFrame === undefined ? 0 : Math.floor(rotateFrame / 4) % 8;
  drawWord(ctx, text, layout.width * cxFrac, layout.height * cyFrac, {
    cap: capPx(layout, variant, capFrac), face: SCRIPT_ROTATION[phase]!, color: WHITE,
    maxWidth: layout.width * 0.45,
  });
}

function drawLyric(ctx: Ctx2D, slot: Slot, layout: Layout, frame: number, variant: Variant) {
  const { width: W, height: H } = layout;
  const cx = W / 2;
  const text = slot.text;
  if (!text) return;
  const p = clamp((frame - slot.start) / Math.max(1, slot.end - slot.start - 1));
  const framesIn = frame - slot.start;
  const cap = (frac: number) => capPx(layout, variant, frac) * wordZoom(variant, slot, p);
  const maxW = W * 0.92;

  if (variant === 'condensed') {
    const cy = H * 0.498;
    // Mother 4:3 squeeze 0.65; widen on wider stages so word %W holds.
    const condSqueeze = Math.max(0.65, Math.min(0.90, 0.65 * (W / H) / (4 / 3)));
    const cxWord = W * 0.496;
    if (text === 'TO') {
      drawWord(ctx, 'TO', cxWord, cy, { cap: cap(0.189), face: 'condensed', color: COND_RED, maxWidth: maxW, squeeze: condSqueeze });
      drawScript(ctx, 'to', layout, variant, 0.100, 0.513, 0.498, framesIn);
      return;
    }
    if (text === 'MOON' || text === 'MOON_WHERE' || text === 'MOON_WE' || text === 'BOTH') {
      drawWord(ctx, text === 'BOTH' ? 'BOTH' : 'MOON', cxWord, cy, {
        cap: cap(text === 'BOTH' ? 0.189 : 0.186), face: 'condensed',
        color: text === 'BOTH' ? COND_RED : WHITE, maxWidth: maxW, squeeze: condSqueeze,
      });
      if (text !== 'MOON') {
        const flankCap = cap(0.053);
        drawWord(ctx, 'WHERE', W * 0.328, cy, {
          cap: flankCap, face: 'condensed', color: WHITE, maxWidth: W * 0.3, squeeze: condSqueeze,
        });
        if (text === 'BOTH' || text === 'MOON_WE') {
          drawWord(ctx, 'WE', W * 0.646, cy, {
            cap: flankCap, face: 'condensed', color: WHITE, maxWidth: W * 0.3, squeeze: condSqueeze,
          });
        }
      }
      return;
    }
    const style: Record<string, { color: string; cap: number }> = {
      TAKE: { color: COND_RED, cap: 0.243 }, ME: { color: WHITE, cap: 0.242 },
      THE: { color: WHITE, cap: 0.181 }, FELL: { color: COND_RED, cap: 0.183 },
      IN: { color: WHITE, cap: 0.181 }, LOVE: { color: COND_RED, cap: 0.190 },
      MY: { color: '#dfc2a1', cap: 0.183 }, "MIND'S": { color: '#bb5332', cap: 0.185 },
      AWAKE: { color: '#bb5332', cap: 0.181 }, I: { color: '#483a4c', cap: 0.181 },
      FEEL: { color: '#bcd6e8', cap: 0.181 }, SO: { color: COND_RED, cap: 0.189 },
      ALIVE: { color: COND_RED, cap: 0.186 },
    };
    const s = style[text] ?? { color: WHITE, cap: 0.18 };
    drawWord(ctx, text, cxWord, cy, {
      cap: cap(s.cap), face: 'condensed', color: s.color, maxWidth: maxW,
      alpha: text === 'FEEL' ? 0.60 : undefined, squeeze: condSqueeze,
    });
    if (text === 'LOVE' && framesIn >= 14) drawScript(ctx, 'love', layout, variant, 0.090, 0.500, 0.498, framesIn - 14);
    if (text === 'SO' && framesIn >= 16) drawScript(ctx, 'so', layout, variant, 0.090, 0.50, 0.50, framesIn - 16);
    return;
  }

  if (variant === 'ghost') {
    const std = 0.09;
    if (text === 'TO' && slot.kind === 'repeat') {
      const [scale, xFrac] = GHOST_TO[slot.inBlock % GHOST_TO.length]!;
      drawWord(ctx, 'TO', W * xFrac, H * (0.53 - (std * scale) / 2), {
        cap: cap(std * scale), face: 'ghostCond', color: WHITE,
        maxWidth: maxW, blend: 'difference',
      });
      return;
    }
    if (text === 'LOVE' || text === 'SO') {
      const giant = slot.kind === 'repeat';
      if (giant) {
        const offset = slot.inBlock * 5 + framesIn;
        const g = giantFaceAt(text, offset);
        const face: Face = g === 'D' ? 'didoneThin' : g === 'B' ? 'brush' : 'ghostCond';
        drawWord(ctx, text, cx, H * 0.49, {
          cap: cap(text === 'LOVE' ? 0.155 : 0.215), face, color: '#e60015',
          maxWidth: W * (text === 'LOVE' ? 0.72 : 0.50),
          squeeze: g === 'D' ? 0.65 : g === 'C' ? 0.72 : g === 'O' ? 0.85 : undefined,
          outline: g === 'O',
        });
      }
      drawWord(ctx, text, cx, H * (text === 'LOVE' ? 0.475 : 0.48), {
        cap: cap(text === 'LOVE' ? 0.05 : 0.105), face: 'ghostCond', color: WHITE,
        maxWidth: maxW, blend: 'difference',
      });
      return;
    }
    if (text === 'MOON' || text === 'FEEL') {
      const isMoon = text === 'MOON';
      drawWord(ctx, text, W * (isMoon ? 0.49 : 0.46), H * (isMoon ? 0.465 : 0.45), {
        cap: cap(isMoon ? 0.22 : 0.25), face: 'ghostCond', color: WHITE,
        maxWidth: W * 1.0, alpha: 0.38,
      });
    }
    // Per-word measured cap/cx/cy (mother bbox).
    const spec: Record<string, [number, number, number]> = {
      TAKE: [0.115, 0.46, 0.478], ME: [0.11, 0.51, 0.475],
      THE: [0.11, 0.50, 0.47], MOON: [0.09, 0.48, 0.48],
      WHERE: [0.085, 0.50, 0.485], WE: [0.09, 0.50, 0.495],
      BOTH: [0.09, 0.50, 0.49], FELL: [0.09, 0.503, 0.487],
      IN: [0.09, 0.50, 0.485], FEEL: [0.105, 0.48, 0.478],
    };
    const [capFrac, cxFrac, cyFrac] = spec[text] ?? [std, 0.5, 0.48];
    drawWord(ctx, text, W * cxFrac, H * cyFrac, {
      cap: cap(capFrac), face: 'ghostCond',
      color: text === 'ALIVE' ? '#e60015' : WHITE,
      maxWidth: maxW, blend: text === 'ALIVE' ? undefined : 'difference',
    });
    return;
  }

  if (variant === 'serif') {
    const cy = H * 0.50;
    if (text === 'TAKE') {
      // Mother: cap 0.317H -> 0.342H over f0-12, cy 0.408 -> 0.372
      // over f12-30 (cap params divide by refH factor 0.92).
      const grow = clamp(framesIn / 12), rise = clamp((framesIn - 12) / 18);
      drawWord(ctx, 'TAKE', cx, H * (0.408 - 0.036 * rise), {
        cap: cap(0.345 + 0.027 * grow), face: 'didone', color: RED, maxWidth: maxW,
      });
      return;
    }
    if (text === 'TO') {
      drawWord(ctx, 'TO', cx, H * 0.42, {
        cap: cap(0.15), face: 'didone', color: WHITE, maxWidth: maxW,
      });
      return;
    }
    if (text === 'LOVE' && slot.kind === 'repeat') {
      const run = SERIF_LOVE_RUNS[slot.inBlock % SERIF_LOVE_RUNS.length]!;
      drawWord(ctx, run.shown, run.shown === 'ove' ? W * 0.545 : cx, cy, {
        cap: cap(0.20), face: run.face, color: RED, maxWidth: W * run.maxW,
      });
      return;
    }
    if (text === 'MOON' || text === 'Both') {
      const isBoth = text === 'Both';
      drawWord(ctx, text, cx, H * (isBoth ? 0.50 : 0.47), {
        cap: cap(isBoth ? 0.244 : 0.16), face: 'didone',
        color: isBoth ? RED : WHITE, maxWidth: maxW,
      });
      if (isBoth || slot.end - slot.start > beatFrame(1.75, variant)) {
        const flankCap = cap(0.06);
        drawWord(ctx, 'Where', W * 0.36, H * (isBoth ? 0.48 : 0.47), {
          cap: flankCap, face: 'serifWide', color: WHITE, maxWidth: W * 0.3,
        });
        if (isBoth || p > 0.35) {
          drawWord(ctx, 'We', W * (isBoth ? 0.625 : 0.565), H * (isBoth ? 0.48 : 0.47), {
            cap: flankCap, face: 'serifWide', color: WHITE, maxWidth: W * 0.3,
          });
        }
      }
      return;
    }
    if (text === 'Fall') {
      drawWord(ctx, 'Fall', cx + W * 0.028, H * 0.495, {
        cap: cap(0.258), face: 'didone', color: RED, maxWidth: maxW,
      });
      if (p > 0.4) {
        drawWord(ctx, 'In', W * 0.44, H * 0.45, {
          cap: cap(0.08), face: 'serifWide', color: WHITE, maxWidth: W * 0.2,
        });
      }
      return;
    }
    if (text === 'SO') {
      // Mother: steady 19f, blink 2on/2off with a 3f off slip,
      // steady tail fading to alpha 0.45 (frames relative to slot).
      const ON = [21, 25, 29, 33, 37, 41, 45, 50, 54, 58, 62];
      const inBlink = framesIn >= 19 && framesIn < 66;
      const on = !inBlink || ON.some(o => framesIn >= o && framesIn < o + 2);
      if (on) {
        const alpha = framesIn >= 66
          ? 1 - 0.55 * clamp((framesIn - 66) / 13) : 1;
        drawWord(ctx, 'SO', cx, cy, {
          cap: cap(0.222), face: 'didone', color: '#241a12',
          maxWidth: maxW, alpha,
        });
      }
      return;
    }
    const style: Record<string, { color: string; cap: number; face: Face; blend?: GlobalCompositeOperation }> = {
      THE: { color: WHITE, cap: 0.11, face: 'didone' },
      MY: { color: '#9283eb', cap: 0.182, face: 'didone' },
      Minds: { color: '#111111', cap: 0.186, face: 'serifWide' },
      AWAKE: { color: WHITE, cap: 0.16, face: 'didone', blend: 'difference' },
      I: { color: WHITE, cap: 0.16, face: 'didone', blend: 'difference' },
      FEEL: { color: WHITE, cap: 0.16, face: 'didone', blend: 'difference' },
      ALIVE: { color: RED, cap: 0.20, face: 'didone' },
    };
    const s = style[text] ?? { color: WHITE, cap: 0.16, face: 'didone' as Face };
    drawWord(ctx, text, cx, H * (({ THE: 0.46, MY: 0.49, Minds: 0.499, AWAKE: 0.48, I: 0.50, FEEL: 0.50 } as Record<string, number>)[text] ?? 0.50), {
      cap: cap(s.cap), face: s.face, color: s.color, maxWidth: maxW, blend: s.blend,
    });
    return;
  }

  // lyric (free merged design)
  const cy = H * layout.lyricY;
  if (text === 'TO') {
    drawWord(ctx, 'TO', cx, cy, { cap: cap(0.16), face: 'condensed', color: COND_RED, maxWidth: maxW });
    drawScript(ctx, 'to', layout, variant, 0.100, 0.52);
    return;
  }
  if (text === 'LOVE' && slot.kind === 'repeat') {
    const faces: Face[] = ['condensed', 'didoneWide', 'scriptYellowtail'];
    const face = faces[slot.inBlock % faces.length]!;
    drawWord(ctx, face === 'script' ? 'Love' : 'LOVE', cx, cy, {
      cap: cap(0.17), face, color: RED, maxWidth: maxW,
    });
    if (face === 'condensed') drawScript(ctx, 'love', layout, variant, 0.090, 0.52);
    return;
  }
  if (text === 'SO' && slot.kind === 'repeat') {
    if (slot.inBlock % 2 === 1) {
      const bw = W * 0.22, bh = refH(layout, variant) * 0.16, arm = W * 0.06;
      ctx.save();
      ctx.strokeStyle = RED;
      ctx.lineWidth = Math.max(5, W * 0.008);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(cx + sx * bw, cy + sy * bh - sy * arm);
        ctx.lineTo(cx + sx * bw, cy + sy * bh);
        ctx.lineTo(cx + sx * bw - sx * arm, cy + sy * bh);
        ctx.stroke();
      }
      ctx.restore();
    }
    drawWord(ctx, 'SO', cx, cy, { cap: cap(0.17), face: 'condensed', color: WHITE, maxWidth: maxW });
    return;
  }
  if (text === 'FEEL') {
    drawWord(ctx, 'FEEL', cx, cy, {
      cap: cap(0.30), face: 'condensed', color: WHITE, maxWidth: W * 0.98, alpha: 0.4,
    });
    drawWord(ctx, 'FEEL', cx, cy, { cap: cap(0.10), face: 'condensed', color: RED, maxWidth: maxW });
    return;
  }
  if (text === 'MOON' || text === 'BOTH') {
    const big = drawWord(ctx, text, cx, cy, {
      cap: cap(0.17), face: 'condensed', color: text === 'BOTH' ? RED : WHITE, maxWidth: maxW,
    });
    const flankCap = cap(0.03);
    const where = drawWord(ctx, 'WHERE', 0, -9999, {
      cap: flankCap, face: 'condensed', color: WHITE, maxWidth: W * 0.25,
    });
    const we = drawWord(ctx, 'WE', 0, -9999, {
      cap: flankCap, face: 'condensed', color: WHITE, maxWidth: W * 0.25,
    });
    drawWord(ctx, 'WHERE', cx - big.width / 2 - W * 0.03 - where.width / 2, cy, {
      cap: flankCap, face: 'condensed', color: WHITE, maxWidth: W * 0.25,
    });
    drawWord(ctx, 'WE', cx + big.width / 2 + W * 0.03 + we.width / 2, cy, {
      cap: flankCap, face: 'condensed', color: WHITE, maxWidth: W * 0.25,
    });
    return;
  }
  drawWord(ctx, text, cx, cy, {
    cap: cap(text === 'TAKE' ? 0.20 : 0.16), face: 'condensed',
    color: text === 'TAKE' || text === 'FELL' || text === 'ALIVE' ? RED : WHITE,
    maxWidth: maxW,
  });
}

// 3x3 outer-cell order, clockwise from top-left.
const CELLS: [number, number][] = [
  [0, 0], [1, 0], [2, 0], [2, 1], [2, 2], [1, 2], [0, 2], [0, 1],
];

function drawCollage(
  ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup,
  layout: Layout, variant: Variant, slot: Slot,
) {
  const { width: W, height: H } = layout;
  const photo = photoAt(scene, slot.photo);
  const tiles = tilePhotos(scene, slot);
  // Grid keeps the mother cell aspect and is centred on the word, with
  // tiles around a central main-shot cell instead of squeezing the main
  // shot into a band.
  // Grid fills the whole stage (3x3 cells of stage proportions) so
  // tiles cover top/bottom on portrait and wide stages alike; the
  // main shot stays full-bleed underneath and shows in the centre.
  const gridW = W;
  const gridH = H;
  const gx = 0;
  const gy = 0;
  const cellW = gridW / 3, cellH = gridH / 3;
  const framesIn = frame - slot.start;
  const slotFrames = Math.max(1, slot.end - slot.start);
  // Main shot full-bleed underneath, never shrunk (v1/v3).
  coverPhoto(ctx, get(photo.id, 'L', sampleFor(photo, slot, frame)), photo, 0, 0, W, H, 1);

  if (variant === 'serif') {
    // Main alone, tiles clockwise at measured entry frames (relative
    // to slot start), 1f invert flash on entry, main expands back
    // over tiles rel f64-73 anchored top/right, then holds.
    const ENTRY = [23, 28, 33, 38, 44, 49, 54, 59];
    CELLS.forEach(([c, r], i) => {
      if (framesIn < ENTRY[i]!) return;
      const tile = photoAt(scene, tiles[i % tiles.length]!);
      coverPhoto(ctx, get(tile.id, 'L', sampleFor(tile, slot, frame)), tile,
        gx + c * cellW, gy + r * cellH, cellW, cellH, 1);
      if (framesIn === ENTRY[i]) {
        ctx.save();
        ctx.globalCompositeOperation = 'difference';
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(gx + c * cellW, gy + r * cellH, cellW, cellH);
        ctx.restore();
      }
    });
    if (framesIn >= 64) {
      const t = clamp((framesIn - 64) / 10);
      // Right/top edges reach the frame first, left column last.
      const x = cellW * (1 - t) * (1 - t);
      const y = cellH * (1 - t);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, W - x, H - y);
      ctx.clip();
      coverPhoto(ctx, get(photo.id, 'L', sampleFor(photo, slot, frame)), photo, 0, 0, W, H, 1);
      ctx.restore();
    }
    return;
  }

  // condensed / lyric: tiles pop in half-beat clockwise (measured
  // frame offsets in the 63-frame mother slot), hold, pop out in
  // reverse every 2 frames. Extension drop scales proportionally.
  const IN = [0, 7, 12, 17, 22, 27, 32, 37];
  const OUT = [61, 59, 57, 55, 53, 51, 49, 47];
  const scale = slotFrames / 63;
  // Mother column lines at 0.349/0.681 (not exact thirds).
  const colEdges = variant === 'condensed'
    ? [0, 0.349, 0.681, 1] : [0, 1 / 3, 2 / 3, 1];
  CELLS.forEach(([c, r], i) => {
    if (framesIn < IN[i]! * scale || framesIn >= OUT[i]! * scale) return;
    const tile = photoAt(scene, tiles[i % tiles.length]!);
    const tx = gx + colEdges[c]! * gridW;
    const tw = (colEdges[c + 1]! - colEdges[c]!) * gridW;
    coverPhoto(ctx, get(tile.id, 'L', sampleFor(tile, slot, frame)), tile,
      tx, gy + r * cellH, tw, cellH, 1);
    if (variant === 'condensed' && framesIn === Math.round(IN[i]! * scale)) {
      // Mother: tile entry frame is inverted, normal from next frame.
      ctx.save();
      ctx.globalCompositeOperation = 'difference';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(tx, gy + r * cellH, tw, cellH);
      ctx.restore();
    }
  });
}

function drawSlot(
  ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup,
  layout: Layout, variant: Variant,
) {
  const { width: W, height: H } = layout;
  const plan = planFor(scene, variant);
  const slot = slotAt(plan, frame);
  const photo = photoAt(scene, slot.photo);
  const p = clamp((frame - slot.start) / Math.max(1, slot.end - slot.start - 1));
  const framesIn = frame - slot.start;
  const text = slot.text;

  if (slot.kind === 'outro') {
    if (variant === 'ghost') {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, W, H);
      if (frame >= slot.end - 8) return; // mother: last 8f pure black
      drawWord(ctx, 'ALIVE', W / 2, H * 0.477, {
        cap: capPx(layout, variant, 0.163), face: 'ghostCond',
        color: '#e60015', maxWidth: W * 0.92,
      });
      return;
    }
    const zoom = 1; const wordZoomOut = variant === 'condensed' ? 1 + 0.37 * p : 1;
    coverPhoto(ctx, get(photo.id, 'L', sampleFor(photo, slot, frame)), photo, 0, 0, W, H, zoom);
    if (variant === 'serif') {
      // Mother: ALIVE zooms +29% over the outro, cy 0.489, fade to
      // black over the last 28f of the 152f outro.
      const zoomT = clamp(framesIn / 136);
      drawWord(ctx, 'ALIVE', W / 2, H * 0.489, {
        cap: capPx(layout, variant, 0.315) * (1 + 0.29 * zoomT),
        face: 'didone', color: RED, maxWidth: W * 0.92,
      });
      const fade = clamp((framesIn - 122) / 28);
      if (fade > 0) {
        ctx.fillStyle = `rgba(0,0,0,${fade})`;
        ctx.fillRect(0, 0, W, H);
      }
      return;
    }
    drawWord(ctx, 'ALIVE', W * (variant === 'condensed' ? 0.496 : 0.5), H * (variant === 'condensed' ? 0.498 : 0.5), {
      cap: capPx(layout, variant, variant === 'condensed' ? 0.186 : 0.18) * wordZoomOut,
      face: 'condensed', color: variant === 'condensed' ? COND_RED : RED,
      maxWidth: W * 0.92,
    });
    if (variant === 'lyric') {
      const title = scene.title.trim();
      if (title && title.toUpperCase() !== 'ALIVE') {
        drawWord(ctx, title.toUpperCase(), W / 2, H * 0.62, {
          cap: capPx(layout, variant, 0.035), face: 'serifWide', color: WHITE, maxWidth: W * 0.7,
        });
      }
    }
    return;
  }

  if (variant === 'ghost' && text === 'ALIVE') {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);
    drawWord(ctx, 'ALIVE', W / 2, H * 0.477, {
      cap: capPx(layout, variant, 0.163), face: 'ghostCond',
      color: '#e60015', maxWidth: W * 0.92,
    });
    return;
  }
  if (slot.kind === 'collage') {
    drawCollage(ctx, frame, scene, get, layout, variant, slot);
    drawLyric(ctx, slot, layout, frame, variant);
    return;
  }

  // Serif TAKE flash states, frames 0-11 (2 frames per state):
  // normal, black mask, invert, black mask, colour shift, black mask.
  const serifFlash = variant === 'serif' && slot.text === 'TAKE' && framesIn < 12
    ? Math.floor(framesIn / 2) : -1;
  if (serifFlash === 1 || serifFlash === 3 || serifFlash === 5) {
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    const MASK: [number, number][] = [
      [0.219, 0.535], [0.330, 0.460], [0.420, 0.415], [0.500, 0.400],
      [0.600, 0.415], [0.677, 0.500], [0.650, 0.610], [0.550, 0.720],
      [0.495, 0.754], [0.420, 0.695], [0.350, 0.625], [0.280, 0.570],
    ];
    MASK.forEach(([mx, my], i) => {
      if (i === 0) ctx.moveTo(W * mx, H * my);
      else ctx.lineTo(W * mx, H * my);
    });
    ctx.closePath();
    ctx.clip();
    coverPhoto(ctx, get(photo.id, 'L', sampleFor(photo, slot, frame)), photo, 0, 0, W, H, 1);
    ctx.restore();
    drawLyric(ctx, slot, layout, frame, variant);
    return;
  }

  const loveRun = variant === 'serif' && slot.kind === 'repeat' && slot.text === 'LOVE'
    ? SERIF_LOVE_RUNS[slot.inBlock % SERIF_LOVE_RUNS.length]! : null;
  if (loveRun?.geo === 'inset' || loveRun?.geo === 'inset2') {
    // Outer layer is the previous shot held; inner is the current.
    const outer = photoAt(scene, slot.photo - 1);
    coverPhoto(ctx, get(outer.id, 'L', sampleFor(outer, slot, frame)), outer, 0, 0, W, H, 1);
    const ow = W * 0.85, oh = H * 0.85;
    coverPhoto(ctx, get(photo.id, 'L', sampleFor(photo, slot, frame)), photo,
      (W - ow) / 2, (H - oh) / 2, ow, oh, 1);
    if (loveRun.geo === 'inset2') {
      const iw = W * 0.70, ih = H * 0.70;
      coverPhoto(ctx, get(photo.id, 'L', sampleFor(photo, slot, frame)), photo,
        (W - iw) / 2, (H - ih) / 2, iw, ih, 1);
    }
  } else if (loveRun?.geo === 'split') {
    // 3 columns 32.5 / 34.5 / 33, neighbouring shots in side columns;
    // the pair of split runs shares one triptych (holdSlots).
    const cols: [number, number, number][] = [
      [0, W * 0.325, slot.photo - 1],
      [W * 0.325, W * 0.345, slot.photo],
      [W * 0.67, W * 0.33, slot.photo + 1],
    ];
    for (const [x, w, idx] of cols) {
      const colPhoto = photoAt(scene, idx);
      coverPhoto(ctx, get(colPhoto.id, 'L', sampleFor(colPhoto, slot, frame)), colPhoto,
        x, 0, w, H, 1);
    }
  } else {
    coverPhoto(ctx, get(photo.id, 'L', sampleFor(photo, slot, frame)), photo,
      0, 0, W, H, zoomFor(variant, slot, p));
  }

  if (serifFlash === 2 || serifFlash === 4) {
    // Mother f4-5: background invert + sky desaturate; f8-9: pure
    // invert. Word is drawn after, stays red.
    ctx.save();
    ctx.globalCompositeOperation = 'difference';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
    if (serifFlash === 2) {
      ctx.fillStyle = 'rgba(40,30,50,0.35)';
      ctx.fillRect(0, 0, W, H);
    }
  }
  if (loveRun?.flash?.includes(framesIn)) {
    ctx.save();
    ctx.globalCompositeOperation = 'difference';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  drawLyric(ctx, slot, layout, frame, variant);
}

export function makeTemplate(id: TemplateId, layout: Layout, variant: Variant = 'lyric'): Template {
  return {
    id,
    soundtrack: variant === 'ghost' ? 'alive-ghost' : 'alive-lyric',
    stage: { width: layout.width, height: layout.height },
    frames: (n: number) => {
      const mother = MOTHER_SLOTS_BY_VARIANT[variant];
      if (n <= mother) return MOTHER_FRAMES_BY_VARIANT[variant];
      const body = AUTHORED[variant].filter(s => s.shot < n - 1);
      return Math.min(MINUTE_FRAMES,
        body.at(-1)!.end + beatFrame(OUTRO_BEATS_BY_VARIANT[variant], variant));
    },
    durationFor(n: number) {
      return this.frames(n) / FPS;
    },
    assetsAt(frame, scene): AssetReq[] {
      if (!scene.photos.length) return [];
      const slot = slotAt(planFor(scene, variant), frame);
      const photo = photoAt(scene, slot.photo);
      const sample = sampleFor(photo, slot, frame);
      const reqs: AssetReq[] = [{ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
      const loveGeo = variant === 'serif' && slot.kind === 'repeat' && slot.text === 'LOVE'
        ? SERIF_LOVE_RUNS[slot.inBlock % SERIF_LOVE_RUNS.length]!.geo : undefined;
      const extra = slot.kind === 'collage' ? tilePhotos(scene, slot)
        : loveGeo === 'split' ? [slot.photo - 1, slot.photo + 1]
        : loveGeo ? [slot.photo - 1] : [];
      for (const idx of extra) {
        const tile = photoAt(scene, idx);
        if (tile.id === photo.id || reqs.some(r => r.id === tile.id)) continue;
        const tileSample = sampleFor(tile, slot, frame);
        reqs.push({ id: tile.id, tier: 'L', ...(tileSample === undefined ? {} : { sample: tileSample }) });
      }
      return reqs;
    },
    draw(ctx, frame, scene, get) {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, layout.width, layout.height);
      if (!scene.photos.length) return;
      drawSlot(ctx, frame, scene, get, layout, variant);
    },
  };
}
