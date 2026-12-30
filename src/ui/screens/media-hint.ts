import type { Locale } from '../../i18n';
import type { TemplateId } from '../../templates/contract';
import { sourceMediaCount } from '../../templates/media-requirements';

export function sourceHint(id: TemplateId, locale: Locale) {
  const count = sourceMediaCount(id);
  if (!count) return;
  if (locale === 'en') return `Original layout · Min ${count} items`;
  if (locale === 'ja') return `元の構成 · 素材は最低${count}点`;
  if (locale === 'zh-Hans') return `原片布局 · 至少 ${count} 个素材`;
  return `原片配置 · 至少 ${count} 個素材`;
}
