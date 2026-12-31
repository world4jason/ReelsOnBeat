/** Normalized rectangles. A reveal clips one stage-sized image, never a resized copy. */
export type Box = readonly [x: number, y: number, width: number, height: number];
export type Layer = { slot: number; box: Box; clip?: Box };
export type PanelPattern = { steps: number; slots: number; layers: (step: number, progress: number) => Layer[] };
export const full: Box = [0, 0, 1, 1];

const clockwise: [Box, Box, Box, Box] = [[0, 0, .5, .5], [.5, 0, .5, .5], [.5, .5, .5, .5], [0, .5, .5, .5]];
const halves = {
  top: [0, 0, 1, .5], bottom: [0, .5, 1, .5], left: [0, 0, .5, 1], right: [.5, 0, .5, 1],
} as const;

/** Slot -1 is the outgoing shot. Keep it only until the last uncovered region fills. */
function fill(boxes: Box[], step: number): Layer[] {
  const layers: Layer[] = step + 1 < boxes.length ? [{ slot: -1, box: full }] : [];
  return layers.concat(boxes.slice(0, step + 1).map((box, slot) => ({ slot, box })));
}

export const clockwiseMerge: PanelPattern = {
  steps: 8, slots: 5,
  layers(step) {
    if (step < 4) return fill(clockwise, step);
    return merge(clockwise, step - 3);
  },
};

export function split(first: keyof typeof halves): PanelPattern {
  const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const;
  return { steps: 2, slots: 2, layers: step => fill([halves[first], halves[opposite[first]]], step) };
}

export function diagonal(reverse = false): PanelPattern {
  return {
    steps: 3, slots: 3,
    layers: step => [
      { slot: -1, box: full },
      ...Array.from({ length: step + 1 }, (_, slot) => ({
        slot, box: [.06 + (reverse ? 2 - slot : slot) * .235, .035 + slot * .27, .46, .425] as const,
      })),
    ],
  };
}

const [tl, tr, br, bl] = clockwise;

function merge(boxes: Box[], revealed: number): Layer[] {
  if (revealed === 4) return [{ slot: 4, box: full }];
  return boxes.map((box, slot) => slot < revealed ? { slot: 4, box: full, clip: box } : { slot, box });
}

export const diagonalMerge: PanelPattern = {
  steps: 3, slots: 5,
  layers: step => merge([tl, br, tr, bl], step * 2),
};

export const bottomMerge: PanelPattern = {
  steps: 6, slots: 5,
  layers(step) {
    if (!step) return fill([tl, br, bl, tr], 1);
    return merge([br, bl, tl, tr], step - 1).map(layer =>
      layer.slot < 4 ? { ...layer, slot: [1, 2, 0, 3][layer.slot]! } : layer);
  },
};

export const centerExpand: PanelPattern = {
  steps: 6, slots: 5,
  layers(step, progress) {
    if (step === 5) return [{ slot: 4, box: full }];
    const grid = fill([br, bl, tl, tr], step);
    if (step === 4) {
      const inset = .31 * (1 - progress * progress);
      grid.push({ slot: 4, box: [inset, inset, 1 - 2 * inset, 1 - 2 * inset] });
    }
    return grid;
  },
};

export const revealLeft: PanelPattern = {
  steps: 2, slots: 1,
  layers: step => step === 0
    ? [{ slot: -1, box: full }, { slot: 0, box: full, clip: halves.left }]
    : [{ slot: 0, box: full }],
};

export const centerStack: PanelPattern = {
  steps: 3, slots: 3,
  layers: step => [
    { slot: -1, box: full },
    { slot: 0, box: [.35, .31, .45, .45] },
    ...(step >= 1 ? [{ slot: 1, box: [.025, .04, .45, .45] as const }] : []),
    ...(step >= 2 ? [{ slot: 2, box: [.525, .54, .45, .45] as const }] : []),
  ],
};

export function panelSchedule(cues: readonly (readonly [beat: number, beats: number, pattern: PanelPattern])[],
  frameAt: (beat: number) => number, end: number) {
  const slots: number[] = [];
  const frames: Layer[][] = [];
  const groups: { first: number; count: number; start: number; end: number }[] = [];
  let cursor = 0;
  for (let beat = 0; frameAt(beat) < end;) {
    const cue = cues[cursor];
    const active = cue && beat === cue[0] ? cue : undefined;
    const span = active?.[1] ?? 1;
    const pattern = active?.[2];
    if (pattern) cursor++;
    const first = slots.length;
    const steps = pattern?.steps ?? 1;
    for (let step = 0; step < steps; step++) {
      const start = frameAt(beat + span * step / steps);
      const stop = Math.min(end, frameAt(beat + span * (step + 1) / steps));
      for (let frame = start; frame < stop; frame++) {
        const layers = pattern?.layers(step, (frame - start) / Math.max(1, stop - start - 1)) ?? [{ slot: 0, box: full }];
        frames[frame] = layers.map(layer => {
          const slot = first + layer.slot;
          // A single beat may introduce a pair of photos or all four cells.
          while (slots.length <= slot) slots.push(start);
          return { ...layer, slot };
        });
      }
    }
    if (pattern) groups.push({ first, count: pattern.slots, start: frameAt(beat), end: frameAt(beat + span) });
    beat += span;
  }
  return { slots, frames, groups };
}
