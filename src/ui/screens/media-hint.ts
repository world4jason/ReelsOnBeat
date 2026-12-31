import { isFixedMusicTemplate } from '../../templates/fixed-music';
import type { Dictionary, Locale } from '../../i18n';
import { SAMPLES } from '../../config/samples';
import type { Template, TemplateId } from '../../templates/contract';
import { sourceMediaCount } from '../../templates/media-requirements';
import { templateCatalog, templates } from '../../templates/registry';
import type { Adjustment } from '../../templates/adjustments';
import { getTemplateLimit } from '../template-limits';

const capacityTemplateIds = new Set([...templateCatalog.map(({ id }) => id), 'timeline', 'year-finale', 'wild-travel']);

export function minimumHint(id: TemplateId, locale: Locale, adjustment?: Adjustment) {
  const { min: count } = getTemplateLimit(id, adjustment);
  if (isFixedMusicTemplate(id, adjustment?.variant)) {
    if (locale === 'en') return `Exactly ${count} items`;
    if (locale === 'ja') return `素材${count}点固定`;
    if (locale === 'zh-Hans') return `固定 ${count} 个素材`;
    return `固定 ${count} 個素材`;
  }
  if (locale === 'en') return `At least ${count} items`;
  if (locale === 'ja') return `最低${count}点`;
  if (locale === 'zh-Hans') return `至少 ${count} 个素材`;
  return `至少 ${count} 個素材`;
}

export function mediaRangeHint(id: TemplateId, t: Dictionary, adjustment?: Adjustment, hasClips = false) {
  const { min: minimum, max: maximum } = getTemplateLimit(id, adjustment);
  if (!capacityTemplateIds.has(id)) return t.mediaRangeArchived;
  if (isFixedMusicTemplate(id, adjustment?.variant)) return t.mediaRangeFixed.replace('{minimum}', String(minimum));
  const values = { minimum: String(minimum), maximum: String(maximum) };
  const replace = (template: string) => template.replace(/\{(minimum|maximum)\}/g, (_, key: keyof typeof values) => values[key]);

  if (hasClips) {
    const range = templates[id].paced ? t.mediaRangeMixedPaced : t.mediaRangeMixedTimed;
    return replace(range) + ' · ' + t.mediaClipCapacityNote;
  }
  if (templates[id].paced) return replace(t.mediaRangePaced);
  return replace(t.mediaRangeTimed);
}

export function mediaCountHint(t: Dictionary, kind: 'selected' | 'used', photos: number, videos: number) {
  const template = kind === 'selected' ? t.mediaSelectedCount : t.mediaUsedCount;
  const values = { photos: String(photos), videos: String(videos), total: String(photos + videos) };
  return template.replace(/\{(photos|videos|total)\}/g, (_, key: keyof typeof values) => values[key]);
}

// The example collection can be smaller than the original cut.
export function referenceSeconds(template: Template) {
  return template.durationFor(sourceMediaCount(template.id) ?? SAMPLES.length);
}
