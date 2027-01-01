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
 * each design's grammar to 60s (175 beats). Ghost (180 beats) turns
 * instrumental after its chorus, so its extension is mostly wordless.
 */

export const BPM = 175;
export const BEAT_FRAMES = (FPS * 60) / BPM;
/** The free design has no reference to keep: it ends with the first ALIVE. */
export const MOTHER_BEATS = 57;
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

type Kind = 'word' | 'collage' | 'repeat' | 'outro' | 'black';
export type Variant = 'condensed' | 'ghost' | 'serif' | 'lyric';
type Block = {
  kind: Kind; text: string; beats: number[];
  /** All slots in the block share one shot. */
  hold?: boolean;
  /** First slot continues the previous block's shot. */
  holdPrev?: boolean;
  /** Per-slot: slot i continues the previous slot's shot. */
  holdSlots?: boolean[];
  /** Sung between the choruses; the free design letters it its own way. */
  verse?: boolean;
  /** This slot cuts back to the shot before the current one. */
  again?: number;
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
      // The 285 cut lands at 287, between two photos already on screen.
      { kind: 'repeat', text: 'LOVE',
        beats: [...Array(16).fill(0.5), 0.3, 0.2, ...Array(7).fill(0.5)], again: 17 },
      { kind: 'word', text: 'MY', beats: [1.1] },
      { kind: 'word', text: "MIND'S", beats: [0.9], holdPrev: true },
      { kind: 'word', text: 'AW-', beats: [1], holdPrev: true },
      { kind: 'word', text: 'AWAKE', beats: [2.1], holdPrev: true },
      { kind: 'word', text: 'I', beats: [2], holdPrev: true },
      { kind: 'word', text: 'FEEL', beats: [4], holdPrev: true },
      { kind: 'word', text: 'SO', beats: [1] },
      // The giant arrives two frames before its first cut.
      { kind: 'repeat', text: 'SO', beats: [0.2, 0.3, 0.7, 0.3, ...Array(9).fill(0.5)], holdPrev: true },
    ]; // body 50.5 beats, 60 shots
  }
  if (variant === 'serif') {
    // Frame-accurate mother schedule (682f): beats = frames*7/72.
    const f = (frames: number) => frames * 7 / 72;
    return [
      { kind: 'word', text: 'TAKE', beats: [f(31)] },
      { kind: 'collage', text: 'TO', beats: [f(85)] },
      { kind: 'word', text: 'THE', beats: [f(12)] },
      { kind: 'word', text: 'MOON', beats: [f(19)] },
      { kind: 'word', text: 'MOON_WHERE', beats: [f(20)] },
      { kind: 'word', text: 'Both', beats: [f(20)] },
      { kind: 'word', text: 'Fall', beats: [f(20)] },
      // LOVE 25 runs / 132f: script hold 13, thin 5, inset 4,
      // insetScript 5, then 12-style cycle x5f repeated truncated.
      // Slot 0 holds the Fall shot; split pair (7,8) shares triptych.
      { kind: 'repeat', text: 'LOVE',
        beats: [13, 5, 4, 5, ...Array(17).fill(5), 4, 6, 5, 5].map(f),
        holdPrev: true,
        holdSlots: Array.from({ length: 25 }, (_, i) => i === 7) },
      { kind: 'word', text: 'MY', beats: [f(12)] },
      { kind: 'word', text: 'Minds', beats: [f(12)] },
      { kind: 'word', text: 'AWAKE', beats: [f(29)] },
      { kind: 'word', text: 'I', beats: [f(24)] },
      { kind: 'word', text: 'FEEL', beats: [f(35)] },
      { kind: 'word', text: 'SO', beats: [f(78)] },
    ]; // body 529f, outro 153f, total 682f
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
  // lyric: free merged design, one shot per slot. Words start where the
  // v1 mother starts them, because both play the same soundtrack.
  return [
    { kind: 'word', text: 'TAKE', beats: [1.94] },
    { kind: 'word', text: 'ME', beats: [2.14] },
    { kind: 'collage', text: 'TO', beats: [6.13] },
    { kind: 'word', text: 'THE', beats: [0.97] },
    { kind: 'word', text: 'MOON', beats: [4.09] },
    { kind: 'word', text: 'BOTH', beats: [1.94] },
    { kind: 'word', text: 'FELL', beats: [1.26] },
    { kind: 'word', text: 'IN', beats: [0.88] },
    { kind: 'repeat', text: 'LOVE', beats: [2, 1, 1, 2, 1, 1, 2, 2.83] },
    { kind: 'word', text: 'MY', beats: [0.68] },
    { kind: 'word', text: "MIND'S", beats: [1.56] },
    { kind: 'word', text: 'AWAKE', beats: [3.01] },
    { kind: 'word', text: 'I', beats: [1.75] },
    { kind: 'word', text: 'FEEL', beats: [2, 1.99] },
    { kind: 'repeat', text: 'SO', beats: [1, 1, 1, 2, 2] },
  ]; // body 50.17 beats
}

/** Beat where the second chorus starts on every 175 BPM soundtrack. */
const SECOND_CHORUS_BEAT = 116;
// Verse between the two choruses, as absolute beats on the soundtrack:
// every word starts where it is sung.
type Line = { at: number; text: string; kind?: Kind; holdPrev?: boolean };
const VERSE: Line[] = [
  { at: 57, text: 'ALIVE' }, // chopped up and repeated
  { at: 60.5, text: 'CHASING' },
  { at: 64, text: 'HIGHS' },
  { at: 67, text: 'UNDER' },
  { at: 68, text: 'AN', holdPrev: true },
  { at: 68.5, text: 'INFLUENCE', holdPrev: true },
  { at: 71, text: 'INFLUENCE', kind: 'collage' }, // still sung until 25.3 s
  { at: 76.75, text: "I'M OUT" },
  { at: 77.75, text: 'MY DAMN MIND' },
  { at: 83.25, text: 'AT A RAVE' },
  { at: 86.5, text: 'TONGUE-TIED' },
  { at: 91.75, text: 'YOU TOOK' },
  { at: 93, text: 'MY BREATH' },
  { at: 95.25, text: 'AWAY' },
  { at: 99.5, text: 'FELL' },
  { at: 100.25, text: 'IN', holdPrev: true },
  { at: 100.75, text: 'LOVE' },
  { at: 102.5, text: 'WHILE', holdPrev: true },
  { at: 104, text: 'IN THE HIGH' },
  { at: 107.75, text: 'I LOST' },
  { at: 109, text: 'MY SIGHT' },
  { at: 111.75, text: 'IN FLASHING' },
  { at: 114.25, text: 'LIGHTS' },
];

