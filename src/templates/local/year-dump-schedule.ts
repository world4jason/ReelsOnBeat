import { FPS } from '../../core/timeline';
import type { ScenePhoto } from '../contract';
import { videoDurationFrames, videoDurationSeconds } from '../shared/video-timing';
import {
  bottomMerge, centerExpand, centerStack, clockwiseMerge, diagonal, diagonalMerge,
  panelSchedule, revealLeft, split,
} from '../shared/beat-panels';

export const SOURCE_FRAMES = 1911;
export const FIRST_BEAT_FRAME = Math.round(5.95 * FPS);
// Half-frame ties round toward the previous frame. Beat 50 therefore cuts on frame 933.
const frameAt = (beat: number) => FIRST_BEAT_FRAME + Math.ceil(beat * .503 * FPS - .5);

// Hold the four new photos for two beats before the diagonal reveal.
// Four beats here plus six for centerExpand keep the ten original slots in time.
const heldDiagonal = {
  ...diagonalMerge,
  steps: 4,
  layers: (step: number, progress: number) => diagonalMerge.layers(Math.max(0, step - 1), progress),
};

const closingStack = diagonal();
const closingSplit = split('top');

const cues = [
  [6, 8, clockwiseMerge],
  [18, 3, diagonal()],
  [26, 3, diagonal(true)],
  [30, 3, diagonalMerge],
  [37, 6, bottomMerge],
  [44, 6, centerExpand],
  [54, 2, split('top')],
  [58, 2, revealLeft],
  [61, 3, centerStack],
  [77, 4, heldDiagonal], // 96–100
  [86, 3, closingStack],   // 106–108
  [94, 6, centerExpand], // 114–118
  [105, 2, closingSplit], // 124–125
] as const;

// Gaps are consecutive full-screen shots between the authored beat patterns.
// Pattern windows store their media-slot range so incomplete effects can fall
// back to whole-screen shots for the duration of that window.
const cadence = panelSchedule(cues, frameAt, SOURCE_FRAMES);
export const schedule = cadence;

export type YearDumpItem = { index: number; start: number };
export type YearDumpPlan = {
  items: YearDumpItem[];
  total: number;
  used: number;
  clipped: boolean;
  singles: Map<number, number>;
};

// Panels entering on the same frame share a single motion interval.
export function nextDistinctSlot(slot: number) {
  const frame = schedule.slots[slot]!;
  for (let next = slot + 1; next < schedule.slots.length; next++) {
    if (schedule.slots[next]! > frame) return schedule.slots[next]!;
  }
  return SOURCE_FRAMES;
}

// Every authored panel group reserves its inputs so a long clip cannot consume
// a later cell and make a fixed pattern reuse the same input twice.
const panelGroups = schedule.groups;

/**
 * The opening cuts have already used up to 22 inputs. The main schedule starts
 * after those positions so it never restarts on the opening montage.
 */
export function planYearDump(photos: readonly ScenePhoto[]): YearDumpPlan {
  const sourceCount = Math.min(photos.length, schedule.slots.length);
  const introUsed = Math.min(22, sourceCount);
  const items: YearDumpItem[] = [];
  const singles = new Map<number, number>();
  if (sourceCount <= 22) {
    return { items, total: FIRST_BEAT_FRAME, used: introUsed, clipped: false, singles };
  }

  let slot = 0;
  let scheduled = 0;
  let total = FIRST_BEAT_FRAME;
  let clipped = false;
  const newMainCount = sourceCount - 22;
  const mainSlotCount = sourceCount === schedule.slots.length ? schedule.slots.length : newMainCount;
  const usedIndexes = new Set<number>(Array.from({ length: introUsed }, (_, index) => index));
  while (slot < schedule.slots.length && scheduled < mainSlotCount) {
    const index = scheduled < newMainCount ? 22 + scheduled : scheduled - newMainCount;
    const photo = photos[index]!;
    const start = schedule.slots[slot]!;
    if (start >= SOURCE_FRAMES) break;
    const seconds = photo.samples ? videoDurationSeconds(photo) : 0;
    let end = seconds > 0 ? start + videoDurationFrames(photo) : start;
    if (seconds > 0 && index + 1 < photos.length) {
      // Let the clip play for the lifetime of its panel, without reserving
      // later cells. A preceding clip can still play underneath the grid.
      const panel = panelGroups.find(group => slot < group.first + group.count);
      if (panel) end = slot < panel.first ? Math.min(end, panel.start) : start;
    }
    scheduled++;
    usedIndexes.add(index);

    if (end > start) {
      if (end > SOURCE_FRAMES) clipped = true;
      while (slot < schedule.slots.length && schedule.slots[slot]! < end) {
        items[slot] = { index, start };
        slot++;
      }
      total = Math.min(SOURCE_FRAMES, end);
      if (scheduled < mainSlotCount && slot < schedule.slots.length) continue;
      break;
    }

    items[slot] = { index, start };
    slot++;
    total = nextDistinctSlot(slot - 1);
  }

  const plan: YearDumpPlan = { items, total, used: usedIndexes.size, clipped, singles };
  for (const group of schedule.groups) {
    if (group.start >= plan.total) continue;
    const distinctSlots: number[] = [];
    const seen = new Set<number>();
    for (let slot = group.first; slot < group.first + group.count; slot++) {
      const item = plan.items[slot];
      if (item && !seen.has(item.index)) {
        seen.add(item.index);
        distinctSlots.push(slot);
      }
    }
    if (distinctSlots.length >= group.count) {
      if (panelGroups.includes(group)) {
        // Keep the complete panel animation when the final input ends early.
        plan.total = Math.max(plan.total, Math.min(SOURCE_FRAMES, group.end));
      }
      continue;
    }

    const end = Math.min(SOURCE_FRAMES, group.end);
    plan.total = Math.max(plan.total, end);
    if (!distinctSlots.length) continue;
    const span = Math.max(1, end - group.start);
    for (let frame = group.start; frame < end; frame++) {
      const source = Math.min(distinctSlots.length - 1,
        Math.floor((frame - group.start) * distinctSlots.length / span));
      plan.singles.set(frame, distinctSlots[source]!);
    }
  }

  return plan;
}
