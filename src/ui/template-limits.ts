import { initialState } from './editor-state';
import { offered, templates } from '../templates/registry';
import { stageFor, type TemplateId } from '../templates/contract';
import { mediaCapacity } from '../templates/media-capacity';
import { minimumMedia } from '../templates/media-requirements';
import type { Adjustment } from '../templates/adjustments';

/** Gallery limits from the editor's default adjustment and real draw schedule. */
export type TemplateLimit = {
  id: TemplateId;
  min: number;
  max: number;
  landscape: boolean;
};

export const templateLimits: readonly TemplateLimit[] = offered.map(template => {
  const { id } = template;
  const adjustment = initialState.adjustments[id];
  const min = minimumMedia(id, adjustment?.cameraPace, adjustment?.variant);
  const max = Math.max(min, mediaCapacity(id, adjustment));
  const stage = stageFor(template);
  return Object.freeze({ id, min, max, landscape: stage.width > stage.height });
});

const defaultLimits = new Map(templateLimits.map(limit => [limit.id, limit]));

/** Use the gallery default when no edit is active, and the live settings otherwise. */
export function getTemplateLimit(id: TemplateId, adjustment?: Adjustment): TemplateLimit {
  const defaultLimit = defaultLimits.get(id);
  if (adjustment === undefined && defaultLimit) return defaultLimit;
  const min = minimumMedia(id, adjustment?.cameraPace, adjustment?.variant);
  const max = Math.max(min, mediaCapacity(id, adjustment));
  const stage = stageFor(templates[id]);
  return { id, min, max, landscape: stage.width > stage.height };
}

const availableAt = (count: number) => templateLimits.filter(
  ({ min, max }) => min <= count && count <= max,
).length;

export const guideStats = Object.freeze({
  seven: availableAt(7),
  twelve: availableAt(12),
  thirty: availableAt(30),
  thirtyMinimum: templateLimits.filter(item => item.min <= 30).length,
  total: templateLimits.length,
});
