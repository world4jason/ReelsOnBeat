import scoreData from './score-data.json' with { type: 'json' };
import type { Scene, ScenePhoto } from './contract';

export type ScoreAnchor = readonly [outputFrame: number, sourceFrame: number, photoOffset: number, sourceEndFrame?: number];
export type ScoreTiming = readonly ScoreAnchor[];

const scoreTimings = scoreData as unknown as Record<string, ScoreTiming | undefined>;

/** Prefer a shot-count-specific cadence when a template has one. */
export function scoreTimingFor(key: string, photoCount?: number): ScoreTiming | undefined {
  if (photoCount === undefined) return scoreTimings[key];
  return scoreTimings[`${key}@${photoCount}`] ?? scoreTimings[key];
}

function anchorIndexAt(anchors: ScoreTiming, outputFrame: number) {
  let low = 0;
  let high = anchors.length - 1;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (anchors[middle]![0] <= outputFrame) low = middle;
    else high = middle - 1;
  }
  return low;
}

export function scoreSourceFrameAt(anchors: ScoreTiming, outputFrame: number, maxSourceFrame: number) {
  if (!anchors.length) return undefined;
  const index = anchorIndexAt(anchors, outputFrame);
  const current = anchors[index]!;
  const next = anchors[index + 1];
  if (!next || next[0] <= current[0]) return Math.max(0, Math.min(maxSourceFrame, current[1]));

  const sourceEnd = next[1] > current[1] ? next[1] : current[3] ?? current[1];
  const progress = Math.max(0, Math.min(1, (outputFrame - current[0]) / (next[0] - current[0])));
  return Math.max(0, Math.min(maxSourceFrame, current[1] + (sourceEnd - current[1]) * progress));
}

const rotatedScenes = new WeakMap<Scene, Map<number, Scene>>();

/** Preserve the source scene and memoize each rotated view used by preview and export. */
export function sceneAtPhotoOffset(scene: Scene, photoOffset: number) {
  const count = scene.photos.length;
  if (!count) return scene;
  const offset = ((Math.trunc(photoOffset) % count) + count) % count;
  if (!offset) return scene;

  let views = rotatedScenes.get(scene);
  if (!views) {
    views = new Map<number, Scene>();
    rotatedScenes.set(scene, views);
  }
  let view = views.get(offset);
  if (!view) {
    const photos: ScenePhoto[] = [...scene.photos.slice(offset), ...scene.photos.slice(0, offset)];
    view = { ...scene, photos };
    views.set(offset, view);
  }
  return view;
}

export function scorePhotoOffsetAt(anchors: ScoreTiming, outputFrame: number) {
  return anchors.length ? anchors[anchorIndexAt(anchors, outputFrame) ]![2] : 0;
}