// The two reproductions keep their reference whole, picture and sound, so their
// soundtracks reach these lines four beats later and lose those beats after MIND.
const VERSE_AFTER_MOTHER: Line[] = [
  { at: 64.5, text: 'CHASING' },
  { at: 68, text: 'HIGHS' },
  { at: 71, text: 'UNDER' },
  { at: 72, text: 'AN', holdPrev: true },
  { at: 72.5, text: 'INFLUENCE', holdPrev: true },
  { at: 75, text: 'INFLUENCE', kind: 'collage' },
  { at: 80.75, text: "I'M OUT" },
  { at: 81.75, text: 'MY DAMN MIND' },
  { at: 84.5, text: 'RAVE' }, // the edit after MIND drops the words before it
  ...VERSE.slice(VERSE.findIndex(({ text }) => text === 'TONGUE-TIED')),
];

/** The serif soundtrack keeps 0.38 s (one beat) more of the song's start, so
 *  everything sung after the reference arrives a beat later. */
const pickupBeats = (v: Variant) => (v === 'serif' ? 1 : 0);

/** ALIVE closes the first chorus, then the verse cuts in. */
function verseBlocks(variant: Variant, chorusBeats: number): Block[] {
  const shift = pickupBeats(variant);
  const own = variant === 'lyric';
  const lines = own ? VERSE : VERSE_AFTER_MOTHER;
  const motherEnd = MOTHER_FRAMES_BY_VARIANT[variant] / beatFramesFor(variant);
  const starts = lines.map(({ at }, i) =>
    (!own && i === 0 ? motherEnd : Math.min(at + shift, SECOND_CHORUS_BEAT - 1)));
  return [
    { kind: own ? 'word' : 'outro', text: 'ALIVE', beats: [starts[0]! - chorusBeats] },
    ...lines.map(({ text, kind = 'word', holdPrev }, i): Block => ({
      kind, text, holdPrev, verse: true, beats: [(starts[i + 1] ?? SECOND_CHORUS_BEAT + shift) - starts[i]!],
    })),
  ];
}

type Slot = {
  start: number; end: number; shot: number; photo: number; shotStart?: number; blockStart: number;
  kind: Kind; text: string; inBlock: number; blockSlots: number; verse?: boolean;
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
  condensed: 15.17, ghost: 4.2, serif: 153 * 7 / 72, lyric: 16,
};

function blocksFor(variant: Variant): Block[] {
  if (variant === 'ghost') {
    // After the first chorus this remix is instrumental. Only TAKE ME is
    // sung again, in the break at F1290, so every other cut is wordless.
    const ones = (n: number) => Array<number>(n).fill(1);
    const halves = (n: number) => Array<number>(n).fill(0.5);
    return [
      ...motherBlocks(variant),
      // The reference tail: ALIVE for 40 frames, then plain black. Neither
      // shows a photo, so neither takes one.
      { kind: 'black', text: 'ALIVE', beats: [4] },
      { kind: 'black', text: '', beats: [2] },
      { kind: 'repeat', text: '', beats: [
        0.5, ...ones(20), ...halves(8), ...ones(20), ...halves(8), ...ones(20), ...halves(8),
      ] },
      { kind: 'word', text: 'TAKE', beats: [1.8] },
      { kind: 'word', text: 'ME', beats: [2] },
      { kind: 'repeat', text: '', beats: [
        1.2, ...ones(13), ...halves(16), ...ones(13), ...halves(14), 0.8,
      ] },
    ]; // 175.8 beats + outro 4.2 = 180 beats = 1800f
  }
  const chorus = motherBlocks(variant);
  const chorusBeats = chorus.flatMap(b => b.beats).reduce((sum, beats) => sum + beats, 0);
  // The last photo holds ALIVE from the end of this chorus to 60 s.
  // The reference opens on TAKE before it is sung. The second time the verse
  // still sounds there, so TAKE waits for it and every later cut stays put.
  const [take, ...rest] = chorus;
  const again = { ...take!, beats: [take!.beats[0]! - pickupBeats(variant), ...take!.beats.slice(1)] };
  // The serif reference prints "Fall" and "Minds"; past it, the sung words.
  const sung: Record<string, string> = { Fall: 'Fell', Minds: "Mind's" };
  return [...chorus, ...verseBlocks(variant, chorusBeats), again,
    ...rest.map(block => ({ ...block, text: sung[block.text] ?? block.text }))];
}

