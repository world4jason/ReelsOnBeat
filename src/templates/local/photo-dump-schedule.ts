import type { ScenePhoto } from '../contract';
import { full, type Box } from '../shared/beat-panels';
import { videoDurationFrames } from '../shared/video-timing';

export const TOTAL = 1890;
export const COLLAGE_SLOTS = 12;
/** First strip: frame 186 of the reference, kept at the same frame here. */
export const MAIN_START = 186;
/**
 * Every later reference cut sits on this grid: 108 BPM, one beat every
 * 50/3 frames. The template keeps the reference's own 63-second length so
 * cuts land on the soundtrack's beats instead of drifting against a
 * time-stretched 60-second version.
 */
const BEAT_FRAMES = 50 / 3;
/** Reference fades run 15–17 frames, about one beat. */
const FADE = 1;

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
  // Centred shots grow to full frame. The first fades in slowly from black;
  // each stays under the next one's fade.
  { kind: 'grid', beats: 6, cells: [.467, .467, .64, .787, 1].map((scale, beat, scales) => {
    const fade = beat === 0 ? 2 : FADE;
    const nextFade = beat + 1 < scales.length ? FADE : 0;
    return {
      beat, box: centered(scale), fade,
      ...(beat + 1 < scales.length ? { until: beat + 1 + nextFade } : {}),
    };
  }) },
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
    beat: beat!, fade: row! < 3 ? FADE : 0, box: [43 / 720, (17 + 432 * row!) / 1280, 634 / 720, 382 / 1280] as Box,
  })) },
];

/**
 * How far the film strip has moved, as a share of the stage height.
 * The reference rolls at a near-constant speed with a short ease-out at the
 * end, not a strong ease-out curve.
 */
export function filmScroll(beat: number) {
  const progress = Math.max(0, Math.min(1, (beat - 5.6) / 23.1));
  const eased = progress + .05 * progress * (1 - progress);
  const tail = progress > .96
    ? eased + (1 - eased) * ((progress - .96) / .04) ** 2 * .5
    : eased;
  return 432 * 3 / 1280 * Math.min(1, tail);
}

const storySlots = storyboard.reduce((sum, block) => sum + block.cells.length, 0);
export const CAPACITY = COLLAGE_SLOTS + storySlots;

export type Placed = Block & { first: number; start: number; end: number };
export type Plan = { blocks: Placed[]; total: number; used: number; clipped: boolean };

function place(): Placed[] {
  let beat = 0;
  let first = COLLAGE_SLOTS;
  return storyboard.map(block => {
    const start = MAIN_START + Math.round(beat * BEAT_FRAMES);
    beat += block.beats;
    const placed = { ...block, first, start, end: MAIN_START + Math.round(beat * BEAT_FRAMES) };
    first += block.cells.length;
    return placed;
  });
}

export const beatIn = (block: Placed, frame: number) => (frame - block.start) / BEAT_FRAMES;
export const cellStart = (block: Placed, cell: Cell) => block.start + Math.round(cell.beat * BEAT_FRAMES);

/** The complete storyboard, one slot per reference position. */
export const fullPlan: Plan = { blocks: place(), total: TOTAL, used: CAPACITY, clipped: false };

/**
 * The storyboard always runs in full, including the closing film strip.
 * With fewer items than slots the set loops back to the start instead of
 * dropping whole layouts; with more, only the first CAPACITY items appear.
 * Clips are cut on the beat like the reference — a long clip never stretches
 * its slot or pushes later blocks out.
 */
export function planPhotoDump(photos: readonly ScenePhoto[]): Plan {
  const used = Math.min(photos.length, CAPACITY);
  const blocks = place();
  const clipped = photos.length > used || blocks.some(block => block.cells.some((cell, index) => {
    const photo = photos[(block.first + index) % Math.max(1, used)];
    if (!photo) return false;
    const end = cell.until === undefined ? block.end : block.start + cell.until * BEAT_FRAMES;
    return videoDurationFrames(photo) > Math.ceil(end) - cellStart(block, cell);
  }));
  return { blocks, total: TOTAL, used, clipped };
}
