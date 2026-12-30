import { MAX_PHOTOS, MIN_PHOTOS } from '../core/timeline';
import { editorTemplate } from './editor-template';
import { templates } from './registry';
import type { Scene, ScenePhoto, TemplateId } from './contract';
import type { CameraRollPace } from './camera-roll-pace';

const FOLLOW_SECONDS = 15;

// Verified slot counts from the reference template, not scene-cut detections.
// Keep variants separate when their source versions have different slots.
type SourceMediaKey = TemplateId | `${TemplateId}:${0 | 1}`;
const sourceMediaCounts: Partial<Record<SourceMediaKey, number>> = {
  'keep-smiling': 8, // One opener followed by seven quote cards.
  // Fifteen replaceable stills are visible in the Past Lives reference,
  // including the intro shot. Both beat settings use the same source layout.
  'camera-roll': 15,
  // The reference uses eight separate couple images.
  'here-with-me': 8,
  // The reference grid has twelve independently replaceable cells.
  'dtmf-grid': 12,
  // The source advances through 35 distinct colour-card images.
  'season-end': 35,
  // Eight separately labelled frames appear in the grid reference.
  'pop-grid': 8,
  // The source labels its scroll sequence Clip 1 through Clip 36.
  'end-roll': 36,
  // The template contains one replaceable image per month.
  'month-book': 12,
};

export function sourceMediaCount(id: TemplateId, variant?: 0 | 1): number | undefined {
  const count = variant === undefined ? undefined : sourceMediaCounts[`${id}:${variant}`];
  return count ?? sourceMediaCounts[id];
}

// Measured against the default follow schedule by ../../work/numbers.ts.
// The count includes the fixed opener when the template has one.
const followMinimum: Partial<Record<TemplateId, number>> = {
  calling: 23,
  credits: 12,
  'year-finale': 13,
  'wild-travel': 7,
  'dtmf-grid': 6,
  'year-dump': 20,
  'end-roll': 17,
  'travel-record': 7,
  'season-end': 17,
  'film-trip': 7,
  'pop-grid': 18,
  'travel-2025': 9,
  'city-moments': 12,
  'thank-year': 13,
  'plane-window': 8,
  'month-book': 13,
  'city-recap': 12,
  nest: 30,
  pairs: 38,
  pile: 24,
  rollover: 24,
  sticker: 24,
  portal: 27,
  mosaic: 38,
};

// The reference recommendation is the count nearest the template's native
// duration for the sample set. Keep this list explicit for review.
const recommendedByTemplate: Partial<Record<TemplateId, number>> = {
  cinema: 36,
  calling: 68,
  credits: 28,
  'year-finale': 14,
  'wild-travel': 9,
  'dtmf-grid': 9,
  'camera-roll': 7,
  'year-dump': 114,
  'end-roll': 24,
  'travel-record': 22,
  'photo-dump': 91,
  'love-film': 13,
  'season-end': 34,
  'film-trip': 19,
  'pop-grid': 18,
  'here-with-me': 9,
  'travel-2025': 30,
  'city-moments': 34,
  'thank-year': 61,
  'plane-window': 13,
  'month-book': 15,
  'retro-play': 19,
  'city-recap': 55,
  nest: 30,
  pairs: 38,
  pile: 24,
  rollover: 24,
  sticker: 24,
  portal: 27,
  mosaic: 38,
};

/** The verified reference slot count takes precedence over the follow floor. */
export function minimumMedia(id: TemplateId, pace?: CameraRollPace, variant?: 0 | 1): number {
  const sourceCount = sourceMediaCount(id, variant);
  if (sourceCount !== undefined) return Math.max(MIN_PHOTOS, sourceCount);
  if (id === 'camera-roll') return pace === 2 ? 12 : 7;
  if (id === 'year-finale') return variant === 1 ? 14 : 13;
  return Math.max(MIN_PHOTOS, followMinimum[id] ?? MIN_PHOTOS);
}

/** Suggested still count to approach the template's reference duration. */
export function recommendedPhotos(id: TemplateId, pace?: CameraRollPace, variant?: 0 | 1): number {
  const minimum = minimumMedia(id, pace, variant);
  if (id === 'year-finale' && variant === 1) return 18;
  if (id === 'camera-roll' && pace === 2) return Math.max(minimum, 12);
  return Math.max(minimum, recommendedByTemplate[id] ?? minimum);
}

function durationFor(scene: Scene, photos: readonly ScenePhoto[]) {
  const value = { ...scene, photos };
  return editorTemplate(templates[scene.templateId], value).durationFor(photos.length);
}

/**
 * Minimum current media count for the selected follow schedule. Existing video
 * holds count for their full beat duration. If stills are short of 15 seconds,
 * extra stills are simulated after the uploaded items without changing them.
 * Fixed and original modes retain the general six-item floor.
 */
export function requiredMedia(scene: Scene, samplePreview = false): number {
  // The example editor intentionally loops its small synthetic image set over
  // templates with larger source slot counts and follow schedules.
  if (samplePreview) return MIN_PHOTOS;
  const adjustment = scene.adjustment;
  const follow = adjustment?.lengthMode === 'minute' || (!adjustment?.lengthMode && adjustment?.option === 3);
  const sourceCount = sourceMediaCount(scene.templateId, adjustment?.variant);
  if (sourceCount !== undefined) return Math.max(sourceCount, MIN_PHOTOS);
  if (!follow || scene.localAudio) return MIN_PHOTOS;
  if (!scene.photos.length) return minimumMedia(scene.templateId, adjustment?.cameraPace, adjustment?.variant);

  const currentDuration = durationFor(scene, scene.photos);
  if (currentDuration >= FOLLOW_SECONDS) return Math.max(MIN_PHOTOS, scene.photos.length);
  for (let count = scene.photos.length + 1; count <= MAX_PHOTOS; count++) {
    // Templates may cache shot plans by photo-array identity. Probe a fresh
    // array at each count so a shorter cached layout cannot hide added stills.
    const photos = [...scene.photos, ...Array.from({ length: count - scene.photos.length }, (_, index) => ({
      id: `__minimum-still-${scene.photos.length + index}`,
      aspect: 1,
      caption: '',
      cutout: false,
    }))];
    if (photos.length >= MIN_PHOTOS && durationFor(scene, photos) >= FOLLOW_SECONDS) return photos.length;
  }
  return MAX_PHOTOS;
}
