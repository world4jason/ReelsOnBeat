import { templateCopy } from './template-copy';
import { GALLERY_SAMPLES, galleryCovers, moonSamples, SAMPLES, TRIAL_SAMPLES } from '../config/samples';
import { type Locale, videoStrings } from '../i18n';
import { minimumMedia } from '../templates/media-requirements';
import { representativeFrame } from '../templates/adjustments';
import type { Scene, Template, TemplateId } from '../templates/contract';

const samplesById = new Map(TRIAL_SAMPLES.map((sample) => [sample.id, sample]));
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

// Keep the template's opening selection, then fill larger storyboards without repeats.
export function trialPhotoIds(id: TemplateId) {
  const first = id === 'to-the-moon' ? moonSamples : gallerySequence(id);
  const ids = new Set([...first, ...TRIAL_SAMPLES].map(sample => sample.id));
  const count = minimumMedia(id);
  if (ids.size < count) throw new Error(`Missing trial photos for ${id}`);
  return Array.from(ids).slice(0, count);
}

export async function loadTrialFiles(id: TemplateId): Promise<File[]> {
  const ids = trialPhotoIds(id);
  const files: File[] = [];
  // Bound concurrent reads for long templates on mobile.
  for (let start = 0; start < ids.length; start += 8) {
    const batch = await Promise.all(ids.slice(start, start + 8).map(async name => {
      const blob = await loadSample(name);
      const url = URL.createObjectURL(blob);
      try {
        const image = new Image();
        image.src = url;
        await image.decode();
      } catch (error) {
        loading.delete(name);
        throw error;
      } finally {
        URL.revokeObjectURL(url);
      }
      return new File([blob], name + '.webp', { type: blob.type });
    }));
    files.push(...batch);
  }
  return files;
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