function buildSlots(variant: Variant, blocks: Block[]): Omit<Slot, 'photo'>[] {
  const slots: Omit<Slot, 'photo'>[] = [];
  let beat = 0;
  let shot = -1;
  let shotStart = 0;
  for (const block of blocks) {
    const blockStart = beatFrame(beat, variant);
    block.beats.forEach((beats, i) => {
      const again = i === block.again;
      const newShot = again || block.kind === 'black' ? false : i === 0
        ? (!block.holdPrev || shot < 0)
        : (!block.hold && !block.holdSlots?.[i]);
      if (newShot) { shot++; shotStart = beatFrame(beat, variant); }
      slots.push({
        start: beatFrame(beat, variant), end: beatFrame(beat + beats, variant),
        shot: again ? shot - 1 : shot, shotStart: again ? beatFrame(beat, variant) : shotStart, blockStart, kind: block.kind, text: block.text, inBlock: i,
        blockSlots: block.beats.length, verse: block.verse,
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
/** The ghost reference ends on black, so its outro shows no photo. */
const outroPhotos = (v: Variant) => (v === 'ghost' ? 0 : 1);
const motherShots = (v: Variant) =>
  Math.max(...buildSlots(v, motherBlocks(v)).map(s => s.shot)) + 1 + outroPhotos(v);
/** Minimum media = photos the mother shows, outro included. */
export const MOTHER_SLOTS_BY_VARIANT: Record<Variant, number> = {
  condensed: motherShots('condensed'), ghost: motherShots('ghost'),
  serif: motherShots('serif'), lyric: motherShots('lyric'),
};
export const MOTHER_SLOTS = MOTHER_SLOTS_BY_VARIANT.lyric;
/** Items seen in 60 seconds: every shot, the eight tiles of each collage, and the outro. */
const shownBy = (v: Variant) =>
  Math.max(...AUTHORED[v].map(s => s.shot + (s.kind === 'collage' ? 8 : 0))) + 2;
export const CAPACITY_BY_VARIANT: Record<Variant, number> = {
  condensed: shownBy('condensed'), ghost: shownBy('ghost'),
  serif: shownBy('serif'), lyric: shownBy('lyric'),
};
export const CAPACITY = CAPACITY_BY_VARIANT.lyric;
export const slots = MOTHER_SLOTS;
export const step = BEAT_FRAMES;
export function aliveLyricPhotoCapacity(variant: Variant = 'lyric'): number {
  return CAPACITY_BY_VARIANT[variant];
}

/**
 * A cut longer than the mother is the opening of the full minute: it runs to
 * the end of its last item's shot, so cuts and words stay on the song. Once
 * every scheduled shot is in, the closing ALIVE holds the last item.
 */
function extended(variant: Variant, count: number): { body: Omit<Slot, 'photo'>[]; end: number; outro: boolean } {
  const authored = AUTHORED[variant];
  const next = authored.findIndex(s => s.shot >= count);
  const body = next < 0 ? authored : authored.slice(0, next);
  const end = body.at(-1)!.end;
  const outro = !body.some(s => s.shot === count - 1);
  return { body, end: outro ? Math.min(MINUTE_FRAMES, end + beatFrame(OUTRO_BEATS_BY_VARIANT[variant], variant)) : end, outro };
}

const plans = new WeakMap<Scene, Map<string, Plan>>();
function planFor(scene: Scene, variant: Variant): Plan {
  const byKey = plans.get(scene) ?? new Map<string, Plan>();
  plans.set(scene, byKey);
  const found = byKey.get(variant);
  if (found) return found;
  const mother = MOTHER_SLOTS_BY_VARIANT[variant];
  const count = Math.max(1, scene.photos.length);
  let body: Slot[];
  let outroEnd: number;
  if (count <= mother) {
    // Full mother schedule; shots cycle over the available media,
    // outro keeps the last photo.
    const motherBody = buildSlots(variant, motherBlocks(variant));
    body = motherBody.map(s => ({
      ...s, photo: s.shot % Math.max(1, count - outroPhotos(variant)),
    }));
    outroEnd = MOTHER_FRAMES_BY_VARIANT[variant];
  } else {
    const cut = extended(variant, count);
    body = cut.body.map(s => ({ ...s, photo: s.shot }));
    outroEnd = cut.end;
    if (!cut.outro) {
      const plan = { slots: body, total: outroEnd };
      byKey.set(variant, plan);
      return plan;
    }
  }
  const bodyEnd = body.at(-1)!.end;
  const outro = { blockStart: bodyEnd, shot: count - 1, photo: count - 1, inBlock: 0, blockSlots: 1 };
  if (variant === 'ghost' && count <= mother) {
    const blackout = outroEnd - 8;
    body.push({ ...outro, start: bodyEnd, end: blackout, kind: 'black', text: 'ALIVE' },
      { ...outro, start: blackout, end: outroEnd, kind: 'black', text: '' });
  } else {
    body.push({ ...outro, start: bodyEnd, end: outroEnd, kind: 'outro', text: variant === 'ghost' ? '' : 'ALIVE' });
  }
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
function sampleFor(photo: ScenePhoto, slot: Slot, frame: number, since = slot.shotStart ?? slot.start) {
  if (!photo.samples) return undefined;
  const seconds = photo.videoSeconds && photo.videoSeconds > 0
    ? photo.videoSeconds : (slot.end - slot.start) / FPS;
  const t = Math.min(seconds, Math.max(0, (frame - since) / FPS));
  return Math.min(photo.samples - 1, Math.round((t / seconds) * photo.samples));
}
/**
 * Collage tiles preview the next 8 shots (they play right after). Near the end
 * of a short selection the earlier shots fill up, latest first, so no clip has
 * to run on two clocks in the same collage. The shot just before comes last: it
 * was on screen until this cut, and its clip would play on instead of restarting.
 */
function tilePhotos(scene: Scene, slot: Slot): number[] {
  const last = scene.photos.length - 1;
  const next = Array.from({ length: Math.min(8, last - slot.photo) }, (_, i) => slot.photo + i + 1);
  const earlier = Array.from({ length: Math.max(0, slot.photo - 1) }, (_, i) => slot.photo - i - 2);
  return [...next, ...earlier, ...(slot.photo > 0 ? [slot.photo - 1] : [])].slice(0, 8);
}

const RED = '#e8000d';
const COND_RED = '#a20004';
const WHITE = '#ffffff';

type Face = 'condensed' | 'ghostCond' | 'didone' | 'didoneThin' | 'didoneWide'
  | 'blackletter' | 'bebasWide' | 'serifWide' | 'boldSans' | 'script'
  | 'scriptKalam' | 'scriptDancing' | 'scriptMarker' | 'scriptCaveat'
  | 'scriptPacifico' | 'scriptShadows' | 'scriptCookie' | 'scriptYellowtail' | 'scriptSatisfy';
const FACES: Record<Face, { family: string; weight: number; squeeze: number; cap: number; shift: number }> = {
  condensed: { family: '"Bebas Neue", "Arial Narrow", Arial, sans-serif', weight: 400, squeeze: 0.65, cap: 0.70, shift: 0.145 },
  ghostCond: { family: '"Bebas Neue", "Arial Narrow", Arial, sans-serif', weight: 400, squeeze: 0.98, cap: 0.70, shift: 0.145 },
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
    alpha?: number; blend?: GlobalCompositeOperation; squeeze?: number; weight?: number },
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
  ctx.fillText(text, 0, 0);
  ctx.restore();
  return { size, width };
}

// Mother v2 fourth giant face: one thin line on a square grid.
const SQUARE_GLYPHS: Record<string, [number, number][][]> = {
  L: [[[0, 0], [0, 1], [1, 1]]],
  O: [[[0, 0], [1, 0], [1, 1], [0, 1], [0, 0], [1, 0]]],
  V: [[[0, 0], [0.5, 1], [1, 0]]],
  E: [[[1, 0], [0, 0], [0, 1], [1, 1]], [[0, 0.5], [1, 0.5]]],
  S: [[[1, 0], [0, 0], [0, 0.5], [1, 0.5], [1, 1], [0, 1]]],
};
function drawSquareWord(ctx: Ctx2D, text: string, cx: number, cy: number, cap: number, width: number) {
  const gap = 0.16;
  const glyphW = width / (text.length + gap * (text.length - 1));
  ctx.save();
  ctx.strokeStyle = '#e60015';
  ctx.lineWidth = cap * 0.055;
  ctx.lineJoin = 'miter';
  [...text].forEach((char, i) => {
    const x = cx - width / 2 + i * glyphW * (1 + gap);
    for (const line of SQUARE_GLYPHS[char] ?? []) {
      ctx.beginPath();
      line.forEach(([px, py], j) => {
        if (j === 0) ctx.moveTo(x + px * glyphW, cy - cap / 2 + py * cap);
        else ctx.lineTo(x + px * glyphW, cy - cap / 2 + py * cap);
      });
      ctx.stroke();
    }
  });
  ctx.restore();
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
  if (slot.text === 'ALIVE') return 1 + 0.37 * p;
  return 1;
};

// v2 TO fast-cut word size (x standard cap) and centre-x per slot.
const GHOST_TO: [number, number][] = [
  [0.38, 0.44], [0.38, 0.40], [0.84, 0.50], [0.95, 0.50], [1.05, 0.60],
  [1.35, 0.50], [1.55, 0.50], [0.74, 0.49], [0.63, 0.68], [0.63, 0.61],
  [0.53, 0.44], [0.42, 0.50], [0.42, 0.50], [0.84, 0.50],
];
// Red giant: mother has 6 faces (D thin Didone, K bold Didone, B slanted
// marker, H tall thin hand, C bold condensed, O square line) in a
// measured per-frame sequence.
type GiantFace = 'D' | 'K' | 'B' | 'H' | 'C' | 'O';
/** Cap height (of frame height) and widest word (of frame width). */
const GIANT_STYLE: Record<Exclude<GiantFace, 'O'>, {
  face: Face; squeeze?: number; love: [number, number]; so: [number, number];
}> = {
  D: { face: 'didoneThin', squeeze: 0.8, love: [0.156, 0.72], so: [0.22, 0.49] },
  K: { face: 'didoneWide', squeeze: 0.8, love: [0.156, 0.72], so: [0.2, 0.42] },
  B: { face: 'scriptCaveat', squeeze: 1.15, love: [0.14, 0.68], so: [0.225, 0.5] },
  H: { face: 'scriptShadows', squeeze: 0.58, love: [0.285, 0.47], so: [0.38, 0.33] },
  C: { face: 'ghostCond', love: [0.17, 0.62], so: [0.24, 0.43] },
};
const GIANT_LOVE_SEQ: [number, GiantFace][] = [
  [0,'D'],[8,'B'],[12,'D'],[15,'O'],[20,'C'],[24,'O'],[25,'B'],[28,'D'],
  [30,'C'],[32,'B'],[35,'C'],[39,'B'],[43,'H'],[47,'B'],[50,'C'],[54,'D'],
  [59,'B'],[63,'O'],[67,'D'],[74,'B'],[78,'D'],[82,'O'],[85,'C'],[89,'D'],
  [95,'K'],[102,'B'],[109,'H'],[113,'B'],[117,'C'],
];
const GIANT_SO_SEQ: [number, GiantFace][] = [
  [0,'D'],[7,'B'],[9,'D'],[12,'O'],[14,'C'],[17,'B'],[19,'D'],[22,'K'],
  [25,'B'],[30,'H'],[33,'B'],[35,'C'],[38,'D'],[40,'B'],[43,'O'],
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
  face: Face; shown: string; maxW: number; squeeze?: number;
  geo?: 'inset' | 'inset2' | 'pair' | 'split'; flash?: number[];
  /** Photo cuts this many frames before the lettering changes. */
  lead?: number;
}[] = [
  { face: 'scriptYellowtail', shown: 'Love', maxW: 0.30 },
  { face: 'didoneThin', shown: 'Love', maxW: 0.31 },
  { face: 'didoneWide', shown: 'Love', maxW: 0.36, squeeze: 1.2, geo: 'inset' },
  { face: 'scriptSatisfy', shown: 'Love', maxW: 0.30, geo: 'inset2', flash: [0, 2, 4] },
  { face: 'bebasWide', shown: 'LOVE', maxW: 0.24 },
  { face: 'scriptCookie', shown: 'Love', maxW: 0.21, geo: 'pair' },
  { face: 'blackletter', shown: 'Love', maxW: 0.29, geo: 'split' },
  { face: 'didoneWide', shown: 'Love', maxW: 0.27, squeeze: 0.95, geo: 'split' },
  { face: 'didone', shown: 'Love', maxW: 0.165 },
  { face: 'didoneThin', shown: 'LOVE', maxW: 0.31 },
  { face: 'didoneThin', shown: 'Love', maxW: 0.27 },
  { face: 'boldSans', shown: 'Love', maxW: 0.41, squeeze: 1.25 },
  { face: 'condensed', shown: 'LOVE', maxW: 0.145, squeeze: 0.72 },
  { face: 'didoneThin', shown: 'LOVE', maxW: 0.38 },
  { face: 'didoneWide', shown: 'Love', maxW: 0.32, flash: [0, 2, 4] },
  { face: 'didone', shown: 'Love', maxW: 0.165 },
  { face: 'bebasWide', shown: 'LOVE', maxW: 0.24, flash: [0, 1] },
  { face: 'scriptCookie', shown: 'Love', maxW: 0.21 },
  { face: 'blackletter', shown: 'Love', maxW: 0.29, flash: [3, 4] },
  { face: 'didoneWide', shown: 'Love', maxW: 0.27 },
  { face: 'didone', shown: 'Love', maxW: 0.165 },
  { face: 'didoneThin', shown: 'LOVE', maxW: 0.31 },
  { face: 'didoneThin', shown: 'Love', maxW: 0.27, lead: 1 },
  { face: 'boldSans', shown: 'Love', maxW: 0.41, squeeze: 1.25 },
  { face: 'condensed', shown: 'LOVE', maxW: 0.145, squeeze: 0.72 },
];

const serifLoveRun = (slot: Slot) => SERIF_LOVE_RUNS[slot.inBlock % SERIF_LOVE_RUNS.length]!;
/** Side-by-side layouts as [x, width, photo] fractions. The right column
 *  arrives first, then the centre, then a new left column. */
function serifLoveColumns(slot: Slot): [number, number, number][] | null {
  const geo = serifLoveRun(slot).geo;
  if (geo === 'pair') return [[0, 0.67, slot.photo - 1], [0.67, 0.33, slot.photo]];
  if (geo !== 'split') return null;
  const first = serifLoveRun({ ...slot, inBlock: slot.inBlock - 1 }).geo === 'pair';
  return [
    [0, 0.325, first ? slot.photo - 2 : slot.photo + 1],
    [0.325, 0.345, slot.photo],
    [0.67, 0.33, slot.photo - 1],
  ];
}

function drawScript(
  ctx: Ctx2D, text: string, layout: Layout, variant: Variant,
  capFrac: number, cyFrac: number, cxFrac: number, rotateFrame: number,
) {
  // Mother script cycles 8 styles every 4 frames. Adjacent phases
  // use deliberately distant handwriting families (thin cursive ->
  // bold round -> flowing -> marker -> narrow hand -> fat brush ->
  // tall thin -> round script), not one face tweaked.
  const SCRIPT_ROTATION: Face[] = ['script', 'scriptKalam', 'scriptDancing',
    'scriptMarker', 'scriptCaveat', 'scriptPacifico', 'scriptShadows', 'scriptCookie'];
  const phase = Math.floor(rotateFrame / 4) % 8;
  drawWord(ctx, text, layout.width * cxFrac, layout.height * cyFrac, {
    cap: capPx(layout, variant, capFrac), face: SCRIPT_ROTATION[phase]!, color: WHITE,
    maxWidth: layout.width * 0.45,
  });
}

type VersePart = {
  text: string; x: number; y: number; cap: number;
  color?: string; face?: Face; alpha?: number; blend?: GlobalCompositeOperation;
  /** White handwriting over the word, changing face like TO in the chorus. */
  script?: boolean;
  /** The part itself is handwriting that changes face every 4 frames. */
  rotate?: boolean;
  /** On 2 frames, off 2 frames, like the serif SO. */
  blink?: boolean;
  /** Sits left (-1) or right (1) of the part before it, whatever its width. */
  beside?: -1 | 1;
  /** Serif LOVE: a new face every 5 frames. */
  loveRuns?: boolean;
};
const big = (text: string, cap: number, rest: Partial<VersePart> = {}): VersePart =>
  ({ text, x: 0.496, y: 0.498, cap, ...rest });
const side = (text: string, beside: -1 | 1, face?: Face): VersePart => ({ text, x: 0, y: 0.498, cap: 0.053, face, beside });
const inverted = { blend: 'difference' } as const;
const didone = { face: 'didone' } as const;
/**
 * Verse lettering. The mothers stop before the verse, so each design goes
 * on with the devices of its own chorus.
 */
const VERSE_LETTERING: Partial<Record<Variant, Record<string, VersePart[]>>> = {
  // v1: centred, red under rotating handwriting, small side words, and the
  // photo inverted inside the letters. FELL, IN and LOVE match the chorus.
  condensed: {
    CHASING: [big('CHASING', 0.181)],
    HIGHS: [big('HIGHS', 0.189, { color: COND_RED, script: true })],
    UNDER: [big('UNDER', 0.170, { color: COND_RED })],
    AN: [big('UNDER', 0.170, { color: COND_RED }), big('an', 0.085, { y: 0.513, rotate: true })],
    INFLUENCE: [
      big('UNDER', 0.170, { color: COND_RED }),
      big('influence', 0.085, { y: 0.513, rotate: true }),
    ],
    "I'M OUT": [big("I'M OUT", 0.181)],
    'MY DAMN MIND': [big('DAMN', 0.189, { color: COND_RED }), side('MY', -1), side('MIND', 1)],
    RAVE: [big('RAVE', 0.189, { color: COND_RED, script: true })],
    'TONGUE-TIED': [big('TONGUE-TIED', 0.181, inverted)],
    'YOU TOOK': [big('YOU TOOK', 0.181, inverted)],
    'MY BREATH': [big('BREATH', 0.189, { color: COND_RED, script: true }), side('MY', -1)],
    AWAY: [big('AWAY', 0.181, inverted)],
    WHILE: [big('WHILE', 0.181)],
    'IN THE HIGH': [big('HIGH', 0.189, { color: COND_RED }), side('IN THE', -1)],
    'I LOST': [big('I LOST', 0.181)],
    'MY SIGHT': [big('SIGHT', 0.186), side('MY', -1)],
    'IN FLASHING': [big('FLASHING', 0.189, { color: COND_RED }), side('IN', -1)],
    LIGHTS: [big('LIGHTS', 0.189, { color: COND_RED, script: true })],
  },
  // v3: white and red Didone, small Georgia side words, inverted words, the
  // blinking word and the LOVE face runs.
  serif: {
    CHASING: [big('CHASING', 0.190, didone)],
    HIGHS: [big('Highs', 0.265, { ...didone, color: RED })],
    UNDER: [big('Under', 0.190, didone)],
    AN: [big('Under', 0.190, didone), side('an', 1, 'serifWide')],
    INFLUENCE: [
      big('Influence', 0.200, { ...didone, color: RED }),
      { text: 'Under', x: 0.325, y: 0.405, cap: 0.055, face: 'serifWide' },
    ],
    "I'M OUT": [big("I'm out", 0.180, { face: 'serifWide', ...inverted })],
    'MY DAMN MIND': [
      big('Damn', 0.265, { ...didone, color: RED }), side('My', -1, 'serifWide'), side('Mind', 1, 'serifWide'),
    ],
    RAVE: [big('RAVE', 0.190, didone)],
    'TONGUE-TIED': [big('TONGUE-TIED', 0.214, { ...didone, ...inverted })],
    'YOU TOOK': [big('YOU TOOK', 0.190, didone)],
    'MY BREATH': [big('Breath', 0.265, { ...didone, color: RED }), side('My', -1, 'serifWide')],
    AWAY: [big('AWAY', 0.214, { ...didone, ...inverted })],
    FELL: [big('Fell', 0.280, { ...didone, color: RED })],
    IN: [
      big('Fell', 0.280, { ...didone, color: RED }),
      { text: 'In', x: 0.38, y: 0.42, cap: 0.055, face: 'serifWide' },
    ],
    LOVE: [big('LOVE', 0.200, { color: RED, loveRuns: true })],
    WHILE: [big('WHILE', 0.190, didone)],
    'IN THE HIGH': [big('High', 0.265, { ...didone, color: RED }), side('In the', -1, 'serifWide')],
    'I LOST': [big('I lost', 0.180, { face: 'serifWide', ...inverted })],
    'MY SIGHT': [big('MY SIGHT', 0.190, didone)],
    'IN FLASHING': [big('IN FLASHING', 0.214, { ...didone, ...inverted, blink: true })],
    LIGHTS: [big('Lights', 0.265, { ...didone, color: RED })],
  },
  // Free design: the same devices at a smaller size, moved around the frame.
  lyric: {
    ALIVE: [
      { text: 'ALIVE', x: 0.50, y: 0.42, cap: 0.20, alpha: 0.35 },
      { text: 'ALIVE', x: 0.50, y: 0.42, cap: 0.050, color: RED },
    ],
    CHASING: [{ text: 'CHASING', x: 0.30, y: 0.36, cap: 0.068 }],
    HIGHS: [{ text: 'HIGHS', x: 0.66, y: 0.60, cap: 0.085, color: RED, script: true }],
    UNDER: [{ text: 'UNDER', x: 0.50, y: 0.50, cap: 0.100, color: RED }],
    AN: [
      { text: 'UNDER', x: 0.50, y: 0.50, cap: 0.100, color: RED },
      { text: 'an', x: 0.50, y: 0.51, cap: 0.050, rotate: true },
    ],
    INFLUENCE: [
      { text: 'UNDER', x: 0.50, y: 0.50, cap: 0.100, color: RED },
      { text: 'influence', x: 0.50, y: 0.51, cap: 0.050, rotate: true },
    ],
    "I'M OUT": [{ text: "I'M OUT", x: 0.72, y: 0.34, cap: 0.058 }],
    'MY DAMN MIND': [
      { text: 'MY', x: 0.29, y: 0.64, cap: 0.042 },
      { text: 'DAMN', x: 0.45, y: 0.64, cap: 0.085, color: RED },
      { text: 'MIND', x: 0.635, y: 0.64, cap: 0.042 },
    ],
    'AT A RAVE': [
      { text: 'AT A', x: 0.33, y: 0.42, cap: 0.042 },
      { text: 'RAVE', x: 0.56, y: 0.42, cap: 0.085, color: RED, script: true },
    ],
    'TONGUE-TIED': [
      { text: 'TONGUE', x: 0.30, y: 0.37, cap: 0.050, face: 'didoneWide' },
      { text: 'TIED', x: 0.70, y: 0.43, cap: 0.050, face: 'didoneWide', color: RED },
    ],
    'YOU TOOK': [{ text: 'YOU TOOK', x: 0.28, y: 0.60, cap: 0.056 }],
    'MY BREATH': [
      { text: 'MY', x: 0.475, y: 0.36, cap: 0.042 },
      { text: 'BREATH', x: 0.66, y: 0.36, cap: 0.075, color: RED, script: true },
    ],
    AWAY: [
      { text: 'AWAY', x: 0.50, y: 0.58, cap: 0.20, alpha: 0.35 },
      { text: 'AWAY', x: 0.50, y: 0.58, cap: 0.050, color: RED },
    ],
    FELL: [{ text: 'FELL', x: 0.28, y: 0.38, cap: 0.070, color: RED }],
    IN: [
      { text: 'FELL', x: 0.28, y: 0.38, cap: 0.070, color: RED },
      { text: 'IN', x: 0.40, y: 0.38, cap: 0.042 },
    ],
    LOVE: [{ text: 'LOVE', x: 0.64, y: 0.62, cap: 0.095, color: RED, script: true }],
    WHILE: [{ text: 'WHILE', x: 0.34, y: 0.40, cap: 0.058 }],
    'IN THE HIGH': [
      { text: 'IN THE', x: 0.27, y: 0.60, cap: 0.042 },
      { text: 'HIGH', x: 0.52, y: 0.60, cap: 0.085, color: RED },
    ],
    'I LOST': [{ text: 'I LOST', x: 0.73, y: 0.38, cap: 0.058 }],
    'MY SIGHT': [
      { text: 'SIGHT', x: 0.50, y: 0.42, cap: 0.20, alpha: 0.35 },
      { text: 'MY SIGHT', x: 0.50, y: 0.42, cap: 0.045, color: RED },
    ],
    'IN FLASHING': [
      { text: 'IN', x: 0.135, y: 0.60, cap: 0.045 },
      { text: 'FLASHING', x: 0.48, y: 0.60, cap: 0.052, face: 'didoneWide' },
    ],
    LIGHTS: [{ text: 'LIGHTS', x: 0.62, y: 0.40, cap: 0.085, color: RED, script: true }],
  },
};

/** Draws a verse word. Returns false when the chorus lettering applies. */
function drawVerse(ctx: Ctx2D, slot: Slot, layout: Layout, framesIn: number, variant: Variant): boolean {
  const parts = VERSE_LETTERING[variant]?.[slot.text];
  if (!parts) return false;
  const { width: W, height: H } = layout;
  // A word held through the collage keeps its handwriting clock running.
  let main = { x: 0, width: 0 };
  for (const part of parts) {
    if (part.blink && framesIn % 4 >= 2) continue;
    if (part.rotate) {
      drawScript(ctx, part.text, layout, variant, part.cap, part.y, part.x, framesIn);
      continue;
    }
    const run = part.loveRuns
      ? SERIF_LOVE_RUNS[Math.floor(framesIn / 5) % SERIF_LOVE_RUNS.length] : undefined;
    const face = run?.face ?? part.face ?? 'condensed';
    const opts = {
      cap: capPx(layout, variant, part.cap), face, color: part.color ?? WHITE,
      alpha: part.alpha, blend: part.blend, maxWidth: W * (run?.maxW ?? 0.92),
      squeeze: run?.squeeze ?? (variant === 'condensed' ? condensedSqueeze(layout) : undefined),
    };
    if (part.beside) {
      const { width } = drawWord(ctx, part.text, 0, -9999, opts); // measure only
      drawWord(ctx, part.text, main.x + part.beside * (main.width / 2 + W * 0.018 + width / 2), H * part.y, opts);
      continue;
    }
    main = { x: W * part.x, ...drawWord(ctx, run?.shown ?? part.text, W * part.x, H * part.y, opts) };
    if (part.script) {
      drawScript(ctx, part.text.toLowerCase(), layout, variant, part.cap * 0.55, part.y + 0.012, part.x, framesIn);
    }
  }
  return true;
}

/** Mother 4:3 squeeze 0.65; widen on wider stages so word %W holds. */
const condensedSqueeze = ({ width, height }: Layout) =>
  Math.max(0.65, Math.min(0.90, 0.65 * (width / height) / (4 / 3)));

function drawLyric(ctx: Ctx2D, slot: Slot, layout: Layout, frame: number, variant: Variant) {
  const { width: W, height: H } = layout;
  const cx = W / 2;
  const text = slot.text;
  if (!text) return;
  const p = clamp((frame - slot.start) / Math.max(1, slot.end - slot.start - 1));
  const framesIn = frame - slot.start;
  const cap = (frac: number) => capPx(layout, variant, frac) * wordZoom(variant, slot, p);
  const maxW = W * 0.92;
  if (slot.verse && drawVerse(ctx, slot, layout, framesIn, variant)) return;

  if (variant === 'condensed') {
    const cy = H * 0.498;
    const condSqueeze = condensedSqueeze(layout);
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
      MY: { color: WHITE, cap: 0.183 }, "MIND'S": { color: WHITE, cap: 0.185 },
      AWAKE: { color: WHITE, cap: 0.181 }, I: { color: WHITE, cap: 0.181 },
      FEEL: { color: WHITE, cap: 0.181 }, SO: { color: COND_RED, cap: 0.189 },
      ALIVE: { color: COND_RED, cap: 0.186 },
    };
    const s = style[text] ?? { color: WHITE, cap: 0.18 };
    drawWord(ctx, text, cxWord, cy, {
      cap: cap(s.cap), face: 'condensed', color: s.color, maxWidth: maxW,
      // Mother: MY..FEEL show the photo inverted inside the letters.
      blend: ['MY', "MIND'S", 'AWAKE', 'I', 'FEEL'].includes(text) ? 'difference' : undefined,
      squeeze: condSqueeze,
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
        const offset = frame - slot.blockStart;
        const g = giantFaceAt(text, offset);
        const isLove = text === 'LOVE';
        if (g === 'O') {
          drawSquareWord(ctx, text, cx, H * 0.49, cap(isLove ? 0.158 : 0.22), W * (isLove ? 0.69 : 0.47));
        } else {
          const { face, squeeze, love, so } = GIANT_STYLE[g];
          const [capFrac, widthFrac] = isLove ? love : so;
          drawWord(ctx, text, cx, H * 0.49, {
            cap: cap(capFrac), face, squeeze, color: '#e60015', maxWidth: W * widthFrac,
          });
        }
      }
      drawWord(ctx, text, cx, H * (text === 'LOVE' ? 0.475 : 0.48), {
        cap: cap(text === 'LOVE' ? 0.055 : 0.106), face: 'ghostCond', color: WHITE,
        maxWidth: maxW, blend: 'difference',
      });
      return;
    }
    if (text === 'MOON' || text === 'FEEL') {
      const isMoon = text === 'MOON';
      drawWord(ctx, text, W * (isMoon ? 0.5 : 0.53), H * (isMoon ? 0.465 : 0.45), {
        cap: cap(isMoon ? 0.219 : 0.25), face: 'ghostCond', color: WHITE,
        maxWidth: W * 1.0, alpha: 0.38,
      });
    }
    // Per-word measured cap/cx/cy (mother bbox).
    const spec: Record<string, [number, number, number]> = {
      TAKE: [0.109, 0.503, 0.486], ME: [0.119, 0.503, 0.484],
      THE: [0.131, 0.503, 0.483], MOON: [0.095, 0.50, 0.487],
      WHERE: [0.092, 0.50, 0.487], WE: [0.09, 0.50, 0.487],
      BOTH: [0.09, 0.50, 0.487], FELL: [0.09, 0.50, 0.487],
      IN: [0.09, 0.50, 0.487], FEEL: [0.114, 0.503, 0.487],
      MY: [0.095, 0.503, 0.487], "MIND'S": [0.095, 0.503, 0.487],
      'AW-': [0.094, 0.503, 0.487], AWAKE: [0.094, 0.50, 0.487], I: [0.104, 0.50, 0.487],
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
    if (text === 'ALIVE') {
      drawWord(ctx, 'ALIVE', cx, H * 0.489, {
        cap: cap(0.315) * (1 + 0.29 * clamp(framesIn / 136)), face: 'didone', color: RED, maxWidth: maxW,
      });
      return;
    }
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
      // Mother: ME until the first tile arrives, then TO.
      drawWord(ctx, frame < tileFrame(slot, variant, COLLAGE.serif.enter[0]!) ? 'ME' : 'TO', cx, H * 0.4875, {
        cap: cap(0.185), face: 'didone', color: WHITE, maxWidth: maxW,
      });
      return;
    }
    if (text === 'LOVE' && slot.kind === 'repeat') {
      const current = serifLoveRun(slot);
      const run = framesIn < (current.lead ?? 0)
        ? serifLoveRun({ ...slot, inBlock: slot.inBlock - 1 }) : current;
      drawWord(ctx, run.shown, cx, cy, {
        cap: cap(0.20), face: run.face, color: RED, maxWidth: W * run.maxW, squeeze: run.squeeze,
      });
      return;
    }
    if (text === 'MOON' || text === 'MOON_WHERE' || text === 'Both') {
      const isBoth = text === 'Both';
      // Mother: MOON leaves two frames before the cut, Where/We stay.
      if (text !== 'MOON_WHERE' || slot.end - frame > 2) {
        drawWord(ctx, isBoth ? 'Both' : 'MOON', cx, cy, {
          cap: cap(isBoth ? 0.265 : 0.19), face: 'didone',
          color: isBoth ? RED : WHITE, maxWidth: maxW,
        });
      }
      if (text !== 'MOON') {
        const flank = { cap: cap(0.053), face: 'serifWide' as Face, color: WHITE, maxWidth: W * 0.3 };
        drawWord(ctx, 'Where', W * 0.326, cy, flank);
        if (isBoth || framesIn >= 10) drawWord(ctx, 'We', W * 0.644, cy, flank);
      }
      return;
    }
    if (text === 'THE' && slot.end - frame <= 1) return; // mother: word leaves one frame early
    if (text === 'Fall' || text === 'Fell') {
      drawWord(ctx, text, cx, cy, {
        cap: cap(0.28), face: 'didone', color: RED, maxWidth: maxW,
      });
      if (framesIn >= 14) {
        drawWord(ctx, 'In', W * 0.38, H * 0.42, {
          cap: cap(0.055), face: 'serifWide', color: WHITE, maxWidth: W * 0.2,
        });
      }
      return;
    }
    if (text === 'SO') {
      // Mother: steady 19f, blink 2on/2off with a 3f off slip,
      // steady tail fading to alpha 0.45 (frames relative to slot).
      const ON = [21, 25, 29, 33, 37, 41, 45, 49, 53, 57, 61];
      const inBlink = framesIn >= 19 && framesIn < 65;
      const on = !inBlink || ON.some(o => framesIn >= o && framesIn < o + 2);
      if (on) {
        const alpha = framesIn >= 65
          ? 1 - 0.55 * clamp((framesIn - 65) / 12) : 1;
        drawWord(ctx, 'SO', cx, cy, {
          cap: cap(0.222), face: 'didone', color: WHITE,
          maxWidth: maxW, alpha, blend: 'difference',
        });
      }
      return;
    }
    const style: Record<string, { color: string; cap: number; face: Face; blend?: GlobalCompositeOperation }> = {
      THE: { color: WHITE, cap: 0.19, face: 'didone' },
      MY: { color: WHITE, cap: 0.214, face: 'didone', blend: 'difference' },
      Minds: { color: WHITE, cap: 0.202, face: 'serifWide', blend: 'difference' },
      "Mind's": { color: WHITE, cap: 0.202, face: 'serifWide', blend: 'difference' },
      AWAKE: { color: WHITE, cap: 0.214, face: 'didone', blend: 'difference' },
      I: { color: WHITE, cap: 0.214, face: 'didone', blend: 'difference' },
      FEEL: { color: WHITE, cap: 0.214, face: 'didone', blend: 'difference' },
    };
    const s = style[text] ?? { color: WHITE, cap: 0.16, face: 'didone' as Face };
    drawWord(ctx, text, cx, cy, {
      cap: cap(s.cap), face: s.face, color: s.color, maxWidth: maxW, blend: s.blend,
    });
    return;
  }

  // lyric (free merged design)
  const cy = H * layout.lyricY;
  if (text === 'TO') {
    drawWord(ctx, 'TO', cx, cy, { cap: cap(0.16), face: 'condensed', color: COND_RED, maxWidth: maxW });
    drawScript(ctx, 'to', layout, variant, 0.100, 0.52, 0.496, framesIn);
    return;
  }
  if (text === 'LOVE' && slot.kind === 'repeat') {
    // Red and white take turns, one change per half beat
    // (5 frames, the pace of the mothers' LOVE runs): red appears, white
    // appears over it, red changes face, white changes face, and so on.
    const faces: Face[] = ['condensed', 'didoneWide', 'scriptYellowtail'];
    const half = BEAT_FRAMES / 2;
    const step = Math.round((slot.start - slot.blockStart) / half) + Math.floor(framesIn / half);
    drawWord(ctx, 'LOVE', cx, cy, {
      cap: cap(0.17), face: faces[Math.floor(step / 2) % faces.length]!, color: RED, maxWidth: maxW,
    });
    // drawScript changes face every 4 frames of its clock.
    if (step > 0) drawScript(ctx, 'love', layout, variant, 0.090, 0.52, 0.496, Math.floor((step - 1) / 2) * 4);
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
    // WHERE and WE wait for the voice: 2.04 and 3.21 beats after MOON.
    const sung = (beat: number) => text === 'BOTH' || framesIn >= beatFrame(beat, variant);
    if (sung(2.04)) drawWord(ctx, 'WHERE', cx - big.width / 2 - W * 0.03 - where.width / 2, cy, {
      cap: flankCap, face: 'condensed', color: WHITE, maxWidth: W * 0.25,
    });
    if (sung(3.21)) drawWord(ctx, 'WE', cx + big.width / 2 + W * 0.03 + we.width / 2, cy, {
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

const COLLAGE = {
  // Main alone, then tiles enter clockwise and leave in the same order,
  // one per frame.
  serif: {
    frames: 85,
    enter: [23, 28, 33, 38, 44, 49, 54, 59],
    leave: [64, 65, 66, 67, 68, 69, 70, 71],
  },
  // Half-beat clockwise entries, hold, then out in reverse every 2 frames.
  rest: {
    frames: 63,
    enter: [0, 7, 12, 17, 22, 27, 32, 37],
    leave: [61, 59, 57, 55, 53, 51, 49, 47],
  },
};
/** Where a frame of the reference collage lands in a shorter or longer slot. */
function tileFrame(slot: Slot, variant: Variant, at: number): number {
  const ratio = (slot.end - slot.start) / (variant === 'serif' ? COLLAGE.serif : COLLAGE.rest).frames;
  // The serif never plays slower than its reference; the others fit the slot.
  return slot.start + Math.ceil(at * (variant === 'serif' ? Math.min(1, ratio) : ratio));
}
type Tile = { cell: number; photo: number; enter: number };
/**
 * Tiles on screen at a frame, each with the frame it entered on. Requests and
 * drawing both read this, so a clip starts when its own tile appears.
 */
function visibleTiles(scene: Scene, slot: Slot, frame: number, variant: Variant): Tile[] {
  const { enter, leave } = variant === 'serif' ? COLLAGE.serif : COLLAGE.rest;
  const photos = tilePhotos(scene, slot);
  return CELLS.flatMap((_, cell) => {
    const from = tileFrame(slot, variant, enter[cell]!);
    const to = tileFrame(slot, variant, leave[cell]!);
    return frame >= from && frame < to ? [{ cell, photo: photos.length ? photos[cell % photos.length]! : slot.photo, enter: from }] : [];
  });
}

function drawCollage(
  ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup,
  layout: Layout, variant: Variant, slot: Slot,
) {
  const { width: W, height: H } = layout;
  const photo = photoAt(scene, slot.photo);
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
  const cellH = gridH / 3;
  // Main shot full-bleed underneath, never shrunk (v1/v3).
  coverPhoto(ctx, get(photo.id, 'L', sampleFor(photo, slot, frame)), photo, 0, 0, W, H, 1);

  // Mother column lines at 0.349/0.681 (not exact thirds).
  const colEdges = variant === 'condensed'
    ? [0, 0.349, 0.681, 1] : [0, 1 / 3, 2 / 3, 1];
  for (const { cell, photo: index, enter } of visibleTiles(scene, slot, frame, variant)) {
    const [c, r] = CELLS[cell]!;
    const tile = photoAt(scene, index);
    const tx = gx + colEdges[c]! * gridW;
    const tw = (colEdges[c + 1]! - colEdges[c]!) * gridW;
    coverPhoto(ctx, get(tile.id, 'L', sampleFor(tile, slot, frame, enter)), tile,
      tx, gy + r * cellH, tw, cellH, 1);
    if (variant !== 'lyric' && frame === enter) {
      // Mother: a tile enters as a one-frame negative.
      ctx.save();
      ctx.globalCompositeOperation = 'difference';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(tx, gy + r * cellH, tw, cellH);
      ctx.restore();
    }
  }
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

  if (slot.kind === 'black') {
    if (text) drawWord(ctx, text, W / 2, H * 0.477, {
      cap: capPx(layout, variant, 0.161), face: 'ghostCond',
      color: '#e60015', maxWidth: W * 0.92,
    });
    return;
  }
  if (slot.kind === 'outro') {
    const zoom = 1; const wordZoomOut = variant === 'condensed' ? 1 + 0.37 * p : 1;
    coverPhoto(ctx, get(photo.id, 'L', sampleFor(photo, slot, frame)), photo, 0, 0, W, H, zoom);
    if (!text) return;
    if (variant === 'serif') {
      // Mother: ALIVE zooms +29% over the outro, cy 0.489, fade to
      // black over the last 28f of the 152f outro.
      const zoomT = clamp(framesIn / Math.min(136, slot.end - slot.start));
      drawWord(ctx, 'ALIVE', W / 2, H * 0.489, {
        cap: capPx(layout, variant, 0.315) * (1 + 0.29 * zoomT),
        face: 'didone', color: RED, maxWidth: W * 0.92,
      });
      const fade = clamp((framesIn - (slot.end - slot.start - 30)) / 28);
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
    ? serifLoveRun(slot) : null;
  const columns = loveRun && serifLoveColumns(slot);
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
  } else if (columns) {
    for (const [x, w, idx] of columns) {
      const colPhoto = photoAt(scene, idx);
      coverPhoto(ctx, get(colPhoto.id, 'L', sampleFor(colPhoto, slot, frame)), colPhoto,
        W * x, 0, W * w, H, 1);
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
  if (variant === 'serif' && text === 'MOON' && framesIn < 2) {
    // Mother: the cut to MOON lands as a two-frame greyscale negative.
    ctx.save();
    ctx.globalCompositeOperation = 'difference';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'saturation';
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }
  if (variant === 'ghost' && !text && slot.end - slot.start < 8) {
    // Instrumental runs of half-beat cuts: the mother inverts the photo
    // inside TO and changes its size on every cut. With nothing sung, a
    // plain window does the same.
    const [scale] = GHOST_TO[slot.inBlock % GHOST_TO.length]!;
    const size = W * Math.min(0.9, 0.34 * scale + 0.12);
    ctx.save();
    ctx.globalCompositeOperation = 'difference';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect((W - size) / 2, H * 0.487 - size / 2, size, size);
    ctx.restore();
  }
  drawLyric(ctx, slot, layout, frame, variant);
}

/** Each reproduction plays the sound of its own reference through its last
 *  frame. The free design has no reference and keeps the soundtrack it had. */
const SOUNDTRACK_BY_VARIANT: Record<Variant, TemplateId> = {
  condensed: 'alive-condensed-wide', lyric: 'alive-lyric', serif: 'alive-serif-wide', ghost: 'alive-ghost',
};

export function makeTemplate(id: TemplateId, layout: Layout, variant: Variant = 'lyric'): Template {
  return {
    id,
    soundtrack: SOUNDTRACK_BY_VARIANT[variant],
    stage: { width: layout.width, height: layout.height },
    frames: (n: number) => {
      const mother = MOTHER_SLOTS_BY_VARIANT[variant];
      if (n <= mother) return MOTHER_FRAMES_BY_VARIANT[variant];
      return extended(variant, n).end;
    },
    durationFor(n: number) {
      return this.frames(n) / FPS;
    },
    assetsAt(frame, scene): AssetReq[] {
      if (!scene.photos.length) return [];
      const slot = slotAt(planFor(scene, variant), frame);
      if (slot.kind === 'black') return [];
      const photo = photoAt(scene, slot.photo);
      const sample = sampleFor(photo, slot, frame);
      const reqs: AssetReq[] = [{ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
      const loveGeo = variant === 'serif' && slot.kind === 'repeat' && slot.text === 'LOVE'
        ? serifLoveRun(slot).geo : undefined;
      const columns = loveGeo ? serifLoveColumns(slot) : null;
      const inset = loveGeo === 'inset' || loveGeo === 'inset2';
      const extra: { photo: number; enter?: number }[] = slot.kind === 'collage'
        ? visibleTiles(scene, slot, frame, variant)
        : columns ? columns.map(([, , index]) => ({ photo: index }))
        : inset ? [{ photo: slot.photo - 1 }] : [];
      for (const { photo: index, enter } of extra) {
        const tile = photoAt(scene, index);
        if (tile.id === photo.id || reqs.some(r => r.id === tile.id)) continue;
        const tileSample = sampleFor(tile, slot, frame, enter);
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
