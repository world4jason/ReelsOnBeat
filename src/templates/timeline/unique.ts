import reference from './reference-shots.json' with { type: 'json' };

// Keep a shot's identity while it stays on screen, including mirrored strips
// and the contact sheet. A return after a cut always gets a fresh photo.
function numberEntrances() {
  const sheet: Record<number, number[]> = {};
  let active = new Map<number, number>(),
    count = 0;
  for (const [at, slots] of Object.entries(reference)) {
    const f = Number(at);
    if (f === 323) continue; // Entirely black through frame 325.
    const visible = new Map<number, number>();
    sheet[f] = slots.map((id) => {
      const index = visible.get(id) ?? active.get(id) ?? ++count;
      visible.set(id, index);
      return index;
    });
    active = visible;
  }
  return { sheet, count };
}
const full = numberEntrances();
export const shortRollLimit = 58;

// Anchor the montage to the original downbeats. A shot owns one contiguous
// range in the input, so neither an early cut nor a seek can recycle a photo.
const beats = [
  124, 152, 205, 241, 287, 312, 337, 351, 379, 418, 457, 486, 525, 553, 596, 628, 660, 699, 741, 770, 802, 841, 870,
];
const splits = [124, 241, 351, 287, 457, 124, 241, 351, 741, 553, 841, 596, 418, 152, 699, 770];

export function uniqueCuts(count: number) {
  if (count === full.count) return full.sheet;
  const cuts: Record<number, number[]> = {};
  const grid = [...beats];
  // For intermediate rolls, restore cuts from the original edit in the
  // longest gaps first. Leave at most three independent photos per cut.
  if (count > shortRollLimit) {
    const candidates = Object.keys(full.sheet)
      .map(Number)
      .filter((f) => !grid.includes(f))
      .map((f) => ({ f, gap: Math.min(905 - f, ...grid.map((at) => Math.abs(at - f))) }));
    while (grid.length < Math.ceil(count * 0.7)) {
      const next = candidates.reduce((best, c) => (c.gap > best.gap ? c : best));
      grid.push(next.f);
      for (const c of candidates) c.gap = Math.min(c.gap, Math.abs(c.f - next.f));
    }
    grid.sort((a, b) => a - b);
  }
  // Thin the beat grid for short rolls. Take the closest available downbeat
  // to each equally spaced target, leaving one beat per remaining picture.
  const groups = Math.min(count, grid.length);
  const sizes = new Map<number, number>();
  let next = 0;
  for (let i = 0; i < groups; i++) {
    const target = 124 + ((905 - 124) * i) / groups;
    while (next < grid.length - (groups - i) && Math.abs(grid[next + 1] - target) < Math.abs(grid[next] - target)) next++;
    sizes.set(grid[next++], 1);
  }
  // Additional pictures enter side-by-side, never as copies of one tile.
  let remaining = count - groups;
  for (const beat of [...splits, ...grid, ...grid]) {
    if (!remaining) break;
    const size = sizes.get(beat)!;
    if (size < 3) {
      sizes.set(beat, size + 1);
      remaining--;
    }
  }
  let id = 1;
  for (const [beat, size] of sizes) cuts[beat] = Array.from({ length: size }, () => id++);
  return cuts;
}
