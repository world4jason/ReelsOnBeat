import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type Template } from '../contract';
import { sampleAtVideoFrame } from '../shared/video-timing';
import { clamp, photo } from './collage-utils';

const W = 720, H = 1280;
const TOTAL = 569;
const LIMIT = 1800;
type Rect = readonly [x: number, y: number, w: number, h: number];
type Cue = Readonly<{ start: number; end: number; rect: Rect; fadeIn?: boolean; fadeOut?: boolean; push?: boolean }>;

// Everything below is measured from the 569-frame reference.
// A still of the finished grid flashes before the reveal, frozen at this frame.
export const FLASH_END = 7, FLASH_STILL = 142;
const GRID_END = 147;
const COLUMNS = [4, 244, 484], ROWS = [8, 434, 861];
const cell = (start: number, col: number, row: number): Cue =>
  ({ start, end: GRID_END, rect: [COLUMNS[col]!, ROWS[row]!, 232, 410] });
const GRID: readonly Cue[] = [
  cell(7, 2, 1), cell(18, 1, 2), cell(33, 1, 1), cell(50, 0, 1), cell(66, 0, 2),
  cell(82, 0, 0), cell(96, 2, 2), cell(115, 2, 0), cell(130, 1, 0),
];

const FULL: Rect = [0, 0, W, H];
// One pass of the story after the grid, listed back to front.
const STORY: readonly Cue[] = [
  // The first shot stays underneath while halves and insets come and go.
  { start: 147, end: 291, rect: FULL },
  { start: 162, end: 275, rect: [0, 0, W, 638] },
  { start: 178, end: 259, rect: [0, 638, W, 642] },
  { start: 194, end: 243, rect: [106, 74, 520, 519] },
  { start: 210, end: 227, rect: [105, 679, 510, 509] },
  // Six prints pile up over a full-screen background.
  { start: 291, end: 347, rect: FULL },
  { start: 299, end: 347, rect: [12, 21, 428, 569] },
  { start: 307, end: 347, rect: [364, 61, 344, 458] },
  { start: 315, end: 347, rect: [56, 366, 411, 548] },
  { start: 323, end: 347, rect: [290, 469, 394, 524] },
  { start: 331, end: 347, rect: [18, 661, 436, 582] },
  { start: 339, end: 347, rect: [351, 727, 353, 471] },
  { start: 347, end: 387, rect: FULL, fadeIn: true, fadeOut: true, push: true },
  { start: 387, end: 453, rect: FULL, push: true },
  { start: 453, end: 518, rect: FULL, fadeIn: true, push: true },
];
const CLOSING_START = 518;
const CLOSING_FRAMES = TOTAL - CLOSING_START;
const SLOTS = GRID.length + STORY.length + 1;

// Extra photos replay the story's layouts with new pictures. A pass is 23
// beats at 111.9 BPM, so later passes start on the beat without drifting.
const PASS = 23 * 30 * 60 / 111.9;
const LATE_START = 19 * 30;
const rawPassStart = (pass: number) => pass === 1 ? CLOSING_START : GRID_END + Math.round(pass * PASS);
const LATE_PASS_STARTS: Readonly<Record<number, number>> = { 2: 886, 3: 1256, 4: 1626 };
const passBoundary = (pass: number) => LATE_PASS_STARTS[pass] ?? rawPassStart(pass);
// Story cuts measured against the numbered reference soundtrack. The pile
// retains its fast original cadence except for the specifically heard 34s run.
const LATE_CUE_STARTS: Readonly<Record<number, Readonly<Record<number, number>>>> = {
  1: { 4: 582, 5: 661, 6: 670, 12: 726, 13: 763, 14: 818 },
  2: {
    0: 886, 1: 897, 2: 925, 3: 941, 4: 951,
    5: 1033, 6: 1039, 7: 1047, 8: 1059, 9: 1071, 10: 1079, 11: 1087,
    12: 1095, 13: 1128, 14: 1192,
  },
  3: { 0: 1256, 1: 1272, 2: 1289, 3: 1304, 4: 1321, 12: 1465, 13: 1495, 14: 1562 },
  4: { 0: 1626, 1: 1642, 2: 1658, 3: 1674, 4: 1690 },
};
const storyCueStart = (pass: number, slot: number) => {
  const raw = rawPassStart(pass) + STORY[slot]!.start - GRID_END;
  return LATE_CUE_STARTS[pass]?.[slot] ?? raw;
};
const storyCueEnd = (pass: number, slot: number, start: number) => {
  // Keep each layout phase connected when its next cut moves to a measured hit.
  if (slot === 0) return storyCueStart(pass, 5);
  if (slot >= 5 && slot <= 11) return storyCueStart(pass, 12);
  if (slot === 12) return storyCueStart(pass, 13);
  if (slot === 13) return storyCueStart(pass, 14);
  if (slot === 14) return passBoundary(pass + 1);
  const rawStart = rawPassStart(pass) + STORY[slot]!.start - GRID_END;
  return STORY[slot]!.end + rawPassStart(pass) - GRID_END + start - rawStart;
};
/** First frame of the story item at `index`, counted across passes. */
const storyStart = (index: number) =>
  storyCueStart(Math.floor(index / STORY.length), index % STORY.length);

