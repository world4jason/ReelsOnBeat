import type { Template, TemplateId } from './contract';
import { localTemplates } from './local';
import { template as yearFinale } from './local/year-finale';
import { template as wildTravel } from './local/wild-travel';
import { cinema } from './cinema';
import { calling } from './calling';
import { film } from './film';
import { flash } from './flash';
import { grid } from './grid';
import { months } from './months';
import { mosaic } from './mosaic';
import { nest } from './nest';
import { pairs } from './pairs';
import { pile } from './pile';
import { polaroid } from './polaroid';
import { portal } from './portal';
import { rollover } from './rollover';
import { timeline } from './timeline';
import { sticker } from './sticker';
import { isTemplateReleased } from './release-status';

/** Every template a saved video may have been made with. */
export const templates: Record<TemplateId, Template> = {
  ...localTemplates,
  'year-finale': yearFinale,
  'wild-travel': wildTravel,
  cinema,
  calling,
  flash,
  polaroid,
  film,
  grid,
  months,
  nest,
  pairs,
  pile,
  rollover,
  sticker,
  portal,
  mosaic,
  timeline,
};

/** Whether the template draws a photo's caption. Where it does not, there is nowhere to write one. */
export const drawsCaption = (id: TemplateId) => id === 'polaroid' || id === 'months';

/** Every selectable template, including those retained for existing projects. */
export const templateCatalog: readonly Template[] = [
  cinema, calling, ...Object.values<Template>(localTemplates), nest, pairs, pile, rollover, sticker, portal, mosaic,
];

/** Templates available for new work. Hidden templates remain in the registry for saved projects. */
export const offered: readonly Template[] = templateCatalog.filter(template => isTemplateReleased(template.id));
