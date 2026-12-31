import { LIMITS } from '../../src/core/text';
import { MAX_PHOTOS, MIN_PHOTOS } from '../../src/core/timeline';
import { effects, mediaPath, presets, styleLimit, zipTemplateIds } from '../../src/projects/format';
import { controls, SPEED } from '../../src/templates/adjustments';
import { isTemplateReleased } from '../../src/templates/release-status';

export const dynamic = 'force-static';

const line = (max: number) => ({ type: 'string', description: `Trimmed to ${max} graphemes on import.` });

export function GET() {
  return Response.json({
    $schema: 'https://json-schema.org/draft/2020-12/schema',
    $id: 'https://recap-studio-private.world4jason.workers.dev/project-v1.schema.json',
    title: 'ReelsOnBeat project v1',
    type: 'object',
    required: ['version', 'template', 'media'],
    additionalProperties: false,
    properties: {
      version: { const: 1 }, template: { enum: zipTemplateIds }, style: line(styleLimit),
      title: line(LIMITS.title), subtitle: line(LIMITS.subtitle), preset: { enum: presets },
      speed: { type: 'integer', minimum: SPEED.min, maximum: SPEED.max, multipleOf: SPEED.step },
      effects: { type: 'object' }, shuffle: { type: 'boolean' },
      media: {
        type: 'array', items: { type: 'string', pattern: mediaPath.source },
        uniqueItems: true, minItems: MIN_PHOTOS, maxItems: MAX_PHOTOS,
      },
    },
    oneOf: [...Object.entries(effects).filter(([id]) => isTemplateReleased(id as keyof typeof effects)).map(([id, [amount, choice, options]]) => {
      const limits = controls[id as keyof typeof effects]!;
      return {
        properties: {
          template: { const: id },
          shuffle: limits.shuffle ? { type: 'boolean' } : { const: false },
          effects: {
            additionalProperties: false,
            properties: {
              [amount]: { type: 'integer', minimum: limits.min, maximum: limits.max },
              [choice]: { enum: options },
            },
          },
        },
      };
    }), ...zipTemplateIds.filter(id => !Object.hasOwn(effects, id)).map(id => ({
      properties: {
        template: { const: id },
        preset: { const: 'original' },
        shuffle: { const: false },
        effects: { type: 'object', maxProperties: 0 },
      },
      not: { required: ['speed'] },
    }))],
  });
}
