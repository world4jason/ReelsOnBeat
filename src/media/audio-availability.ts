import { isRecap, recapLengths } from '../templates/adjustments';
import type { Scene, Template, TemplateId } from '../templates/contract';
import type { TimelineAudio } from './timeline-audio';
import { isGeneratedMusic, selectedSoundtrack } from './soundtrack';

const assets = new Set<string>(JSON.parse(process.env.NEXT_PUBLIC_AUDIO_FILES ?? '[]') as string[]);

export function soundtrackAsset(track: string, option = 0, variant = 0) {
  if (isGeneratedMusic(track)) return `${track}.m4a`;
  if (track.startsWith('matched:')) return `${track.slice('matched:'.length)}-matched-60.m4a`;
  const duration = recapLengths[option];
  const base = `${track}${variant === 1 ? '-alt' : ''}`;
  return `${base}${isRecap(track as TemplateId) && duration ? `-${duration}` : ''}.m4a`;
}

export function soundtrackAvailable(track: string | TimelineAudio | undefined, option = 0, variant = 0) {
  return track === undefined || typeof track !== 'string' || assets.has(soundtrackAsset(track, option, variant));
}

export function adjustedSoundtrackAvailable(track: string, speed: number) {
  return assets.has(`${track}/${speed}.m4a`);
}

export function selectedSoundtrackAvailable(scene: Scene, template: Template) {
  const track = selectedSoundtrack(scene, template);
  if (typeof track !== 'string') return true;
  const isTemplateTrack = track === template.soundtrack;
  const lengthMode = scene.adjustment?.lengthMode;
  const option = isTemplateTrack && isRecap(template.id)
    ? lengthMode === 'minute' || lengthMode === 'auto' ? 3 : lengthMode === '30' ? 1 : lengthMode === '45' ? 2 : scene.adjustment?.option ?? 0
    : 0;
  const variant = isTemplateTrack && template.id === 'year-finale' ? scene.adjustment?.variant ?? 0 : 0;
  const audioSpeed = scene.adjustment?.lengthMode || isGeneratedMusic(track) ? 100 : scene.adjustment?.speed;
  return soundtrackAvailable(track, option, variant) && !(audioSpeed !== undefined && audioSpeed !== 100 && !isGeneratedMusic(track) && !adjustedSoundtrackAvailable(track, audioSpeed));
}
