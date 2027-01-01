import { templates } from './registry';
import { videoLayout } from './video-slots';
import { smilingCut } from './local/keep-smiling';
import { moonCut } from './local/to-the-moon/template';
import { CAPACITY as MOON_CAPACITY } from './local/to-the-moon/storyboard';
import { FPS } from '../core/timeline';
import { availableMatchedMusic } from '../media/matched-music';
import { atSpeed } from './adjustments';
import { isMatchedCameraRoll, matchedCameraRollPhotoCapacity } from './camera-roll-pace';
import { callingExtended, callingOnBeat, callingPhotoCapacity } from './calling';
import type { Scene, ScenePhoto, Template, TemplateId, VideoEdit } from './contract';
import { layoutCapacity, layoutOnBeat, songPulse } from './layout-beats';
import { cameraRollOnBeat } from './local/camera-roll';
import { aliveLyricPhotoCapacity } from './local/alive-lyric-core';
import { monthBookOnBeat, monthBookPhotoCapacity } from './local/month-book';
import { planeWindowOnBeat } from './local/plane-window';
import { RECORD_OPENING_PHOTOS, travelRecordOnBeat } from './local/travel-record';
import { RETRO_PLAYER_START, RETRO_SERIES_START } from './local/retro-play';
import { yearDumpOnBeat, yearDumpPhotoCapacity } from './local/year-dump';
import { photoDumpOnBeat, photoDumpPhotoCapacity } from './local/photo-dump';
import { sceneAtPhotoOffset, scoreSourceFrameAt, scoreTimingFor } from './score-timing';
import { sourceMediaCount } from './media-requirements';
import { appendNativeBeats } from './native-extension';
import { extendReference, referenceCadenceFor, referencePhotoCapacity } from './reference-extension';
import { fixedMusicPhotoCount } from './fixed-music';
import { sampleAtVideoFrame, videoDurationFrames } from './shared/video-timing';

const MINUTE_LIMIT = 60 * FPS;
const nativeOverMinuteMediaCounts: Partial<Record<TemplateId, number>> = {
  'city-moments': 34,
  'thank-year': 61,
};
// Native frames before the full-screen sequence. Grid reveals, captions and
// interactive opening scenes have their own clocks and do not consume a clip.
const openings: Partial<Record<TemplateId, number>> = {
  cinema: 446, credits: 151, 'love-film': 267, 'wild-travel': 198,
  'travel-record': 148, 'photo-dump': 186, 'film-trip': 162, 'pop-grid': 147,
  'travel-2025': 120, 'plane-window': 259, 'city-recap': 180, 'city-moments': 140, 'year-finale': 116,
  'season-end': 170, 'thank-year': 164, 'retro-play': RETRO_SERIES_START, 'end-roll': 171,
};
const heroOpener = new Set(['credits', 'year-finale', 'retro-play', 'thank-year']);
const originalScore = new Set(['photo-dump', 'year-dump', 'thank-year', 'city-moments', 'pop-grid', 'year-finale', 'wild-travel']);
const credits = new Set(['credits', 'year-finale', 'end-roll']);
// These references use the first photos before the main paced montage begins.
// Start the editable sequence after those opening appearances so a still is
// not shown twice at the cut from title card to montage.
const openingPhotos: Partial<Record<TemplateId, number>> = {
  'city-recap': 9, 'wild-travel': 3, 'love-film': 3, 'film-trip': 3,
  'travel-record': RECORD_OPENING_PHOTOS,
  'city-moments': 7, 'end-roll': 1, 'plane-window': 1, 'travel-2025': 5,
};
const skippedOpeningCues: Partial<Record<TemplateId, readonly number[]>> = {
  'city-recap': [187, 287, 301, 386],
  'wild-travel': [297, 374, 447],
  'film-trip': [231, 394, 448],
  'travel-2025': [728, 1283],
};

