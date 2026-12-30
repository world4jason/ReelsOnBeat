import matched from './matched.json';
import type { Adjustment } from '../templates/adjustments';
import { isRecap } from '../templates/adjustments';
import type { TemplateId } from '../templates/contract';

type MatchedTrack = { artist: string; name: string; intro: number };

const tracks = matched as Partial<Record<string, MatchedTrack>>;

function identifiedTrack(id: TemplateId, adjustment?: Adjustment) {
  if (!isRecap(id)) return undefined;
  const key = id === 'year-finale' && adjustment?.variant === 1 ? 'year-finale-alt' : id;
  const details = tracks[key];
  // These source identifications are explicitly marked as candidates. Keep
  // the uploaded template soundtrack until the original track is confirmed.
  if (details?.name.includes('候選')) return undefined;
  return details ? { key, track: `matched:${key}`, ...details } : undefined;
}

/** The 60-second edit is offered only in the one-minute length mode. */
export function availableMatchedMusic(id: TemplateId, adjustment?: Adjustment) {
  const mode = adjustment?.lengthMode;
  const minute = mode === 'minute' || (!mode && adjustment?.option === 3);
  return minute ? identifiedTrack(id, adjustment) : undefined;
}

/** A confirmed match stays the same template song at every length. */
export function matchedMusicFor(id: TemplateId, adjustment?: Adjustment) {
  return adjustment?.music === undefined ? identifiedTrack(id, adjustment) : undefined;
}
