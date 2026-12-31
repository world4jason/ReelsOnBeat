import { smilingCut } from './local/keep-smiling';
import { FPS } from '../core/timeline';
import { availableMatchedMusic } from '../media/matched-music';
import { atSpeed } from './adjustments';
import { matchedCameraRollPhotoCapacity } from './camera-roll-pace';
import { callingExtended, callingOnBeat, callingPhotoCapacity } from './calling';
import type { Scene, ScenePhoto, Template, TemplateId } from './contract';
import { layoutCapacity, layoutOnBeat, songPulse } from './layout-beats';
import { cameraRollOnBeat } from './local/camera-roll';
import { monthBookOnBeat, monthBookPhotoCapacity } from './local/month-book';
import { yearDumpOnBeat, yearDumpPhotoCapacity } from './local/year-dump';
import { photoDumpOnBeat, photoDumpPhotoCapacity } from './local/photo-dump';
import { sceneAtPhotoOffset, scoreSourceFrameAt, scoreTimingFor } from './score-timing';
import { sourceMediaCount } from './media-requirements';
import { appendNativeBeats } from './native-extension';
import { extendReference, referenceCadenceFor, referencePhotoCapacity } from './reference-extension';
import { fixedMusicPhotoCount } from './fixed-music';
import { sampleAtVideoFrame, videoDurationFrames } from './shared/video-timing';

const MINUTE_LIMIT = 60 * FPS;
// Native frames before the full-screen sequence. Grid reveals, captions and
// interactive opening scenes have their own clocks and do not consume a clip.
const openings: Partial<Record<TemplateId, number>> = {
  cinema: 446, credits: 151, 'love-film': 267, 'wild-travel': 198,
  'travel-record': 148, 'photo-dump': 186, 'film-trip': 162, 'pop-grid': 147,
  'travel-2025': 120, 'plane-window': 310, 'city-recap': 155, 'city-moments': 140, 'year-finale': 116,
  'season-end': 170, 'thank-year': 164, 'retro-play': 228, 'end-roll': 171,
};
const heroOpener = new Set(['credits', 'year-finale', 'retro-play', 'thank-year']);
const originalScore = new Set(['photo-dump', 'year-dump', 'thank-year', 'city-moments', 'pop-grid', 'year-finale', 'wild-travel']);
const credits = new Set(['credits', 'year-finale', 'end-roll']);
// These references use the first photos before the main paced montage begins.
// Start the editable sequence after those opening appearances so a still is
// not shown twice at the cut from title card to montage.
const openingPhotos: Partial<Record<TemplateId, number>> = {
  'city-moments': 7, 'city-recap': 3, 'wild-travel': 3, 'love-film': 3, 'film-trip': 3, 'end-roll': 1,
};
const skippedOpeningCues: Partial<Record<TemplateId, readonly number[]>> = {
  'city-recap': [287, 301, 386],
  'wild-travel': [297, 374, 447],
  'film-trip': [231, 394, 448],
};

// Pulse measured on the actual edited tracks. Original photo cues can skip
// several beats; a video can still end on a beat inside one of those holds.
const pulses: Record<string,number> = {
  cinema:131.7, credits:128, 'love-film':106.87, 'here-with-me':68.8, 'wild-travel':112,
  'dtmf-grid':111.9, 'travel-record':122.28, 'photo-dump':108, 'pop-grid':103.4,
  'pop-grid:carefree':96, 'travel-2025':105.6, 'plane-window':98.93, 'city-recap':126.48,
  'city-moments':115, 'year-finale:0':70.2, 'year-finale:1':78.2, 'season-end':118.68,
  'end-roll':132.6, 'thank-year':71.6, 'retro-play':117.38,
};

function playableFrames(photo: ScenePhoto) {
  return videoDurationFrames(photo);
}

