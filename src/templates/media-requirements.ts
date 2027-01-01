import { FPS, MIN_PHOTOS } from '../core/timeline';
import type { Scene, TemplateId } from './contract';
import type { CameraRollPace } from './camera-roll-pace';
import { referenceSlots } from './reference-extension';
import { fixedMusicPhotoCount } from './fixed-music';
import { templates } from './registry';
import { generatedSourceMediaCounts } from './local/generated/source-counts';

// Verified slot counts from the reference template, not scene-cut detections.
// Keep variants separate when their source versions have different slots.
type SourceMediaKey = TemplateId | `${TemplateId}:${0 | 1}`;
const sourceMediaCounts: Partial<Record<SourceMediaKey, number>> = {
  ...generatedSourceMediaCounts,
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
  // Nine grid cells, fifteen story shots and one closing photo.
  'dtmf-grid': 25,
  // Alive lyric designs: measured mother-film shot counts (condensed/ghost/serif/lyric).
  'alive-condensed-wide': 10,
  'alive-ghost': 60,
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

/**
 * Distinct photos counted shot by shot in each reference video. A photo that
 * the reference shows again, such as an opening preview, counts once. These
 * templates schedule their own photos, so the count does not pick a native cut.
 */
const referencePhotos: Partial<Record<TemplateId, number>> = {
  credits: 31, // Title photo and 30 shots under the credits.
  'year-dump': 111, // The opening title previews photos from the main cut.
  'travel-record': 17, // Five in the collage and 12 full-screen shots.
  'love-film': 18, // Thirteen shots and five photos seen only in the opening.
  'film-trip': 14, // The opening flashes preview the later shots.
  'travel-2025': 31, // The title tiles and one van shot are repeats.
  'city-moments': 33, // Seven opening panels and 26 shots.
  'thank-year': 61,
  'plane-window': 17,
  'retro-play': 22, // Four profiles, the series page and 17 player shots.
  'city-recap': 52,
  'travel-journal': 28,
};

/** Templates drawn for this app have no reference video. */
const ownMinimum: Partial<Record<TemplateId, number>> = {
  nest: 30, pile: 24, rollover: 24, sticker: 24,
};

/** Every photo of the reference video has to be supplied, so nothing loops to fill the cut. */
export function minimumMedia(id: TemplateId, pace?: CameraRollPace, variant?: 0 | 1): number {
  const fixedCount = fixedMusicPhotoCount(id, variant);
  if (fixedCount !== undefined) return Math.max(MIN_PHOTOS, fixedCount);
  if (id === 'year-finale') return 14;
  return Math.max(MIN_PHOTOS, referencePhotos[id] ?? sourceMediaCount(id, variant) ?? ownMinimum[id] ?? MIN_PHOTOS);
}

/** A reference whose native runtime reaches a minute keeps exactly its source media count. */
export function fixedNativePhotoCount(id: TemplateId, variant?: 0 | 1): number | undefined {
  const count = minimumMedia(id, undefined, variant);
  const template = templates[id];
  return template && template.frames(count) >= 60 * FPS ? count : undefined;
}

/** Media ceiling for either a fixed soundtrack or a reference at least one minute long. */
export function fixedPhotoCount(id: TemplateId, variant?: 0 | 1): number | undefined {
  return fixedMusicPhotoCount(id, variant) ?? fixedNativePhotoCount(id, variant);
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
