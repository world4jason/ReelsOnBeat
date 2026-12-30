import { localNames, type LocalId } from '../core/local-names';
import type { Dictionary } from '../i18n';
import type { TemplateId } from '../templates/contract';

const KEYS = {
  cinema: 'templateCinema',
  calling: 'templateCalling',
  flash: 'templateFlash',
  polaroid: 'templatePolaroid',
  film: 'templateFilm',
  grid: 'templateGrid',
  months: 'templateMonths',
  timeline: 'templateTimeline',
  nest: 'templateNest',
  pairs: 'templatePairs',
  pile: 'templatePile',
  rollover: 'templateRollover',
  mosaic: 'templateMosaic',
  portal: 'templatePortal',
  sticker: 'templateSticker',
} as const satisfies Record<Exclude<TemplateId, LocalId>, keyof Dictionary>;

export const templateName = (t: Dictionary, id: TemplateId) =>
  Object.hasOwn(localNames, id) ? localNames[id as LocalId] : t[KEYS[id as keyof typeof KEYS]];
