import { templateCopy } from './template-copy';
import { moonSamples, SAMPLES } from '../config/samples';
import { type Locale, videoStrings } from '../i18n';
import { representativeFrame } from '../templates/adjustments';
import type { Scene, Template, TemplateId } from '../templates/contract';

let loading: Promise<Map<string, Blob>> | undefined;

export function loadSamples(): Promise<Map<string, Blob>> {
  loading ??= Promise.all(SAMPLES.map(async ({ id, file }) => {
    const response = await fetch(`/samples/${file}`);
    if (!response.ok) throw new Error(`Could not load sample ${file}`);
    return [id, await response.blob()] as const;
  })).then((entries) => new Map(entries)).catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
}

export function sampleScene(templateId: TemplateId, locale: Locale): Scene {
  return {
    templateId,
    ...videoStrings(locale),
    ...templateCopy(templateId, locale),
    photos: (templateId === 'to-the-moon' ? moonSamples : SAMPLES).map(({ id, width, height }) => ({ id, aspect: width / height, caption: '', cutout: false })),
    seed: 2026,
  };
}

const shares: Partial<Record<TemplateId, number>> = {
  cinema: 0.33, calling: 0.09, timeline: 0.87, nest: 0.3, pairs: 0.97, pile: 0.97, rollover: 0.48, sticker: 0.3,
};

export function posterFrame(tpl: Template): number {
  if (tpl.id === 'portal' || (!shares[tpl.id] && representativeFrame(tpl.id))) return representativeFrame(tpl.id);
  return Math.floor(tpl.frames(SAMPLES.length) * (shares[tpl.id] ?? 0.5));
}
