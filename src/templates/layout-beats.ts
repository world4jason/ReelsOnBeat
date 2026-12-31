import { FPS, MAX_PHOTOS } from '../core/timeline';
import type { AssetLookup, Scene, ScenePhoto, Template } from './contract';
import { sampleAtVideoFrame } from './shared/video-timing';

const MAX_FRAMES = 60 * FPS;
const PULSE_BY_MUSIC: Readonly<Record<string, number>> = {
  carefree: 96,
  inspired: 118,
  dreams: 152,
};

export function songPulse(music: string, id?: Template['id']): number | undefined {
  // Measured from the two original layout soundtracks bundled with the app.
  if (music === 'original' && id === 'portal') return 107.7;
  if (music === 'original' && id === 'mosaic') return 152;
  return PULSE_BY_MUSIC[music];
}

type Marker = { source: number; output: number; ids: string[]; addedIds: string[]; signature: string };
type MediaPhoto = ScenePhoto & { videoSeconds?: number };

const onBeatIds = new Set(['nest', 'pairs', 'pile', 'rollover', 'sticker', 'portal', 'mosaic']);
const capacityCache = new Map<string, number>();

/** Largest still count that this layout can show before its 60 s pulse budget. */
export function layoutCapacity(base: Template, scene: Scene): number | undefined {
  if (!onBeatIds.has(base.id)) return undefined;
  const bpm = songPulse(scene.adjustment?.music ?? '', base.id);
  if (!bpm) return undefined;
  const key = `${base.id}:${bpm}`;
  const cached = capacityCache.get(key);
  if (cached !== undefined) return cached;

  const maximum = Math.min(MAX_PHOTOS, Math.floor((MAX_FRAMES * bpm) / (FPS * 60)));
  const example = scene.photos[0] ?? { id: 'capacity', aspect: 1, caption: '', cutout: false };
  let capacity = 0;
  for (let count = 1; count <= maximum; count++) {
    const photos = Array.from({ length: count }, (_, index) => ({
      ...example, id: `capacity-${index}`, samples: undefined, videoSeconds: undefined, cutout: false,
    }));
    const probe = buildLayoutOnBeat(base, { ...scene, photos, pairGroups: undefined });
    if (!probe || probe.paced?.used !== count) break;
    capacity = count;
  }
  capacityCache.set(key, capacity);
  return capacity;
}

function itemBeats(photo: MediaPhoto, beatFrames: number) {
  const seconds = photo.videoSeconds ?? 0;
  return Math.max(1, Math.ceil(seconds > 0 ? seconds / (beatFrames / FPS) : 1));
}

function rolloverOnBeat(base: Template, scene: Scene, beatFrames: number): Template {
  const photos = scene.photos as readonly MediaPhoto[];
  const starts: number[] = [];
  let totalBeats = 0;
  let total = 0;
  let clipped = false;
  for (const photo of photos) {
    if (total >= MAX_FRAMES) break;
    starts.push(Math.round(totalBeats * beatFrames));
    const nextBeats = totalBeats + itemBeats(photo, beatFrames);
    const nextFrame = Math.round(nextBeats * beatFrames);
    if (nextFrame > MAX_FRAMES && photo.samples && photo.videoSeconds) clipped = true;
    totalBeats = nextBeats;
    total = Math.min(MAX_FRAMES, nextFrame);
  }
  const used = starts.length;
  const duration = Math.max(1, total);
  const sourceTotal = Math.max(1, base.frames(photos.length));
  const photoAt = (frame: number) => {
    let index = starts.findLastIndex((start) => start <= frame);
    if (index < 0) index = 0;
    const sourceFrame = Math.round(frame * (sourceTotal - 1) / Math.max(1, duration - 1));
    const sourceId = base.assetsAt(sourceFrame, scene)[0]?.id;
    const slot = Math.max(0, scene.photos.findIndex((photo) => photo.id === sourceId));
    const visible = photos[index]!;
    const viewed = [...scene.photos];
    viewed[slot] = visible;
    return { sourceFrame, scene: { ...scene, photos: viewed }, photo: visible, started: starts[index]! };
  };
  const sampleAt = (photo: MediaPhoto, frame: number, started: number) => {
    if (!photo.samples || !photo.videoSeconds) return undefined;
    return Math.min(photo.samples - 1, Math.floor(Math.max(0, frame - started) / (photo.videoSeconds * FPS) * photo.samples));
  };
  const at = (frame: number) => photoAt(Math.min(duration - 1, Math.max(0, frame)));
  return {
    ...base,
    frames: () => duration,
    durationFor: () => duration / FPS,
    paced: { used, clipped },
    assetsAt: (frame) => {
      const state = at(frame);
      const sample = sampleAt(state.photo, frame, state.started);
      return base.assetsAt(state.sourceFrame, state.scene).map((request) =>
        sample === undefined ? request : request.id === state.photo.id ? { ...request, sample } : request);
    },
    draw: (ctx, frame, _currentScene, assets, pixelScale = 1) => {
      const state = at(frame);
      const sample = sampleAt(state.photo, frame, state.started);
      const get: AssetLookup = (id, tier, requestedSample) =>
        assets(id, tier, id === state.photo.id ? sample ?? requestedSample : requestedSample);
      base.draw(ctx, state.sourceFrame, state.scene, get, pixelScale);
    },
  };
}

