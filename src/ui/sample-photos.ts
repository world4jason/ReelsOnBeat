import { templateCopy } from './template-copy';
import { GALLERY_SAMPLES, galleryCovers, moonSamples, SAMPLES } from '../config/samples';
import { type Locale, videoStrings } from '../i18n';
import { representativeFrame } from '../templates/adjustments';
import type { Scene, Template, TemplateId } from '../templates/contract';

const samplesById = new Map(GALLERY_SAMPLES.map((sample) => [sample.id, sample]));
const loading = new Map<string, Promise<Blob>>();

export function loadSample(id: string): Promise<Blob> {
  const sample = samplesById.get(id);
  if (!sample) return Promise.reject(new Error(`Unknown sample ${id}`));
  let promise = loading.get(id);
  if (!promise) {
    promise = fetch(`/samples/${sample.file}`).then((response) => {
      if (!response.ok) throw new Error(`Could not load sample ${sample.file}`);
      return response.blob();
    }).catch((error: unknown) => {
      loading.delete(id);
      throw error;
    });
    loading.set(id, promise);
  }
  return promise;
}

// The editor keeps its original demo set. Gallery players fetch only frames in view.
export async function loadSamples(): Promise<Map<string, Blob>> {
  return new Map(await Promise.all(SAMPLES.map(async ({ id }) => [id, await loadSample(id)] as const)));
}

export function gallerySample(templateId: TemplateId, index: number) {
  const cover = galleryCovers[templateId];
  return GALLERY_SAMPLES[(cover ? cover - 1 : index) % GALLERY_SAMPLES.length]!;
}

function gallerySequence(templateId: TemplateId) {
  const cover = galleryCovers[templateId];
  const start = cover ? cover - 1 : 0;
  const key = [...templateId].reduce((value, character) => value + character.charCodeAt(0), 0);
  const strides = [7, 11, 13, 17] as const;
  const stride = strides[key % strides.length]!;
  return Array.from({ length: SAMPLES.length }, (_, offset) => GALLERY_SAMPLES[(start + offset * stride) % GALLERY_SAMPLES.length]!);
}

export function sampleScene(templateId: TemplateId, locale: Locale): Scene {
  return {
    templateId,
    ...videoStrings(locale),
    ...templateCopy(templateId, locale),
    photos: (templateId === 'to-the-moon' ? moonSamples : gallerySequence(templateId)).map(({ id, width, height }) => ({ id, aspect: width / height, caption: '', cutout: false })),
    seed: 2026,
  };
}

const shares: Partial<Record<TemplateId, number>> = {
  cinema: 0.33, calling: 0.09, timeline: 0.87, nest: 0.3, pairs: 0.97, pile: 0.97, rollover: 0.48, sticker: 0.3,
};

export function posterFrame(tpl: Template): number {
  // Show the settled travel title before the first diagonal wipe.
  if (tpl.id === 'travel-record') return 110;
  if (tpl.id === 'portal' || (!shares[tpl.id] && representativeFrame(tpl.id))) return representativeFrame(tpl.id);
  return Math.floor(tpl.frames(SAMPLES.length) * (shares[tpl.id] ?? 0.5));
}
