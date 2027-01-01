import type { TemplateId } from './contract';
import { shortDraftSlots } from './short-drafts';

const fixedCounts: Partial<Record<TemplateId, number>> = {
  portal: 27,
  mosaic: 38,
  'year-finale': 13,
  'wild-travel': 11,
  'photo-dump': 92, // Every cell of the 63-second reference, each shown once.
};

/** Returns the media ceiling for templates whose soundtrack cannot cover an extended cut. */
export function fixedMusicPhotoCount(id: TemplateId, variant?: 0 | 1): number | undefined {
  if (id === 'year-finale' && variant === 1) return undefined;
  return fixedCounts[id] ?? shortDraftSlots[id];
}

export function isFixedMusicTemplate(id: TemplateId, variant?: 0 | 1): boolean {
  return fixedMusicPhotoCount(id, variant) !== undefined;
}
