import { FPS } from '../../../core/timeline';

export type Motion = 'push' | 'run' | 'whip' | 'flash';
export type Shot = Readonly<{
  start: number; end: number; photo: number; track: boolean; motion: Motion; leak: boolean;
}>;
type Look = Partial<Pick<Shot, 'track' | 'motion' | 'leak'>>;

export const NATIVE_FRAMES = 513;
/** Separate clips in the reference. Several of them come back later in the cut. */
export const SLOTS = 28;
const END_CARD = 470;
const END_FRAMES = NATIVE_FRAMES - END_CARD;
const LIMIT = 60 * FPS;

/** Reference frame of each cut, then the clip it shows. `leak` burns out of the shot into the next one. */
const REFERENCE: readonly (readonly [start: number, clip: number, look?: Look])[] = [
  [0, 0, { track: true }], [20, 1, { track: true, leak: true }], [43, 2, { track: true }], [48, 3, { track: true }],
  [53, 4, { track: true }], [57, 5, { track: true }], [63, 6, { track: true, motion: 'run' }],
  [79, 7], [81, 8], [83, 9], [85, 6], [87, 10, { motion: 'flash' }], [89, 0], [91, 11], [95, 12],
  [97, 13, { motion: 'run' }], [137, 14], [173, 9],
  [212, 6, { track: true, motion: 'run' }], [217, 15], [222, 8, { track: true }], [227, 16, { track: true }],
  [232, 17, { track: true }], [238, 18, { track: true }], [245, 19, { track: true }], [253, 20, { track: true }],
  [259, 21, { track: true }], [265, 22, { track: true, motion: 'whip' }], [287, 3, { track: true }],
  [308, 10], [334, 7], [355, 12], [394, 23, { motion: 'run' }], [412, 13, { motion: 'run' }], [416, 21],
  [420, 24], [424, 13, { motion: 'run' }], [429, 25], [436, 17], [454, 26], [END_CARD, 27],
];

const shotOf = (start: number, end: number, photo: number, look: Look = {}): Shot =>
  ({ start, end, photo, track: false, motion: 'push', leak: false, ...look });

export const referenceShots: readonly Shot[] = REFERENCE.map(([start, clip, look], i) =>
  shotOf(start, REFERENCE[i + 1]?.[0] ?? NATIVE_FRAMES, clip, look));

/** 175 BPM, with the phase measured on the reference soundtrack after its splice. */
const BEAT = FPS * 60 / 175;
export const beatFrame = (beat: number) => Math.round(0.1786 * FPS + beat * BEAT);

type Cue = Readonly<{ start: number; fresh: boolean; look?: Look }>;
/** Positive lengths take the next photo. Negative ones flash back to an earlier photo. */
type Bar = readonly (readonly [beats: number, look?: Look])[];
const T: Look = { track: true };
const RUN: Look = { track: true, motion: 'run' };
const WHIP: Look = { track: true, motion: 'whip' };
const A: Bar = [[1, T], [-1, T], [2, RUN]];
const B: Bar = [[-0.5, T], [-0.5, T], [1, T], [2, T]];
const C: Bar = [[4, WHIP]];
const D: Bar = [[1, T], [1, T], [-0.5], [-0.5], [-0.5, { motion: 'flash' }], [-0.5]];
/** The song's quiet bars get long holds, the drop at beat 63 gets fast bars. */
const BRIDGE: readonly Bar[] = [
  [[2, T], [2, RUN]], [[4]], [[4]], [[1, T], [-1, T], [-0.5], [-0.5], [-0.5], [-0.5, { leak: true }]],
  A, B, A, C, A, D, B, C, A, B, A, D, B, C,
  [[4, { leak: true }]],
];
/** The hook returns 128 beats later. The reference skipped 47 frames of the song in the middle of it. */
const REPRISE = 1270;
const REPRISE_SPLICE = 212;
const REPRISE_LATE = 1317;
const REPRISE_END = 436;
/** Reference cuts that take a new photo in the returning hook. The rest flash back. */
const REPRISE_FRESH = new Set([0, 20, 48, 57, 63, 97, 137, 173, 217, 227, 238, 253, 265, 287, 308, 334, 355, 394, 416]);
export const repriseFrame = (frame: number) => frame + (frame < REPRISE_SPLICE ? REPRISE : REPRISE_LATE);

function extensionCues(): Cue[] {
  const cues: Cue[] = [{ start: END_CARD, fresh: true, look: T }];
  let beat = 47;
  for (const bar of BRIDGE) for (const [length, look] of bar) {
    cues.push({ start: beatFrame(beat), fresh: length > 0, look });
    beat += Math.abs(length);
  }
  for (const [start, , look] of REFERENCE) {
    if (start === REPRISE_SPLICE) {
      cues.push({ start: REPRISE + start, fresh: true, look: RUN }, { start: beatFrame(146), fresh: false, look: T });
    }
    if (start < REPRISE_END) cues.push({ start: repriseFrame(start), fresh: REPRISE_FRESH.has(start), look });
  }
  return cues;
}

const CUES = extensionCues();
const LAST_CUE_END = repriseFrame(REPRISE_END);
/** One photo is always kept for the closing card. */
export const CAPACITY = SLOTS + CUES.filter(cue => cue.fresh).length;

export type Plan = Readonly<{ shots: readonly Shot[]; frames: number; used: number }>;

/** An earlier photo, never the one just shown nor the newest, so a flashback never reads as a longer hold. */
function flashback(turn: number, newest: number, previous: number) {
  const photo = (turn * 7 + 3) % newest;
  return photo === previous ? (photo + 1) % newest : photo;
}

/** Adding a photo only moves the closing card. Every earlier cut keeps its frame and its photo. */
export function planFor(count: number): Plan {
  if (count <= SLOTS) return { shots: referenceShots, frames: NATIVE_FRAMES, used: Math.min(count, SLOTS) };
  const used = Math.min(count, CAPACITY);
  const shots = referenceShots.slice(0, -1);
  let newest = SLOTS - 2;
  let end = END_CARD;
  for (let i = 0, turn = 0; i < CUES.length && (used === CAPACITY || newest < used - 2); i++) {
    const { start, fresh, look } = CUES[i]!;
    end = CUES[i + 1]?.start ?? LAST_CUE_END;
    const photo = fresh ? ++newest : flashback(turn++, newest, shots.at(-1)!.photo);
    shots.push(shotOf(start, end, photo, look));
  }
  const frames = used === CAPACITY ? LIMIT : end + END_FRAMES;
  // A shorter cut closes right after its last new photo. Only a full minute plays the final flashbacks.
  shots.push(shotOf(end, frames, used - 1));
  return { shots, frames, used };
}
