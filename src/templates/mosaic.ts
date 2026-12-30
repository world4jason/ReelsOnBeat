import { ease, FPS } from '../core/timeline';
import { type Scene, STAGE, type Template } from './contract';
import { coverPhoto } from './shared/draw';

const TOTAL = 377;
const COLS = 5;
const ROWS = 7;
const { width, height } = STAGE;

// The 35 cells are windows onto full-size images. Rotate the paths into portrait
// without turning the photos. The first sweep unfurls from the middle column.
const unfurl = [
  17, 16, 15, 14, 13, 12, 11,
   4,  5,  6,  7,  8,  9, 10,
   3,  2,  1,  0,  1,  2,  3,
  10,  9,  8,  7,  6,  5,  4,
  11, 12, 13, 14, 15, 16, 17,
];
const spiral = [
  30, 16, 15, 14, 13, 12, 29,
  31, 17,  4,  3,  2, 11, 28,
  32, 18,  5,  0,  1, 10, 27,
  33, 19,  6,  7,  8,  9, 26,
  34, 20, 21, 22, 23, 24, 25,
];
// The outermost turn continues along the lower edge before going up the right side.
const cells = Array.from({ length: COLS * ROWS }, (_, index) => {
  const row = Math.floor(index / ROWS);
  const col = index % ROWS;
  const x = (COLS - 1 - row) * width / COLS;
  const y = (ROWS - 1 - col) * height / ROWS;
  return {
    x, y,
    times: [
      17 + 4 * unfurl[index]!,
      81 + 4 * (row + 6 - col),
      spiral[index] ? 133 + 3 * spiral[index]! : 132,
      [240, 244, 248, 251, 254, 257, 260, 263, 266][col + Math.min(row, 4 - row)]!,
      [266, 270, 273, 277, 281, 285, 289, 293][Math.abs(col - 3) + 4 - row]!,
      295 + 4 * (row + 6 - col),
    ],
  };
});

// A second diagonal follows three steps behind the first, making a narrow
// moving band of a third picture. Small albums omit one or both bands.
const phases = [
  { start: 17, end: 85 }, { start: 81, end: 132 }, { start: 132, end: 235 },
  { start: 240, end: 266 }, { start: 266, end: 293 }, { start: 295, end: 346 },
];

function timeline(count: number) {
  const passes = [1, count >= 7 ? 2 : 1, 1, 1, 1, count >= 8 ? 2 : 1];
  // Divide the longest remaining sweep first. Keep the length and musical cues
  // constant while still giving every extra photo a complete wipe.
  for (let i = 8; i < count; i++) {
    const spans = phases.map(({ start, end }, k) => (end - start) / passes[k]!);
    const longest = spans.indexOf(Math.max(...spans));
    passes[longest]!++;
  }

  const cuts = cells.map(({ times }) => phases.flatMap(({ start, end }, k) => {
    const length = end - start;
    const offset = times[k]! - start;
    const n = passes[k]!;
    if ((k === 1 || k === 5) && n === 2) return [times[k]!, Math.min(end, times[k]! + 12)];
    if (n === 1) return [times[k]!];
    return Array.from({ length: n }, (_, i) => start + Math.round((length * i + offset) / n));
  }));

  const starts = [0, ...cuts[0]!.map((_, i) => Math.min(...cuts.map((times) => times[i]!)))];
  return Array.from({ length: TOTAL }, (_, frame) => {
    const layers = new Map<number, number[]>();
    for (const [cell, changes] of cuts.entries()) {
      const pass = changes.findLastIndex((change) => frame >= change) + 1;
      let mask = layers.get(pass);
      if (!mask) layers.set(pass, (mask = []));
      mask.push(cell);
    }
    return [...layers].map(([pass, mask]) => ({ pass, mask, start: starts[pass]! }));
  });
}

const timelines = new Map<number, ReturnType<typeof timeline>>();
function layersAt(frame: number, scene: Scene) {
  const n = scene.photos.length;
  let frames = timelines.get(n);
  if (!frames) timelines.set(n, (frames = timeline(n)));
  return frames[frame]!.map(({ pass, mask, start }) => {
    const photo = scene.photos[pass % n]!;
    // The final sweep returns to the first clip one frame before its opening.
    const age = pass === n ? frame - TOTAL : frame - start;
    const sample = photo.samples ? ((age % photo.samples) + photo.samples) % photo.samples : undefined;
    return { photo, mask, sample };
  });
}

export const mosaic: Template = {
  id: 'mosaic',
  soundtrack: 'mosaic',
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  assetsAt: (frame, scene) => layersAt(frame, scene).map(({ photo, sample }) => ({ id: photo.id, tier: 'L', sample })),
  draw(ctx, frame, scene, assets) {
    const { option = 0, amount = 2 } = scene.adjustment ?? {};
    for (const [layer, { photo, mask, sample }] of layersAt(frame, scene).entries()) {
      ctx.save();
      if (layer) {
        ctx.beginPath();
        for (const index of mask) {
          const { x, y } = cells[index]!;
          ctx.rect(option === 1 ? width - x - width / COLS : x,
            option === 2 ? height - y - height / ROWS : y, width / COLS, height / ROWS);
        }
        ctx.clip();
      }
      coverPhoto(ctx, assets(photo.id, 'L', sample), photo, 0, 0, width, height);
      ctx.restore();
    }
    const opacity = ease.smooth(frame / 14) * ease.smooth((TOTAL - 1 - frame) / 17);
    ctx.strokeStyle = `rgba(0,0,0,${0.61 * opacity})`;
    if (amount === 0) return;
    ctx.lineWidth = amount * 1.3;
    ctx.beginPath();
    for (let i = 1; i < COLS; i++) {
      ctx.moveTo(width * i / COLS, 0);
      ctx.lineTo(width * i / COLS, height);
    }
    for (let i = 1; i < ROWS; i++) {
      ctx.moveTo(0, height * i / ROWS);
      ctx.lineTo(width, height * i / ROWS);
    }
    ctx.stroke();
  },
};