function capacity() {
  let story = STORY.length;
  while (storyStart(story + 1) + CLOSING_FRAMES <= LIMIT) story++;
  return GRID.length + story + 1;
}
const CAPACITY = capacity();

/** Where the closing photo starts, and where the cut ends. */
function ending(count: number) {
  if (count <= SLOTS) return { used: SLOTS, start: CLOSING_START, total: TOTAL };
  const used = Math.min(count, CAPACITY);
  const start = storyStart(used - GRID.length - 1);
  // A full cut holds its last photo so the fade meets the end of the song.
  return { used, start, total: used === CAPACITY ? LIMIT : start + CLOSING_FRAMES };
}

type Layer = Cue & { index: number; still?: number };

/** Every visible layer from back to front, shared by asset requests and drawing. */
function layersAt(frame: number, count: number): Layer[] {
  if (frame < FLASH_END) {
    return GRID.slice(0, count).map((cue, index) => ({ ...cue, index, still: FLASH_STILL }));
  }
  const { used, start, total } = ending(count);
  if (frame < GRID_END) return GRID.flatMap((cue, index) => frame >= cue.start ? [{ ...cue, index }] : []);
  if (frame >= start) return [{ start, end: total, rect: FULL, push: true, fadeOut: true, index: used - 1 }];
  let pass = 0;
  while (frame >= passBoundary(pass + 1)) pass++;
  return STORY.flatMap((cue, slot) => {
    const index = GRID.length + pass * STORY.length + slot;
    const start = storyCueStart(pass, slot);
    const end = storyCueEnd(pass, slot, start);
    return index < used - 1 && frame >= start && frame < end
      ? [{ ...cue, start, end, index }] : [];
  });
}

function opacity(layer: Layer, frame: number, count: number) {
  const closing = layer.index === ending(count).used - 1;
  if (closing) return (1 - clamp((frame - (layer.end - CLOSING_FRAMES)) / (CLOSING_FRAMES - 1))) ** 1.25;
  const lateCut = layer.start >= LATE_START;
  const fadeIn = layer.fadeIn && !lateCut ? clamp((frame - layer.start + 0.5) / 15.5) : 1;
  const fadeOut = layer.fadeOut && !lateCut ? clamp((layer.end - frame - 0.5) / 15.5) : 1;
  return Math.min(fadeIn, fadeOut);
}

const itemAt = (scene: Scene, layer: Layer) => scene.photos[layer.index % scene.photos.length]!;
const sampleFor = (scene: Scene, layer: Layer, frame: number) =>
  sampleAtVideoFrame(itemAt(scene, layer), (layer.still ?? frame) - layer.start);

function drawLayer(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup, layer: Layer) {
  const item = itemAt(scene, layer);
  const [x, y, w, h] = layer.rect;
  photo(ctx, get(item.id, 'L', sampleFor(scene, layer, frame)), item, x, y, w, h, {
    zoom: layer.push ? 1 + 0.05 * clamp((frame - layer.start) / (layer.end - layer.start)) : 1,
    alpha: opacity(layer, frame, scene.photos.length),
  });
}

export const template: Template = {
  id: 'dtmf-grid', soundtrack: 'dtmf-grid', stage: { width: W, height: H },
  frames: count => ending(count).total,
  durationFor: count => ending(count).total / 30,
  // An unfinished draft stops where the first missing photo would appear.
  partialFrames: count => count <= 0 || count >= SLOTS ? undefined
    : count < GRID.length ? GRID[count]!.start
      : count < SLOTS - 1 ? STORY[count - GRID.length]!.start : CLOSING_START,
  assetsAt(frame, scene): AssetReq[] {
    return layersAt(frame, scene.photos.length).map(layer => {
      const sample = sampleFor(scene, layer, frame);
      return { id: itemAt(scene, layer).id, tier: 'L', ...(sample === undefined ? {} : { sample }) };
    });
  },
  draw(ctx, frame, scene, get) {
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    for (const layer of layersAt(frame, scene.photos.length)) drawLayer(ctx, frame, scene, get, layer);
  },
};
