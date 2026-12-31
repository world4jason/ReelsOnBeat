import { FPS, MAX_PHOTOS } from '../core/timeline';
import { editorTemplate } from './editor-template';
import { isRecap, preset } from './adjustments';
import type { Adjustment, MusicChoice } from './adjustments';
import type { Scene, TemplateId } from './contract';
import { sourceMediaCount } from './media-requirements';
import { templateCatalog, templates } from './registry';
import { fixedMusicPhotoCount } from './fixed-music';

const capacities = new Map<string, number>();
const mixedCapacities = new Map<string, number>();
const mixedCapacityTemplateIds = new Set([...templateCatalog.map(template => template.id), 'timeline', 'year-finale', 'wild-travel']);
const photo = (index: number) => ({
  id: `capacity-${index}`, aspect: 1, caption: '', cutout: false,
});

// Measured by the same full-schedule test below. These are the launch settings
// used in the editor, so switching looks does not rebuild a 60-second plan.
const defaultMusic: Partial<Record<TemplateId, MusicChoice | null>> = {
  nest: 'inspired', pairs: 'dreams', pile: 'carefree',
  rollover: 'carefree', sticker: 'carefree', portal: 'original', mosaic: 'original',
};
const defaultCapacity: Partial<Record<TemplateId, number>> = {
  nest: 118, pairs: 164, pile: 96, rollover: 96,
  sticker: 96, portal: 107, mosaic: 113,
};

function verifiedDefault(id: TemplateId, adjustment: Adjustment): number | undefined {
  if (defaultCapacity[id] === undefined) return undefined;
  const base = preset(id);
  const option = isRecap(id) ? 3 : base.option;
  const variant = adjustment.variant ?? 0;
  if (adjustment.speed !== base.speed || adjustment.amount !== base.amount ||
      adjustment.option !== option || adjustment.shuffle !== 0 ||
      (adjustment.music ?? null) !== (defaultMusic[id] ?? null) ||
      (variant !== 0 && !(id === 'year-finale' && variant === 1))) return undefined;
  if (adjustment.cameraPace !== undefined) return undefined;
  return defaultCapacity[id];
}

/**
 * Highest number of distinct stills this template can show within its duration limit.
 * It probes the same minute-mode schedule used by the editor and export.
 */
export function mediaCapacity(id: TemplateId, adjustment?: Scene['adjustment']): number {
  const fixedCount = fixedMusicPhotoCount(id, adjustment?.variant);
  if (fixedCount !== undefined) return fixedCount;
  const selected: Adjustment = { ...preset(id), ...adjustment, lengthMode: 'minute' };
  const key = JSON.stringify([id, selected]);
  const cached = capacities.get(key);
  if (cached !== undefined) return cached;
  const verified = verifiedDefault(id, selected);
  if (verified !== undefined) {
    capacities.set(key, verified);
    return verified;
  }

  const base = templates[id];
  const scene: Scene = {
    templateId: id,
    title: '2026',
    subtitle: '',
    photos: Array.from({ length: MAX_PHOTOS }, (_, index) => photo(index)),
    seed: 1,
    strings: { outro: '', months: [] },
    fontStack: 'Arial, sans-serif',
    adjustment: selected,
  };
  const cut = editorTemplate(base, scene);
  const originalFrames = base.frames(sourceMediaCount(id, selected.variant) ?? 6);
  const frameLimit = Math.max(60 * FPS, originalFrames);
  let capacity = cut.paced?.used;
  if (capacity === undefined) {
    const frameCount = Math.min(frameLimit, Math.max(0, Math.ceil(cut.frames(scene.photos.length))));
    const visible = new Set<string>();
    for (let frame = 0; frame < frameCount; frame++) {
      for (const request of cut.assetsAt(frame, scene)) visible.add(request.id);
    }
    capacity = visible.size;
  }
  const result = Math.min(MAX_PHOTOS, capacity);
  capacities.set(key, result);
  return result;
}

/** How many stills can be appended after these clips while they keep their selected order and duration. */
export function mixedPhotoCapacity(id: TemplateId, scene: Scene, adjustment?: Scene['adjustment']): number | undefined {
  if (!mixedCapacityTemplateIds.has(id)) return undefined;
  if (!scene.photos.some(item => (item.videoSeconds ?? 0) > 0)) return undefined;
  if (scene.localAudio) return undefined;

  const selected: Adjustment = { ...preset(id), ...adjustment, lengthMode: 'minute' };
  const fixedCount = fixedMusicPhotoCount(id, selected.variant);
  if (fixedCount !== undefined) return Math.max(0, fixedCount - scene.photos.length);

  const extraLimit = Math.max(0, MAX_PHOTOS - scene.photos.length);
  if (!extraLimit) return 0;

  const key = JSON.stringify([
    id,
    selected,
    scene.photos.map(item => [item.id, item.videoSeconds ?? 0, item.samples ?? 0]),
  ]);
  const cached = mixedCapacities.get(key);
  if (cached !== undefined) return cached;

  const base = templates[id];
  const photos = [
    ...scene.photos,
    ...Array.from({ length: extraLimit }, (_, index) => photo(index + scene.photos.length)),
  ];
  const mixedScene: Scene = { ...scene, adjustment: selected, localAudio: undefined, photos };
  const cut = editorTemplate(base, mixedScene);
  if (!cut.paced) return undefined;
  const frameLimit = Math.max(60 * FPS, base.frames(sourceMediaCount(id, selected.variant) ?? 6));
  const frameCount = Math.min(frameLimit, Math.max(0, Math.ceil(cut.frames(photos.length))));
  const visible = new Set<string>();
  for (let frame = 0; frame < frameCount; frame++) {
    for (const request of cut.assetsAt(frame, mixedScene)) visible.add(request.id);
  }

  let result = 0;
  while (result < extraLimit && visible.has(photos[scene.photos.length + result]!.id)) result++;
  if (mixedCapacities.size > 100) mixedCapacities.clear();
  mixedCapacities.set(key, result);
  return result;
}
