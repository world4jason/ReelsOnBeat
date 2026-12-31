import { dictionaries, type Dictionary } from '../i18n';
import { editableCopy } from '../templates/local-copy';
import type { TemplateId } from '../templates/contract';

// Template manifests keep their author-provided labels. Only the editor
// translates known labels, leaving custom fields and video text intact.
const labels = [
  'fieldYear',
  'fieldYearLine',
  'fieldLocation',
  'fieldVertical',
  'fieldMain',
  'fieldSub',
  'fieldHandwritten',
  'fieldFirst',
  'fieldSecond',
  'fieldTitle',
  'fieldChapter',
  'fieldByline',
  'fieldYearTitle',
  'fieldFilmName',
  'fieldCarousel',
  'fieldDestination',
  'fieldTag',
  'fieldMovie',
  'fieldDate',
  'fieldClosing',
] as const;

export function fieldLabels(id: TemplateId, t: Dictionary) {
  const fields = editableCopy[id];
  if (!fields) return undefined;
  const translate = (value?: string) => {
    const key = labels.find(key => dictionaries['zh-Hant'][key] === value);
    return key ? t[key] : value;
  };
  return {
    ...(fields.title !== undefined && { title: translate(fields.title) }),
    ...(fields.subtitle !== undefined && { subtitle: translate(fields.subtitle) }),
  };
}
