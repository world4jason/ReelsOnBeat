import type { ScenePhoto } from '../contract';
import { full, type Box } from '../shared/beat-panels';
import { videoDurationFrames } from '../shared/video-timing';

export const TOTAL = 1800;
export const COLLAGE_SLOTS = 12;
/** First strip: frame 186 of the reference on the 60-second soundtrack. */
export const MAIN_START = 184;
/** Every later reference cut sits on this grid. The storyboard is 102.2 beats long. */
const STORY_BEATS = 102.2;
const BEAT_FRAMES = (TOTAL - MAIN_START) / STORY_BEATS;
const FADE = .8;

/** Beats count from the start of the block. A cell without `until` stays to the end. */
export type Cell = { beat: number; box: Box; fade?: number; until?: number };
export type Block = { kind: 'cut' | 'strips' | 'grid' | 'film'; beats: number; cells: readonly Cell[] };

const centered = (scale: number): Box => [(1 - scale) / 2, (1 - scale) / 2, scale, scale];
const [top, middle, bottom]: Box[] = [[0, 0, 1, 394 / 1280], [0, 394 / 1280, 1, 492 / 1280], [0, 886 / 1280, 1, 394 / 1280]];
const cut: Block = { kind: 'cut', beats: 1, cells: [{ beat: 0, box: full }] };
const cuts = (count: number) => Array.from({ length: count }, () => cut);
const grid = (columns: number, beats: number, order: readonly (readonly [beat: number, column: number, row: number])[]): Block => ({
  kind: 'grid', beats,
  cells: order.map(([beat, column, row]) => ({
    beat, fade: FADE, box: [column / columns, row / columns, 1 / columns, 1 / columns],
  })),
});

/** The reference after its opening collage, in order. */
export const storyboard: readonly Block[] = [
  { kind: 'strips', beats: 6, cells: [
    { beat: 0, box: top!, until: 5 }, { beat: 1, box: middle!, until: 4 }, { beat: 2, box: bottom! },
    { beat: 4, box: middle! }, { beat: 5, box: top! },
  ] },
  // Centred shots grow to full frame. Each stays under the next one's fade.
  { kind: 'grid', beats: 6, cells: [.467, .467, .64, .787, 1].map((scale, beat, scales) => ({
    beat, box: centered(scale), fade: FADE, ...(beat + 1 < scales.length ? { until: beat + 1 + FADE } : {}),
  })) },
  ...cuts(10),
  grid(2, 4, [[0, 0, 0], [1, 1, 1], [2, 1, 0], [3, 0, 1]]),
  ...cuts(4),
  // Nine cells: centre first, then the last four arrive in pairs.
  grid(3, 7, [[0, 1, 1], [1, 0, 0], [2, 2, 2], [3, 0, 1], [4, 2, 1], [5, 2, 0], [5, 0, 2], [6, 1, 0], [6, 1, 2]]),
  ...cuts(8),
  { kind: 'strips', beats: 6, cells: [
    { beat: 0, box: top!, until: 5 }, { beat: 1, box: middle!, until: 4 }, { beat: 2, box: bottom!, until: 3 },
    { beat: 3, box: bottom! }, { beat: 4, box: middle! }, { beat: 5, box: top! },
  ] },
  ...cuts(19), { ...cut, beats: 1.5 },
  // The closing film strip fills upwards, then rolls three more cards into view.
  { kind: 'film', beats: 30.7, cells: [[0, 2], [1.5, 1], [3, 0], [5.6, 3], [5.6, 4], [5.6, 5]].map(([beat, row]) => ({
    beat: beat!, fade: row! < 3 ? FADE : 0, box: [43 / 720, (17 + 432 * row!) / 1280, 634 / 720, 382 / 1280],
  })) },
];