function proportionalFrames(total: number, weights: readonly number[]) {
  const weightTotal = weights.reduce((sum, weight) => sum + weight, 0);
  if (total <= 0 || weightTotal <= 0) return weights.map(() => 0);
  const exact = weights.map(weight => total * weight / weightTotal);
  const frames = exact.map(Math.floor);
  let remaining = total - frames.reduce((sum, value) => sum + value, 0);
  const order = exact.map((value, index) => ({ index, fraction: value - Math.floor(value) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (let i = 0; i < remaining; i++) {
    const index = order[i % order.length]!.index;
    frames[index] = frames[index]! + 1;
  }
  return frames;
}

function proportionalFramesWithMinimum(total: number, weights: readonly number[], minimums: readonly number[]) {
  const initial = proportionalFrames(total, weights);
  if (initial.every((frames, index) => frames >= minimums[index]!)) return initial;
  if (total < minimums.reduce((sum, minimum) => sum + minimum, 0)) return initial;

  const result = weights.map(() => 0);
  let remaining = total;
  let active = weights.map((_, index) => index);
  while (active.length) {
    const allocation = proportionalFrames(remaining, active.map(index => weights[index]!));
    const belowMinimum = active.filter((index, position) => allocation[position]! < minimums[index]!);
    if (!belowMinimum.length) {
      active.forEach((index, position) => { result[index] = allocation[position]!; });
      break;
    }
    for (const index of belowMinimum) {
      result[index] = minimums[index]!;
      remaining -= minimums[index]!;
    }
    active = active.filter(index => !belowMinimum.includes(index));
  }
  return result;
}

type Shot = { start: number; end: number; index: number; source: number; stop: number; transition: number; view: Scene };

// Follow mode always uses the track's own cue sheet. Adding pictures must
// leave the timing of every preceding picture unchanged.
function montageTiming(id: TemplateId, key: string, limit: number, alternateBpm?: number) {
  const map = scoreTimingFor(key);
  if (!map) return undefined;
  const sourceIntro = key === 'year-finale:1' ? 112 : openings[id] ?? 0;
  // Grid reveals have their own music cues before the first full-screen shot.
  const gridIntro = !alternateBpm && ['pop-grid', 'photo-dump'].includes(id);
  const intro = gridIntro ? map.find(([,src]) => src === sourceIntro)?.[0] ?? sourceIntro : sourceIntro;
  const skipped = new Set(skippedOpeningCues[id] ?? []);
  const cues = map.filter(([out, src]) => src > sourceIntro && out > intro + 4
    && (alternateBpm !== undefined || !skipped.has(out))).map(([out]) => out);
  if (id === 'photo-dump') {
    // The opening collage cuts to the title shot before the rapid montage.
    cues.splice(0, cues.findIndex(value => value >= 285));
  }
  if (alternateBpm) {
    const beat = FPS * 60 / alternateBpm;
    const steps = Math.max(1, Math.round(((cues[0] ?? intro + beat) - intro) / beat));
    cues.length = 0;
    for (let i = Math.round(intro / beat) + steps; i * beat < limit; i += steps) cues.push(Math.round(i * beat));
    if (Math.round((cues.at(-1) ?? intro) + steps * beat) === limit) cues.push(limit);
  }
  return { map, sourceIntro, intro, gridIntro, cues, bpm: alternateBpm ?? pulses[key] };
}

function templateLimit(base: Template, variant?: 0 | 1) {
  const sourceCount = sourceMediaCount(base.id, variant) ?? 6;
  return Math.max(MINUTE_LIMIT, base.frames(sourceCount));
}

function trackFor(id: TemplateId, a: NonNullable<Scene['adjustment']>) {
  const key = id === 'year-finale' ? id + ':' + (a.variant ?? 0)
    : id === 'pop-grid' && a.music === 'carefree' ? 'pop-grid:carefree' : id;
  const matched = !a.music && !!availableMatchedMusic(id,a);
  const native = originalScore.has(id) && (!a.music || a.music === 'original');
  const bpm = a.music && songPulse(a.music, id);
  if (matched || native || key === 'pop-grid:carefree') return {key, matched, native, bpm: undefined};
  if (bpm) return {key, matched, native, bpm};
}

/** Still-image limit for the current schedule, including native reference slots. */
export function photoCapacity(base: Template, scene: Scene): number | undefined {
  const a = scene.adjustment;
  if (!a) return undefined;
  const reference = referenceCadenceFor(base.id);
  if (reference) return referencePhotoCapacity(reference, base.frames(reference.slots));
  if (scene.localAudio) return undefined;
  if (!(a.lengthMode === 'minute' || (!a.lengthMode && a.option === 3))) return undefined;
  if (base.id === 'keep-smiling') return 24;
  const limit = templateLimit(base, a.variant);
  const sourceCount = sourceMediaCount(base.id, a.variant);
  if (sourceCount !== undefined && scene.photos.length > sourceCount
    && base.id !== 'calling' && base.id !== 'camera-roll') return undefined;
  const track = trackFor(base.id,a);
  if (!track) return undefined;
  if (track.matched && base.id === 'calling') return callingPhotoCapacity();
  if (track.matched && base.id === 'camera-roll') return matchedCameraRollPhotoCapacity(a.cameraPace);
  if (track.matched && base.id === 'month-book') return monthBookPhotoCapacity();
  if (track.native && base.id === 'year-dump') return yearDumpPhotoCapacity();
  // The storyboard has fixed slots whatever music is chosen.
  if (base.id === 'photo-dump') return photoDumpPhotoCapacity();
  const capacity = layoutCapacity(base,scene);
  if (capacity !== undefined) return capacity;
  const timing = montageTiming(base.id,track.key,limit,track.bpm);
  return timing && timing.cues.length + Math.max(Number(heroOpener.has(base.id)), openingPhotos[base.id] ?? 0);
}

function montage(base: Template, scene: Scene, key: string, alternateBpm?: number): Template | undefined {
  const {photos, templateId:id} = scene;
  const limit = templateLimit(base, scene.adjustment?.variant);
  const timing = montageTiming(id,key,limit,alternateBpm);
  if (!timing) return undefined;
  const {map, sourceIntro, intro, gridIntro, cues, bpm} = timing;
  const first = Math.min(photos.length, Math.max(
    heroOpener.has(id) && !photos[0]?.samples ? 1 : 0,
    openingPhotos[id] ?? 0,
  ));

  const shots: Shot[] = [];
  let time = intro;
  let clipped = false;
  for (let index = first; index < photos.length && time < limit; index++) {
    const length = playableFrames(photos[index]!);
    // Use the next original music cue. Long shots may have a sparse cue list,
    // so avoid padding a finished clip for multiple seconds.
    // A clip can finish just before the next authored cue. Skip that cue
    // if it would flash the following still for less than half a beat.
    const afterVideo = index > first && playableFrames(photos[index - 1]!) > 0;
    const minHold = !length && afterVideo && bpm ? Math.round(FPS * 30 / bpm) : 1;
    if (time + minHold > limit || (!length && time >= (cues.at(-1) ?? 0))) break;
    let end = cues.find(t => t >= time + Math.max(minHold, length)) ?? limit;
    if (length && bpm) {
      const period = FPS * 60 / bpm;
      const previousCue = cues.findLast(cue => cue <= time + length) ?? intro;
      const nextBeat = previousCue + Math.ceil((time + length - previousCue) / period) * period;
      end = Math.min(end, Math.round(nextBeat));
    } else if (length && end - time - length > FPS) {
      end = Math.min(time + length, limit);
    }
    clipped = time + length > limit;
    shots.push({start:time, end, index, source:0, stop:0, transition:0, view:scene});
    time = end;
  }
  if (id === 'photo-dump' && shots.length) {
    // Preserve the storyboard's 89-item ceiling. The collage has twelve separate
    // slots, so later stills receive any spare full-screen frames to balance it.
    const period = FPS * 60 / (bpm ?? 108);
    const items = photos.slice(first, Math.min(photos.length, 89)).map((photo, offset) => ({
      index: first + offset,
      length: playableFrames(photo),
    }));
    const stillCount = items.filter(item => item.length === 0).length;
    const videos = items.filter(item => item.length > 0);
    const sourceVideoFrames = videos.reduce((total, item) => total + item.length, 0);
    const minimumStillFrames = stillCount ? Math.max(1, Math.floor(period)) : 0;
    const targetEnd = Math.min(limit, Math.max(time, intro + sourceVideoFrames + stillCount * minimumStillFrames));
    const frameBudget = Math.max(0, targetEnd - intro);
    const videoBudget = Math.max(0, frameBudget - stillCount * minimumStillFrames);
    const videoDurations = new Map<number, number>();
    if (sourceVideoFrames > videoBudget) {
      const allocation = proportionalFramesWithMinimum(
        videoBudget,
        videos.map(item => item.length),
        videos.map(item => Math.min(item.length, 8)),
      );
      videos.forEach((item, index) => videoDurations.set(item.index, allocation[index]!));
    } else {
      const desired = videos.map(item => Math.max(item.length, Math.round(Math.ceil(item.length / period - 1e-9) * period)));
      const padding = desired.map((frames, index) => frames - videos[index]!.length);
      const paddingTotal = padding.reduce((total, frames) => total + frames, 0);
      const paddingBudget = Math.min(paddingTotal, videoBudget - sourceVideoFrames);
      const allocation = proportionalFrames(paddingBudget, padding);
      videos.forEach((item, index) => videoDurations.set(item.index, item.length + allocation[index]!));
    }
    const assignedVideoFrames = [...videoDurations.values()].reduce((total, frames) => total + frames, 0);
    const stillBudget = Math.max(0, frameBudget - assignedVideoFrames);
    const eachStill = stillCount ? Math.floor(stillBudget / stillCount) : 0;
    const extraStills = stillCount ? stillBudget % stillCount : 0;
    let cursor = intro;
    let stillIndex = 0;
    shots.length = 0;
    clipped = false;
    if (items.length < photos.length - first) clipped = true;
    for (const item of items) {
      const start = cursor;
      const length = item.length
        ? videoDurations.get(item.index) ?? 0
        : eachStill + (stillIndex++ >= stillCount - extraStills ? 1 : 0);
      const end = Math.min(limit, start + length);
      const shotLength = end - start;
      if (shotLength < 1) {
        clipped = true;
        break;
      }
      shots.push({ start, end, index: item.index, source: 0, stop: 0, transition: 0, view: scene });
      if (item.length && shotLength < item.length) clipped = true;
      cursor = end;
    }
    if (shots.length < items.length) clipped = true;
    time = cursor;
  }
  // With a single opener there is no montage yet. Falling through would
  // repeat the opener across the entire 60-second soundtrack.
  if (!shots.length && first === photos.length && first > 0)
    return { ...base, frames: () => intro, durationFor: () => intro / FPS };
  if (!shots.length) return undefined;
  // Extra photos remain editable but must never leak into an opening or
  // a crossfade as the previous image from a wrapped native shot.
  const used = first + shots.length;
  const montageScene = { ...scene, fixedCadence: true, photos: photos.slice(0,used) };
  const openingScene = used >= 6 ? montageScene : { ...scene, fixedCadence: true };
  const nativeEnd = base.frames(used);
  // Read the renderer's actual slots, including any count-dependent splits.
  // Choose a whole native shot per asset so intro/outro and camera paths survive.
  const slots: {start:number; index:number}[] = [];
  const byId = new Map(photos.map((photo,i) => [photo.id,i]));
  for (let f = sourceIntro; f < nativeEnd; f++) {
    const request = base.assetsAt(f, montageScene)[0];
    const index = request && byId.get(request.id);
    if (index !== undefined && index !== slots.at(-1)?.index) slots.push({start:f,index});
  }
  if (!slots.length) return undefined;
  shots.forEach((shot,i) => {
    const slot = shots.length === 1 ? slots.length - 1 : Math.round(i * (slots.length - 1) / (shots.length - 1));
    const native = slots[slot]!;
    shot.source = native.start;
    shot.stop = slots[slot+1]?.start ?? nativeEnd;
    shot.view = sceneAtPhotoOffset(montageScene, shot.index - native.index);
    const previousId = photos[Math.max(0, shot.index - 1)]!.id;
    const currentId = photos[shot.index]!.id;
    const startsWithCut = (frame: number) => {
      const requests = base.assetsAt(frame, shot.view);
      return requests.length === 2
        && requests.some(request => request.id === currentId)
        && requests.some(request => request.id === previousId);
    };
    if (startsWithCut(shot.source)) {
      while (shot.source + shot.transition < shot.stop && startsWithCut(shot.source + shot.transition)) {
        shot.transition++;
      }
    }
  });
  const total = time;
  function position(frame: number) {
    if (frame < intro) {
      const native = gridIntro ? scoreSourceFrameAt(map, frame, sourceIntro - 1) ?? frame : frame;
      const sample = (assetId: string) => {
        const index = byId.get(assetId);
        const photo = index === undefined ? undefined : photos[index];
        if (!photo?.samples) return undefined;
        return sampleAtVideoFrame(photo, native);
      };
      return { native, view: openingScene, sample };
    }
    const shot = shots.find(s => frame < s.end) ?? shots.at(-1)!;
    const elapsed = frame - shot.start;
    const outputSpan = shot.end - shot.start;
    const sourceSpan = shot.stop - shot.source;
    const fadeSource = Math.min(shot.transition, sourceSpan);
    const fadeOutput = Math.min(fadeSource, outputSpan);
    const sourceOffset = fadeOutput > 0 && outputSpan > fadeOutput
      ? elapsed < fadeOutput
        ? elapsed * fadeSource / fadeOutput
        : fadeSource + (elapsed - fadeOutput) * (sourceSpan - fadeSource) / (outputSpan - fadeOutput)
      : elapsed / outputSpan * sourceSpan;
    const native = Math.min(shot.stop - 1, shot.source + sourceOffset);
    const sample = (assetId:string) => {
      const photo = photos[byId.get(assetId)!];
      if (!photo?.samples) return undefined;
      if (photo !== photos[shot.index])
        return byId.get(assetId)! > shot.index ? 0 : photo.samples - 1;
      return sampleAtVideoFrame(photo, frame - shot.start, FPS, Math.max(1, playableFrames(photo)) / FPS);
    };
    return {native,view:shot.view,sample};
  }
  return {
    ...base, frames:()=>total, durationFor:()=>total/FPS,
    paced:{used,clipped},
    assetsAt(frame) {
      const {native,view,sample} = position(frame);
      return base.assetsAt(native,view).map(r => ({...r,sample:(frame < intro ? r.sample : undefined) ?? sample(r.id) ?? r.sample}));
    },
    draw(ctx,frame,_scene,get,pixelScale = 1) {
      const {native,view,sample} = position(frame);
      const display = credits.has(id) && frame >= intro
        ? {...view, creditFrame:intro + (frame-intro)*(nativeEnd-1-intro)/Math.max(1,total-1-intro)}
        : view;
      base.draw(ctx,native,display,(assetId,tier,requestedSample) => get(assetId,tier,(frame < intro ? requestedSample : undefined) ?? sample(assetId) ?? requestedSample),pixelScale);
    },
  };
}

/** Hold only a sub-beat remainder so a full-capacity cut meets its native or minute ceiling. */
function finishShortTail(base: Template, scene: Scene, cut: Template, fixedCount?: number): Template {
  const adjustment = scene.adjustment;
  if (fixedCount !== undefined || scene.localAudio || !adjustment ||
      !(adjustment.lengthMode === 'minute' || (!adjustment.lengthMode && adjustment.option === 3))) return cut;
  const limit = templateLimit(base, adjustment.variant);
  const sourceFrames = Math.max(1, Math.ceil(cut.frames(scene.photos.length)));
  if (sourceFrames >= limit) return cut;
  const key = base.id === 'year-finale' ? `${base.id}:${adjustment.variant ?? 0}`
    : base.id === 'pop-grid' && adjustment.music === 'carefree' ? 'pop-grid:carefree' : base.id;
  const beatFrames = pulses[key] ? FPS * 60 / pulses[key]! : FPS / 2;
  if (limit - sourceFrames > beatFrames) return cut;
  const finalFrame = sourceFrames - 1;
  return {
    ...cut,
    frames: () => limit,
    durationFor: () => limit / FPS,
    assetsAt: (frame, current) => cut.assetsAt(Math.min(finalFrame, frame), current),
    draw: (ctx, frame, current, get, pixelScale = 1) => cut.draw(ctx, Math.min(finalFrame, frame), current, get, pixelScale),
  };
}

/** Use exactly the same ordered material and duration for preview and export. */
export function editorTemplate(base:Template, scene:Scene):Template {
  const fixedCount = fixedMusicPhotoCount(base.id, scene.adjustment?.variant);
  if (fixedCount !== undefined && scene.photos.length > fixedCount) {
    scene = { ...scene, photos: scene.photos.slice(0, fixedCount) };
  }
  const a = scene.adjustment;
  const {id} = base;
  const reference = referenceCadenceFor(id);
  // New local references preview only filled slots even after a duration
  // change. Their gallery preview still keeps the full reference runtime.
  const count = scene.photos.length;
  if (count && base.partialFrames && (a?.lengthMode === 'original' || reference?.plainExtension)) {
    const end = base.partialFrames(count);
    if (end !== undefined) return finishShortTail(base, scene, { ...base, frames: () => end, durationFor: () => end / FPS }, fixedCount);
  }
  // The two vertical cinema references own a precise count-based timeline.
  // Preserve their cut points and appended-photo cadence instead of applying
  // the generic fixed-duration speed mapper.
  if (id === 'cinema-memories' || id === 'cinema-2026') return finishShortTail(base, scene, base, fixedCount);
  // The grid story schedules any photo count itself, on the matched track's beat.
  if (id === 'dtmf-grid') return finishShortTail(base, scene, base, fixedCount);
  if (id === 'keep-smiling') return finishShortTail(base, scene, smilingCut(count, a?.lengthMode ?? 'original', scene), fixedCount);
  if (reference) return finishShortTail(base, scene, extendReference(base, scene, reference), fixedCount);
  const sourceCount = sourceMediaCount(id, a?.variant);
  if (sourceCount !== undefined && scene.photos.length > sourceCount
    && a?.lengthMode === 'minute' && !scene.localAudio) {
    if (id === 'calling') return finishShortTail(base, scene, callingExtended(scene), fixedCount);
    const popGridUsesOriginal = id !== 'pop-grid' || a.music === undefined || a.music === 'original';
    if (id !== 'camera-roll' && popGridUsesOriginal) {
      return finishShortTail(base, scene, appendNativeBeats(base, scene, sourceCount), fixedCount);
    }
  }
  const fallback = () => atSpeed(base,a?.speed,a?.option,a?.lengthMode,a);
  if (!a || !scene.photos.length || scene.localAudio ||
    !(a.lengthMode === 'minute' || (!a.lengthMode && a.option === 3))) return finishShortTail(base, scene, fallback(), fixedCount);
  const track = trackFor(id,a);
  if (!track) return finishShortTail(base, scene, fallback(), fixedCount);
  const { key, matched, native, bpm } = track;
  if (matched && id === 'calling') return finishShortTail(base, scene, callingOnBeat(scene.photos), fixedCount);
  if (matched && id === 'camera-roll') return finishShortTail(base, scene, cameraRollOnBeat(base,scene), fixedCount);
  if (matched && id === 'month-book') return finishShortTail(base, scene, monthBookOnBeat(base,scene), fixedCount);
  if (native && id === 'year-dump') return finishShortTail(base, scene, yearDumpOnBeat(base,scene), fixedCount);
  if (native && id === 'photo-dump') return finishShortTail(base, scene, photoDumpOnBeat(base,scene), fixedCount);
  if (bpm) return finishShortTail(base, scene, layoutOnBeat(base,scene) ?? montage(base,scene,key,bpm) ?? fallback(), fixedCount);
  return finishShortTail(base, scene, montage(base,scene,key) ?? fallback(), fixedCount);
}
