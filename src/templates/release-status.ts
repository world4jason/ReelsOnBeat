import type { TemplateId } from './contract';

/** Templates stay registered for existing projects while they are hidden from new work. */
export const hiddenTemplateIds = ['pairs', 'photo-dump', 'pile'] satisfies readonly TemplateId[];

const hidden = new Set<TemplateId>(hiddenTemplateIds);

export function isTemplateReleased(id: TemplateId): boolean {
  return !hidden.has(id);
}
