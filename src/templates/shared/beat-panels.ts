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
export function fillGrid(order: readonly Box[], step: number): Layer[] {
  const layers: Layer[] = step + 1 < order.length ? [{ slot: -1, box: full }] : [];
  return layers.concat(order.slice(0, step + 1).map((box, slot) => ({ slot, box })));
}

/** Replace filled cells one at a time with the same full-frame image. */
export function removeGrid(
  fillOrder: readonly Box[], removalOrder: readonly Box[], revealed: number,
): Layer[] {
  if (revealed >= removalOrder.length) return [{ slot: fillOrder.length, box: full }];
  return removalOrder.map((box, index) => {
    const slot = fillOrder.findIndex(filledBox => filledBox.every((value, axis) => value === box[axis]));
    if (slot < 0) throw new Error('Grid removal order must use boxes from its fill order.');
    return index < revealed
      ? { slot: fillOrder.length, box: full, clip: box }
      : { slot, box };
  });
}

/** Build one centered image layer, with progress running from its initial size to full-frame. */
export function zoomFromCenter(slot: number, progress: number, initialScale = .5): Layer {
  const scale = initialScale + (1 - initialScale) * Math.max(0, Math.min(1, progress));
  const inset = (1 - scale) / 2;
  return { slot, box: [inset, inset, scale, scale] };
}

export const clockwiseMerge: PanelPattern = {
  steps: 8, slots: 5,
  layers(step) {
    if (step < 4) return fillGrid(clockwise, step);
    return removeGrid(clockwise, clockwise, step - 3);
  },
};

export function split(first: keyof typeof halves): PanelPattern {
  const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' } as const;
  const order = [halves[first], halves[opposite[first]]];
  return { steps: 2, slots: 2, layers: step => fillGrid(order, step) };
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

export const diagonalMerge: PanelPattern = {
  steps: 3, slots: 5,
  layers: step => {
    const order = [tl, br, tr, bl];
    return removeGrid(order, order, step * 2);
  },
};

export const bottomMerge: PanelPattern = {
  steps: 6, slots: 5,
  // Opposite corners enter together. The reveal begins at bottom-right.
  layers(step) {
    const fillOrder = [tl, br, bl, tr];
    const removalOrder = [br, bl, tl, tr];
    if (!step) return fillGrid(fillOrder, 1);
    return removeGrid(fillOrder, removalOrder, step - 1);
  },
};

export const centerExpand: PanelPattern = {
  steps: 6, slots: 5,
  layers(step, progress) {
    const order = [br, bl, tl, tr];
    if (step < 4) return fillGrid(order, step);
    if (step === 4) {
      return [...fillGrid(order, 3), zoomFromCenter(4, 0)];
    }
    // This beat is 15 frames long. Expand over its first 6 frames, then hold
    // full-frame for the rest of the beat before the next scheduled cut.
    const zoomProgress = progress * 14 / 6;
    if (zoomProgress >= 1) return [zoomFromCenter(4, 1)];
    return [{ slot: -1, box: full }, zoomFromCenter(4, zoomProgress)];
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
