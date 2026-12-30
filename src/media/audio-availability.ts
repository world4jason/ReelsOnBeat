import { isRecap } from '../templates/adjustments';
import type { Scene, Template } from '../templates/contract';
import type { TimelineAudio } from './timeline-audio';
import { isGeneratedMusic, selectedSoundtrack, soundtrackFileName } from './soundtrack';

const assets = new Set<string>(JSON.parse(process.env.NEXT_PUBLIC_AUDIO_FILES ?? '[]') as string[]);

export function soundtrackAsset(track: string, option = 0, variant = 0, requiredDuration?: number) {
  return `${soundtrackFileName(track, option, variant, requiredDuration)}.m4a`;
}

export function soundtrackAvailable(track: string | TimelineAudio | undefined, option = 0, variant = 0, requiredDuration?: number) {
  return track === undefined || typeof track !== 'string' || assets.has(soundtrackAsset(track, option, variant, requiredDuration));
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
  const requiredDuration = template.durationFor(scene.photos.length);
  const audioSpeed = scene.adjustment?.lengthMode || isGeneratedMusic(track) ? 100 : scene.adjustment?.speed;
  return soundtrackAvailable(track, option, variant, requiredDuration) && !(audioSpeed !== undefined && audioSpeed !== 100 && !isGeneratedMusic(track) && !adjustedSoundtrackAvailable(track, audioSpeed));
}