/** Keep the template's visual states and move their boundaries onto whole song beats. */
function buildLayoutOnBeat(base: Template, scene: Scene): Template | undefined {
  const pulse = songPulse(scene.adjustment?.music ?? '', base.id);
  if (!pulse || !onBeatIds.has(base.id) || scene.photos.length === 0) return undefined;

  const beatFrames = (60 / pulse) * FPS;
  if (base.id === 'rollover') return rolloverOnBeat(base, scene, beatFrames);

  const sourceTotal = Math.max(1, Math.round(base.frames(scene.photos.length)));
  const photoById = new Map(scene.photos.map((photo) => [photo.id, photo as MediaPhoto]));
  const markers: Marker[] = [];
  let previousSignature = '';
  let previousIds = new Set<string>();

  for (let frame = 0; frame < sourceTotal; frame++) {
    const requests = base.assetsAt(frame, scene);
    const signature = requests.map(({ id, tier }) => `${id}:${tier}`).join('|');
    if (frame !== 0 && signature === previousSignature) continue;
    const ids = [...new Set(requests.map(({ id }) => id))];
    const addedIds = ids.filter((id) => !previousIds.has(id));
    markers.push({ source: frame, output: 0, ids, addedIds, signature });
    previousSignature = signature;
    previousIds = new Set(ids);
  }
  if (markers.length === 0) return undefined;

  // A sticker that returns in the original pattern needs another beat. Other
  // layouts keep only the first appearance of each upload, as before.
  const firstSeen = new Set<string>();
  const timingMarkers = markers.filter((marker) => {
    const newIds = marker.ids.filter((id) => !firstSeen.has(id));
    newIds.forEach((id) => firstSeen.add(id));
    if (base.id === 'sticker') return marker.addedIds.length > 0;
    marker.addedIds = newIds;
    return newIds.length > 0;
  });

  const scheduledVideoIds = new Set<string>();
  const mediaDuration = (marker: Marker) => {
    const videos = marker.addedIds.filter((id) => {
      const isNewVideo = (photoById.get(id)?.videoSeconds ?? 0) > 0 && !scheduledVideoIds.has(id);
      if (isNewVideo) scheduledVideoIds.add(id);
      return isNewVideo;
    });
    return Math.max(0, ...videos.map((id) => photoById.get(id)?.videoSeconds ?? 0));
  };

  // Resolve each state to a beat. A still retains the original spacing rounded to
  // a whole beat. A video gets enough whole beats to play its imported duration.
  const scheduledStillIds = new Set<string>();
  const sourceDurations = timingMarkers.map((marker, index) => {
    const nextSource = timingMarkers[index + 1]?.source ?? sourceTotal;
    const naturalSeconds = Math.max(1 / FPS, (nextSource - marker.source) / FPS);
    const newStills = marker.ids.filter((id) => !scheduledStillIds.has(id) &&
      (photoById.get(id)?.videoSeconds ?? 0) <= 0);
    newStills.forEach((id) => scheduledStillIds.add(id));
    return { naturalSeconds: base.id === 'sticker' && index === timingMarkers.length - 1
      ? beatFrames / FPS : naturalSeconds, videoSeconds: mediaDuration(marker), stillCount: newStills.length };
  });
  const firstBeat = Math.max(0, Math.round((timingMarkers[0]!.source / FPS) / (beatFrames / FPS)));
  timingMarkers[0]!.output = Math.round(firstBeat * beatFrames);
  const startOutput = timingMarkers[0]!.output;
  let total = timingMarkers[0]!.output;
  let cumulativeBeats = 0;
  let usedIds = new Set<string>();
  let clipped = false;
  const videoHolds = new Map<number, number>();
  let clippedOnVideo = false;

  for (let index = 0; index < timingMarkers.length; index++) {
    const marker = timingMarkers[index]!;
    for (const id of marker.ids) usedIds.add(id);
    const { naturalSeconds, videoSeconds, stillCount } = sourceDurations[index]!;
    const requestedSeconds = videoSeconds > 0 ? videoSeconds : naturalSeconds;
    const beats = Math.max(1, videoSeconds > 0
      ? stillCount + Math.ceil(videoSeconds / (beatFrames / FPS))
      : stillCount);
    cumulativeBeats += beats;
    const nextOutput = startOutput + Math.round(cumulativeBeats * beatFrames);
    if (videoSeconds > 0) {
      // The first frame of a zoom or tile reveal can still hide the new
      // picture. Finish its entrance without crossing the next layer change.
      const advance = base.id === 'nest' || base.id === 'mosaic' || base.id === 'portal';
      const last = (timingMarkers[index + 1]?.source ?? sourceTotal) - 1;
      videoHolds.set(marker.output, advance ? Math.max(marker.source, last) : marker.source);
    }
    if (videoSeconds > 0 && nextOutput >= MAX_FRAMES) clippedOnVideo = true;
    if (videoSeconds > 0 && nextOutput > MAX_FRAMES &&
      requestedSeconds > (MAX_FRAMES - total) / FPS) clipped = true;
    const next = timingMarkers[index + 1];
    if (!next) {
      total = Math.min(MAX_FRAMES, Math.max(total + 1, nextOutput));
      break;
    }
    if (nextOutput >= MAX_FRAMES) {
      timingMarkers.splice(index + 1);
      total = MAX_FRAMES;
      break;
    }
    next.output = nextOutput;
    total = nextOutput;
  }

  // Store the last source frame at the end so the final state reaches its
  // authored finish, including the template's last visual hold.
  const endFrame = Math.min(MAX_FRAMES, Math.max(1, total));
  const finalSource = clippedOnVideo
    ? timingMarkers.at(-1)!.source
    : base.id === 'sticker'
    ? timingMarkers.at(-1)!.source
    : sourceTotal - 1;
  const anchors = [...timingMarkers, { source: finalSource, output: endFrame - 1, ids: [], addedIds: [], signature: '' }];
  const visibilityEnds = new Map<number, number>();
  for (let index = 0; index < timingMarkers.length; index++) {
    const marker = timingMarkers[index]!;
    const nextSource = timingMarkers[index + 1]?.source ?? sourceTotal;
    let lastVisible = marker.source;
    for (let source = marker.source + 1; source < nextSource; source++) {
      const ids = new Set(base.assetsAt(source, scene).map((request) => request.id));
      if (!marker.addedIds.every((id) => ids.has(id))) break;
      lastVisible = source;
    }
    visibilityEnds.set(marker.source, lastVisible);
  }
  const videoStarts = new Map<string, number>();
  for (const marker of timingMarkers) {
    for (const id of marker.ids) {
      if ((photoById.get(id)?.videoSeconds ?? 0) > 0 && !videoStarts.has(id)) {
        videoStarts.set(id, marker.output);
      }
    }
  }
  const sourceAt = (outputFrame: number) => {
    const frame = Math.max(0, Math.min(endFrame - 1, outputFrame));
    let right = anchors.findIndex((marker) => marker.output >= frame);
    if (right < 0) right = anchors.length - 1;
    if (right === 0) return anchors[0]!.source;
    const leftMarker = anchors[right - 1]!;
    const rightMarker = anchors[right]!;
    // A video's scheduled window can span far more output frames than the
    // original layout. Keep that layout state in view for the clip's duration.
    if (frame === rightMarker.output && right < timingMarkers.length) return rightMarker.source;
    const hold = videoHolds.get(leftMarker.output);
    if (hold !== undefined) {
      const entrance = Math.min(8, Math.max(1, rightMarker.output - leftMarker.output - 1));
      const progress = Math.min(1, (frame - leftMarker.output) / entrance);
      return leftMarker.source + (hold - leftMarker.source) * progress;
    }
    const fraction = (frame - leftMarker.output) / Math.max(1, rightMarker.output - leftMarker.output);
    const interpolated = leftMarker.source + (rightMarker.source - leftMarker.source) * fraction;
    const lastVisible = visibilityEnds.get(leftMarker.source) ?? rightMarker.source - 1;
    return Math.max(leftMarker.source, Math.min(rightMarker.source - 1, lastVisible, interpolated));
  };
  const sampleAt = (id: string, outputFrame: number) => {
    const photo = photoById.get(id);
    const start = videoStarts.get(id);
    if (!photo || start === undefined) return undefined;
    return sampleAtVideoFrame(photo, outputFrame - start);
  };
  const requestsAt = (frame: number, currentScene: Scene) =>
    base.assetsAt(Math.round(sourceAt(frame)), currentScene).map((request) => {
      const sample = sampleAt(request.id, frame);
      return sample === undefined ? request : { ...request, sample };
    });
  const drawAt = (ctx: Parameters<Template['draw']>[0], frame: number, currentScene: Scene, assets: AssetLookup, pixelScale = 1) => {
    const get: AssetLookup = (id, tier, sample) =>
      assets(id, tier, sampleAt(id, frame) ?? sample);
    base.draw(ctx, Math.round(sourceAt(frame)), currentScene, get, pixelScale);
  };

  return {
    ...base,
    frames: () => endFrame,
    durationFor: () => endFrame / FPS,
    paced: { used: Math.min(scene.photos.length, usedIds.size), clipped },
    assetsAt: requestsAt,
    draw: drawAt,
  };
}

/** Apply one capacity slice for both asset requests and drawing. */
export function layoutOnBeat(base: Template, scene: Scene): Template | undefined {
  const pulse = songPulse(scene.adjustment?.music ?? '', base.id);
  if (!pulse || !onBeatIds.has(base.id) || scene.photos.length === 0) return undefined;
  const capacity = layoutCapacity(base, scene) ?? scene.photos.length;
  const activeScene = scene.photos.length > capacity
    ? { ...scene, photos: scene.photos.slice(0, capacity), pairGroups: undefined }
    : scene;
  if (base.id === 'rollover') return rolloverOnBeat(base, activeScene, (60 / pulse) * FPS);
  const paced = buildLayoutOnBeat(base, activeScene);
  if (!paced) return undefined;
  return {
    ...paced,
    assetsAt: (frame, currentScene) => paced.assetsAt(frame, {
      ...currentScene, photos: activeScene.photos, pairGroups: activeScene.pairGroups,
    }),
    draw: (ctx, frame, currentScene, assets, pixelScale = 1) => paced.draw(ctx, frame, {
      ...currentScene, photos: activeScene.photos, pairGroups: activeScene.pairGroups,
    }, assets, pixelScale),
  };
}