// Pulse measured on the actual edited tracks. Original photo cues can skip
// several beats; a video can still end on a beat inside one of those holds.
const pulses: Record<string,number> = {
  cinema:131.7, credits:128, 'love-film':106.87, 'here-with-me':68.8, 'wild-travel':112,
  'dtmf-grid':111.9, 'travel-record':122.28, 'photo-dump':108, 'pop-grid':103.4,
  'pop-grid:carefree':96, 'travel-2025':105.6, 'plane-window':98.93, 'city-recap':126.48,
  'city-moments':115, 'year-finale:0':70.2, 'year-finale:1':78.2, 'season-end':118.68,
  'end-roll':132.6, 'thank-year':71.6, 'retro-play':117.38,
  'alive-condensed-wide':175, 'alive-serif-wide':175, 'alive-lyric':175, 'alive-ghost':180,
};

function playableFrames(photo: ScenePhoto) {
  return videoDurationFrames(photo);
}

type Shot = { start: number; end: number; index: number; source: number; stop: number; transition: number; view: Scene };

// Follow mode always uses the track's own cue sheet. Adding pictures must
// leave the timing of every preceding picture unchanged.
function montageTiming(id: TemplateId, key: string, limit: number, alternateBpm?: number) {
  const map = scoreTimingFor(key);
  if (!map) return undefined;
  const sourceIntro = key === 'year-finale:1' ? 112 : openings[id] ?? 0;
  // Grid reveals have their own music cues before the first full-screen shot.
  const gridIntro = !alternateBpm && id === 'pop-grid';
  const intro = gridIntro ? map.find(([,src]) => src === sourceIntro)?.[0] ?? sourceIntro : sourceIntro;
  const skipped = new Set(skippedOpeningCues[id] ?? []);
  const cues = map.filter(([out, src]) => src > sourceIntro && out > intro + 4
    && (alternateBpm !== undefined || !skipped.has(out))).map(([out]) => out);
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
  if (base.id === 'travel-journal' &&
      (a.lengthMode === 'original' || a.lengthMode === 'minute' || (!a.lengthMode && a.option === 3))) return 28;
  const reference = referenceCadenceFor(base.id);
  if (reference) return referencePhotoCapacity(reference, base.frames(reference.slots));
  if (scene.localAudio) return undefined;
  if (!(a.lengthMode === 'minute' || (!a.lengthMode && a.option === 3))) return undefined;
  if (base.id === 'keep-smiling') return 24;
  if (base.id === 'to-the-moon') return MOON_CAPACITY;
  // Alive lyric designs own their minute schedule. Capacities match the
  // assetsAt probe behind the guides: condensed shows 39 distinct stills
  // (collage tiles included); ghost fills its full 207-shot schedule.
  if (base.id === 'alive-condensed-wide') return aliveLyricPhotoCapacity('condensed');
  if (base.id === 'alive-ghost') return aliveLyricPhotoCapacity('ghost');
  if (base.id === 'alive-serif-wide') return aliveLyricPhotoCapacity('serif');
  if (base.id === 'alive-lyric') return aliveLyricPhotoCapacity('lyric');
  if (base.id === 'photo-dump') return photoDumpPhotoCapacity();
  // Native beats fill the minute with 107 photos (guides: 35-107); the cue count is not the cap.
  if (base.id === 'season-end') return 107;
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
    // Retro Play cuts every four beats, so half a beat there reads as a flash.
    const minHold = !length && afterVideo && bpm ? Math.round(FPS * (id === 'retro-play' ? 60 : 30) / bpm) : 1;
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
  // With a single opener there is no montage yet. Falling through would
  // repeat the opener across the entire 60-second soundtrack.
  if (!shots.length && first === photos.length && first > 0)
    return { ...base, frames: () => intro, durationFor: () => intro / FPS };
  if (!shots.length) return undefined;
  if (id === 'travel-record')
    return { ...travelRecordOnBeat(base, shots.map(shot => shot.start), time), paced: { used: first + shots.length, clipped } };
  if (id === 'plane-window')
    return { ...planeWindowOnBeat(shots.map(shot => shot.start), time), paced: { used: first + shots.length, clipped: clipped || first + shots.length < photos.length } };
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
    const authored = base.montageSlot?.(i, shot.start, shot.end - shot.start);
    const slot = authored !== undefined ? Math.max(0, slots.findIndex(s => s.start === authored))
      : shots.length === 1 ? slots.length - 1 : Math.round(i * (slots.length - 1) / (shots.length - 1));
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
      const display = id === 'film-trip'
        ? { ...view, outputFrame: frame, remainingFrames: total - frame }
        : credits.has(id) && frame >= intro
        ? {...view, creditFrame:intro + (frame-intro)*(nativeEnd-1-intro)/Math.max(1,total-1-intro)}
        // A clip can lengthen the series page. Count player time from where that page ends.
        : id === 'retro-play' ? {...view, outputFrame:frame - shots[0]!.end + RETRO_PLAYER_START, remainingFrames:total - frame}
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
function photoTemplate(base:Template, scene:Scene):Template {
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
  const nativeOverMinuteCount = nativeOverMinuteMediaCounts[id];
  if (nativeOverMinuteCount === count && !scene.localAudio &&
      (a?.lengthMode === 'minute' || (!a?.lengthMode && a?.option === 3))) return base;
  if (count && base.partialFrames && (a?.lengthMode === 'original' || reference?.plainExtension)) {
    const end = base.partialFrames(count);
    if (end !== undefined) return finishShortTail(base, scene, { ...base, frames: () => end, durationFor: () => end / FPS }, fixedCount);
  }
  // Travel journal owns a fixed, count-aware 26–28 shot timeline. Its two
  // internal source cuts cannot use the generic reference extension, which
  // assumes every photo after the first 26 is appended after the source.
  if (id === 'travel-journal' &&
      (a?.lengthMode === 'original' || a?.lengthMode === 'minute' || (!a?.lengthMode && a?.option === 3))) return base;
  // The two vertical cinema references own a precise count-based timeline.
  // Preserve their cut points and appended-photo cadence instead of applying
  // the generic fixed-duration speed mapper.
  if (id === 'cinema-memories' || id === 'cinema-2026') return finishShortTail(base, scene, base, fixedCount);
  // The grid story schedules any photo count itself, on the matched track's beat.
  if (id === 'dtmf-grid') return finishShortTail(base, scene, base, fixedCount);
  // Alive lyric designs schedule every count themselves on their own beat grid
  // (175 BPM, ghost 180); never route them through generic extension or montage.
  if (id === 'alive-condensed-wide' || id === 'alive-ghost' || id === 'alive-serif-wide' || id === 'alive-lyric') {
    if (a?.lengthMode === 'minute' || a?.lengthMode === 'original' || !a?.lengthMode) {
      return finishShortTail(base, scene, base, fixedCount);
    }
  }
  // Owns its cuts up to the minute, on the beats of the full song.
  if (id === 'to-the-moon') return moonCut(count);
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

const videoBpm: Partial<Record<TemplateId, number>> = {
  calling: 134, 'month-book': 100, pairs: 152, 'keep-smiling': 126,
};
const layouts = new WeakMap<Scene, ReturnType<typeof videoLayout>>();

function layoutFor(base: Template, scene: Scene) {
  const cached = layouts.get(scene);
  if (cached && base === templates[scene.templateId]) return cached;
  const still = { ...scene, photos: scene.photos.map(p => p.samples
    ? { ...p, samples: undefined, videoSeconds: undefined, videoEdit: undefined } : p) };
  const cut = photoTemplate(base, still);
  const id = base.id;
  const track = scene.adjustment && trackFor(id, scene.adjustment);
  const bpm = id === 'camera-roll' && isMatchedCameraRoll(scene.adjustment) ? 116
    : track?.bpm ?? pulses[track?.key ?? id] ?? videoBpm[id];
  const beat = bpm ? FPS * 60 / bpm : referenceCadenceFor(id)?.step ?? 0;
  const fixed = scene.localAudio || fixedMusicPhotoCount(id, scene.adjustment?.variant) !== undefined
    || ['year-dump', 'travel-journal', 'minute-vlog'].includes(id);
  const layout = videoLayout(cut, still, scene, beat, fixed ? 0 : MINUTE_LIMIT);
  if (base === templates[scene.templateId]) layouts.set(scene, layout);
  return layout;
}

export function editorTemplate(base: Template, scene: Scene): Template {
  if (!scene.photos.some(p => p.samples)) return photoTemplate(base, scene);
  return layoutFor(base, scene).render();
}

export function videoEditInfo(scene: Scene, id: string, edit?: VideoEdit) {
  return layoutFor(templates[scene.templateId], scene).info(id, edit);
}
