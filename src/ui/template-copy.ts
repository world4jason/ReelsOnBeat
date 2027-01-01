import { dictionaries, type Locale } from '../i18n';
import { localCopy } from '../templates/local-copy';
import type { TemplateId } from '../templates/contract';

export function templateCopy(id: TemplateId, locale: Locale) {
  const copy = localCopy[id];
  return id === 'photo-dump'
    ? { ...copy, title: dictionaries[locale].photoDumpTitle }
    : copy;
}

export function isTemplateDefault(id: TemplateId, field: 'title' | 'subtitle', value: string) {
  if (value === localCopy[id]?.[field]) return true;
  return id === 'photo-dump' && field === 'title'
    && Object.values(dictionaries).some(dictionary => dictionary.photoDumpTitle === value);
}