/** How far the film strip has moved, as a share of the stage height. */
export function filmScroll(beat: number) {
  const progress = Math.max(0, Math.min(1, (beat - 5.6) / 23.1));
  return 432 * 3 / 1280 * (1 - (1 - progress) ** 1.12);
}

const storySlots = storyboard.reduce((sum, block) => sum + block.cells.length, 0);
export const CAPACITY = COLLAGE_SLOTS + storySlots;

export type Placed = Block & { first: number; start: number; end: number };
export type Plan = { blocks: Placed[]; total: number; used: number; clipped: boolean };

function place(blocks: readonly (Block & { first: number })[], extraBeats: readonly number[]): Placed[] {
  let beat = 0;
  return blocks.map((block, index) => {
    const start = MAIN_START + Math.round(beat * BEAT_FRAMES);
    beat += block.beats + (extraBeats[index] ?? 0);
    return { ...block, start, end: MAIN_START + Math.round(beat * BEAT_FRAMES) };
  });
}

/** Share whole beats in proportion to the weights, without losing the remainder. */
function spread(beats: number, weights: readonly number[]): number[] {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let passed = 0;
  return weights.map(weight => {
    const before = Math.floor(total ? beats * passed / total : 0);
    passed += weight;
    return Math.floor(total ? beats * passed / total : 0) - before;
  });
}

export const beatIn = (block: Placed, frame: number) => (frame - block.start) / BEAT_FRAMES;
export const cellStart = (block: Placed, cell: Cell) => block.start + Math.round(cell.beat * BEAT_FRAMES);

/** The complete storyboard. The original-length cut repeats photos when there are too few. */
export const fullPlan: Plan = (() => {
  let first = COLLAGE_SLOTS;
  const blocks = place(storyboard.map(block => {
    const slot = first;
    first += block.cells.length;
    return { ...block, first: slot };
  }), []);
  return { blocks, total: TOTAL, used: CAPACITY, clipped: false };
})();

/**
 * Follow the storyboard as far as the media reaches. A layout that cannot be
 * filled becomes full-screen cuts. Short sets show the collage photos again,
 * full sets give every position its own item.
 */
export function planPhotoDump(photos: readonly ScenePhoto[]): Plan {
  const used = Math.min(photos.length, CAPACITY);
  let next = Math.max(0, used - storySlots);
  const blocks: (Block & { first: number })[] = [];
  for (const block of storyboard) {
    if (next + block.cells.length > used) break;
    blocks.push({ ...block, first: next });
    next += block.cells.length;
  }
  while (next < used) blocks.push({ ...cut, first: next++ });

  // Six items run 15 seconds. Small sets hold each layout longer, less so as items are added.
  const beats = blocks.reduce((sum, block) => sum + block.beats, 0);
  const holds = spread(Math.max(0, 17 + Math.ceil((used - 6) / 2) - Math.floor(beats)), blocks.map(() => 1));
  // Unused time goes to clips in whole beats, so later cuts stay on the music.
  const wanted = place(blocks, holds).map(block => Math.max(0, ...block.cells.map((cell, index) =>
    cell.until === undefined
      ? Math.ceil((videoDurationFrames(photos[block.first + index]!) - (block.end - cellStart(block, cell))) / BEAT_FRAMES)
      : 0)));
  const spare = Math.floor(STORY_BEATS - beats + 1e-6) - holds.reduce((sum, hold) => sum + hold, 0);
  const extra = spread(Math.min(spare, wanted.reduce((sum, value) => sum + value, 0)), wanted);
  const placed = place(blocks, holds.map((hold, index) => hold + extra[index]!));
  const clipped = photos.length > used || placed.some(block => block.cells.some((cell, index) => {
    const end = cell.until === undefined ? block.end : block.start + cell.until * BEAT_FRAMES;
    return videoDurationFrames(photos[block.first + index]!) > Math.ceil(end) - cellStart(block, cell);
  }));
  return { blocks: placed, total: placed.at(-1)?.end ?? MAIN_START, used, clipped };
}
