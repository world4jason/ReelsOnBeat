import { isFixedMusicTemplate } from '../../templates/fixed-music';
import type { Locale } from '../../i18n';
import { SAMPLES } from '../../config/samples';
import type { Template, TemplateId } from '../../templates/contract';
import { minimumMedia, sourceMediaCount } from '../../templates/media-requirements';

export function minimumHint(id: TemplateId, locale: Locale) {
  const count = minimumMedia(id);
  if (isFixedMusicTemplate(id)) {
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

// The example collection can be smaller than the original cut.
export function referenceSeconds(template: Template) {
  return template.durationFor(sourceMediaCount(template.id) ?? SAMPLES.length);
}
