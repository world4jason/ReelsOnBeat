import type { TemplateId } from './contract';
import slots from './local/short-drafts.json' with { type: 'json' };
import { generatedShortDraftSlots } from './local/generated/slots';

// A new draft stays at its reference length until a continuous score is supplied.
export const shortDraftSlots: Partial<Record<TemplateId, number>> = { ...slots, ...generatedShortDraftSlots };
