import { LIMITS, sanitizeLine } from '../core/text';
import { localIds } from '../core/local-names';
import { MAX_PHOTOS, MIN_PHOTOS } from '../core/timeline';
import { controls, preset, readAdjustments, reshuffle } from '../templates/adjustments';
import type { TemplateId } from '../templates/contract';
import { isTemplateReleased } from '../templates/release-status';

/** Stable English names for the controls. Option order is the editor's order in every language. */
export const effects = {
  nest: ['insetSize', 'position', ['auto', 'center', 'corners']],
  pairs: ['glideTime', 'labels', ['months', 'numbers', 'none']],
  pile: ['photoSize', 'tilt', ['straight', 'slight', 'bold']],
  rollover: ['yearSize', 'shade', ['default', 'off', 'deep']],
  sticker: ['stickerSize', 'frame', ['thin', 'none', 'thick']],
  portal: ['photoSize', 'drift', ['default', 'still', 'wide']],
  mosaic: ['gridWeight', 'sweep', ['original', 'mirror', 'flip']],
} satisfies Partial<Record<TemplateId, [string, string, string[]]>>;

/** The public gallery's ZIP IDs, without importing rendering code into the parser. */
export const zipTemplateIds: readonly TemplateId[] = ([
  'cinema', 'calling', ...localIds.filter(id => id !== 'year-finale' && id !== 'wild-travel'),
  ...(Object.keys(effects) as (keyof typeof effects)[]),
] as TemplateId[]).filter(isTemplateReleased);

export const mediaPath = /^media\/[A-Za-z0-9_-]+\.(jpg|jpeg|png|webp|mp4|mov)$/;
export const presets = ['original', 'soft', 'dynamic'] as const;
export const styleLimit = 40;

export class ProjectError extends Error {
  constructor(readonly key: 'badArchive' | 'badProject' | 'badMedia' | 'projectSize' | 'projectCount') {
    super(key);
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function invalid(): never {
  throw new ProjectError('badProject');
}

function line(value: unknown, limit: number) {
  if (value === undefined) return null;
  if (typeof value !== 'string') return invalid();
  return sanitizeLine(value, limit);
}

export function parseManifest(raw: unknown) {
  const fields = ['version', 'style', 'template', 'title', 'subtitle', 'preset', 'speed', 'effects', 'shuffle', 'media'];
  if (!record(raw) || raw.version !== 1 || Object.keys(raw).some(key => !fields.includes(key))) return invalid();
  const { media, template, preset: mode = 'original', effects: edits = {}, shuffle = false } = raw;
  if (typeof template !== 'string' || !zipTemplateIds.includes(template as TemplateId) || !record(edits)) return invalid();
  if (!Array.isArray(media) || media.length < MIN_PHOTOS || media.length > MAX_PHOTOS) throw new ProjectError('projectCount');
  if (new Set(media).size !== media.length || !media.every(item => typeof item === 'string' && mediaPath.test(item))) return invalid();

  const id = template as TemplateId;
  const style = presets.find(item => item === mode);
  if (!style || typeof shuffle !== 'boolean') return invalid();
  if (!Object.hasOwn(effects, id)) {
    // These templates expose no ZIP effect controls. Reject settings that the
    // editor would silently discard or interpret as a different cut.
    if (style !== 'original' || Object.keys(edits).length || shuffle || raw.speed !== undefined) return invalid();
    return {
      templateId: id, adjustment: preset(id), media: media as string[],
      style: line(raw.style, styleLimit), title: line(raw.title, LIMITS.title), subtitle: line(raw.subtitle, LIMITS.subtitle),
    };
  }
  const [amount, choice, options] = effects[id as keyof typeof effects];
  if (Object.keys(edits).some(key => key !== amount && key !== choice)) return invalid();
  if (raw.shuffle !== undefined && !controls[id]!.shuffle) return invalid();
  const base = preset(id, style);
  const option = edits[choice];
  const value = readAdjustments({ [id]: {
    ...base,
    speed: raw.speed === undefined ? base.speed : raw.speed,
    amount: edits[amount] === undefined ? base.amount : edits[amount],
    option: option === undefined ? base.option : typeof option === 'string' ? options.indexOf(option) : -1,
  } })[id];
  if (!value) return invalid();
  return {
    templateId: id, adjustment: shuffle ? reshuffle(id, value) : value, media: media as string[],
    style: line(raw.style, styleLimit), title: line(raw.title, LIMITS.title), subtitle: line(raw.subtitle, LIMITS.subtitle),
  };
}
