import type { ScenePhoto } from '../contract';
import { videoDurationFrames } from '../shared/video-timing';
import { COLLAGE_SLOTS, MAIN_START } from './photo-dump-opening';

export const TOTAL = 1890;

// All boundaries are exclusive at the end. The variable-rate source has 1878
// frames. These are presentation times sampled at 30 fps, not decoder indices.
// Keep the small offsets from the 108 BPM grid, including the last long hold.
type Box = readonly [number, number, number, number];
type Cell = { start: number; end: number; box: Box; fade: number; dissolve?: boolean; path?: Path };
type Path = readonly (readonly [frame: number, top: number])[];
const full: Box = [0, 0, 720, 1280];
const cell = (start: number, end: number, box: Box, fade = 0): Cell => ({ start, end, box, fade });
const windowAt = (start: number, end: number, width: number, height: number, fade = 16) =>
  cell(start, end, [(720 - width) / 2, (1280 - height) / 2, width, height], fade);
// Fades over the previous picture. Every other fade rises from black.
const dissolve = (next: Cell): Cell => ({ ...next, dissolve: true });

function sequence(cues: readonly number[], end: number) {
  return cues.map((start, i) => cell(start, cues[i + 1] ?? end, full));
}

function grid(size: number, end: number, entries: readonly [number, number, number][]) {
  const w = 720 / size, h = 1280 / size;
  return entries.map(([start, col, row]) => cell(start, end, [col * w, row * h, w, h], 15));
}

// Each rounded card has its own path. The upper card is taller, the gaps
// change as the reel slows, and the last three settle on different frames.
function film(start: number, end: number, path: Path, height = 382, fade = 16): Cell {
  return { ...cell(start, end, [43, path[0]![1], 634, height], fade), path };
}

export function topAt(path: Path, frame: number) {
  for (let i = 1; i < path.length; i++) {
    const [to, y] = path[i]!;
    if (frame > to) continue;
    const [from, x] = path[i - 1]!;
    return x + (y - x) * Math.max(0, (frame - from) / (to - from));
  }
  return path[path.length - 1]![1];
}

// Array order is the user's media order. Overlapping cells paint back to front.
export const storyboard = [
  cell(MAIN_START, 270, [0, 0, 720, 410]),
  cell(204, 253, [0, 394, 720, 493]),
  cell(220, 286, [0, 887, 720, 393]),
  cell(253, 286, [0, 386, 720, 507]),
  cell(270, 286, [0, 0, 720, 386]),

  windowAt(286, 319, 330, 588, 17),
  dissolve(windowAt(303, 335, 337, 599)),
  dissolve(windowAt(320, 351, 461, 819)),
  dissolve(windowAt(335, 369, 567, 1008, 17)),
  dissolve(cell(353, 387, full, 16)),

  ...sequence([387, 403, 420, 438, 454, 473, 489, 504, 520, 537], 555),
  grid(2, 620, [[555, 0, 0], [571, 1, 1], [587, 1, 0], [604, 0, 1]]),
  ...sequence([620, 637, 653, 670], 687),
  grid(3, 803, [[687, 1, 1], [703, 0, 0], [720, 2, 2], [737, 0, 1], [753, 2, 1],
    [770, 2, 0], [770, 0, 2], [787, 1, 0], [787, 1, 2]]),
  ...sequence([803, 820, 837, 855, 871, 886, 903, 921], 936),

  cell(936, 1019, [0, 0, 720, 407]),
  cell(953, 1003, [0, 400, 720, 480]),
  cell(970, 987, [0, 880, 720, 400]),
  cell(987, 1037, [0, 873, 720, 407]),
  cell(1003, 1036, [0, 393, 720, 480]),
  cell(1019, 1036, [0, 0, 720, 393]),
  // The lower strip survives the cut by one frame.
  ...sequence([1036, 1054, 1069, 1087, 1103, 1120, 1137, 1154, 1170, 1187,
    1203, 1219, 1236, 1253, 1269, 1287, 1303, 1320, 1336, 1354], 1378),

  film(1378, 1844, [[1471, 881], [1590, 436], [1720, 5], [1844, -383]]),
  film(1404, 1710, [[1471, 449], [1590, 3], [1710, -382]]),
  film(1429, 1581, [[1471, 4], [1581, -409]], 408),
  film(1481, TOTAL, [[1481, 1279], [1590, 869], [1720, 454], [1857, 16]], 382, 0),
  film(1599, TOTAL, [[1599, 1278], [1720, 885], [1857, 449]], 382, 0),
  film(1733, TOTAL, [[1733, 1278], [1856, 881]], 382, 0),
].flat();

/** Opacity after `elapsed` frames. A rise from black starts slower than a dissolve. */
export function opacityAt({ fade, dissolve }: Cell, elapsed: number) {
  const t = fade ? Math.min(1, (elapsed + 1) / fade) : 1;
  return dissolve ? t * (.55 + .45 * t * (3 - 2 * t)) : t ** 1.4;
}

export const CAPACITY = COLLAGE_SLOTS + storyboard.length;

export function planPhotoDump(photos: readonly ScenePhoto[]) {
  const used = Math.min(photos.length, CAPACITY);
  const clipped = photos.length > used || storyboard.some(({ start, end }, index) => {
    const photo = photos[(COLLAGE_SLOTS + index) % Math.max(1, used)];
    return photo && videoDurationFrames(photo) > end - start;
  });
  return { cells: storyboard, total: TOTAL, used, clipped };
}
