import { MIN_PHOTOS } from '../core/timeline';
import type { Scene, TemplateId } from './contract';
import type { CameraRollPace } from './camera-roll-pace';
import { referenceSlots } from './reference-extension';
import { fixedMusicPhotoCount } from './fixed-music';

// Verified slot counts from the reference template, not scene-cut detections.
// Keep variants separate when their source versions have different slots.
type SourceMediaKey = TemplateId | `${TemplateId}:${0 | 1}`;
const sourceMediaCounts: Partial<Record<SourceMediaKey, number>> = {
  // Full-screen sequence has 36 measured photo positions after the profiles.
  cinema: 36,
  // Two independently edited vertical cinema references.
  'cinema-memories': 27,
  'cinema-2026': 60,
  // One opening image plus the source's 60 montage cuts.
  calling: 61,
  'keep-smiling': 8, // One opener followed by seven quote cards.
  // Fifteen replaceable stills are visible in the Past Lives reference,
  // including the intro shot. Both beat settings use the same source layout.
  'camera-roll': 15,
  // The reference uses eight separate couple images.
  'here-with-me': 8,
  // The reference cuts between 28 separate clips.
  'to-the-moon': 28,
  // Nine grid cells, fifteen story shots and one closing photo.
  'dtmf-grid': 25,
  // Alive lyric designs: measured mother-film shot counts (condensed/ghost/serif/lyric).
  'alive-condensed-wide': 10,
  'alive-ghost': 61,
  'alive-serif-wide': 37,
  'alive-lyric': 28,
  // The source advances through 35 distinct colour-card images.
  'season-end': 35,
  // Eight separately labelled frames appear in the grid reference.
  'pop-grid': 8,
  // The original six-pair composition has 38 source positions before extras
  // continue its final photo slot on the Dreams beat grid.
  pairs: 38,
  // The source labels its scroll sequence Clip 1 through Clip 36.
  'end-roll': 36,
  // The template contains one replaceable image per month.
  'month-book': 12,
  ...referenceSlots,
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
  'year-dump': 20,
  'end-roll': 17,
  'travel-record': 12,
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

/** The verified reference slot count takes precedence over the follow floor. */
export function minimumMedia(id: TemplateId, pace?: CameraRollPace, variant?: 0 | 1): number {
  const fixedCount = fixedMusicPhotoCount(id, variant);
  if (fixedCount !== undefined) return Math.max(MIN_PHOTOS, fixedCount);
  // Existing 28-item recap projects keep a full native run by merging the final two cuts.
  if (id === 'recap-moments') return 28;
  const sourceCount = sourceMediaCount(id, variant);
  if (sourceCount !== undefined) return Math.max(MIN_PHOTOS, sourceCount);
  if (id === 'camera-roll') return pace === 2 ? 12 : 7;
  if (id === 'year-finale') return variant === 1 ? 14 : 13;
  return Math.max(MIN_PHOTOS, followMinimum[id] ?? MIN_PHOTOS);
}

/** The same count is used as both the minimum and the initial recommendation. */
export function recommendedPhotos(id: TemplateId, pace?: CameraRollPace, variant?: 0 | 1): number {
  return minimumMedia(id, pace, variant);
}

/**
 * The template minimum is the same in every duration setting. Sample previews
 * use six synthetic images and remain available without meeting user-media floors.
 */
export function requiredMedia(scene: Scene, samplePreview = false): number {
  // Samples can export their shorter preview without filling every slot.
  if (samplePreview) return MIN_PHOTOS;
  return minimumMedia(scene.templateId, scene.adjustment?.cameraPace, scene.adjustment?.variant);
}
