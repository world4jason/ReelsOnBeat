import type { Locale } from '../../i18n';
import type { TemplateId } from '../../templates/contract';
import { minimumMedia } from '../../templates/media-requirements';

export function minimumHint(id: TemplateId, locale: Locale) {
  const count = minimumMedia(id);
  if (locale === 'en') return `At least ${count} items`;
  if (locale === 'ja') return `最低${count}点`;
  if (locale === 'zh-Hans') return `至少 ${count} 个素材`;
  return `至少 ${count} 個素材`;
}
