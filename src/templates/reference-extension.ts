import { FPS } from '../core/timeline';
import { stageFor, type Ctx2D, type Scene, type ScenePhoto, type Template, type TemplateId } from './contract';
import { coverPhoto } from './shared/draw';
import { sampleAtVideoFrame, videoDurationFrames, videoDurationSeconds } from './shared/video-timing';
import { slots as shibuyaSlots, step as shibuyaStep } from './local/shibuya-night';
import { slots as travelJournalSlots, step as travelJournalStep } from './local/travel-journal';
import { slots as vlogOneSlots, step as vlogOneStep } from './local/vlog-one';
import { slots as vlogTwoSlots, step as vlogTwoStep } from './local/vlog-two';
import { slots as vlogThreeSlots, step as vlogThreeStep } from './local/vlog-three';
import { slots as littleMomentsSlots, step as littleMomentsStep } from './local/little-moments';
import { slots as recapMomentsSlots, step as recapMomentsStep } from './local/recap-moments';
import { slots as minuteVlogSlots, step as minuteVlogStep } from './local/minute-vlog';
import { slots as recap2025Slots, step as recap2025Step } from './local/recap-2025';
import { slots as partyRecapSlots, step as partyRecapStep } from './local/party-recap';
import { slots as momentsCinemaSlots, step as momentsCinemaStep } from './local/moments-cinema';
import { drawExtensionOverlay as osakaNeonOverlay, slots as osakaNeonSlots, step as osakaNeonStep } from './local/osaka-neon';
import { osakaTallCadence } from './shared/osaka-tall';
import { slots as flightAbcSlots, step as flightAbcStep } from './local/flight-abc';
import { slots as tokyoFlashSlots, step as tokyoFlashStep } from './local/tokyo-flash';
import { slots as motionSlots, step as motionStep } from './local/year-in-motion';
import { slots as platformSlots, step as platformStep } from './local/platform-diary';
import { slots as laurelsSlots, step as laurelsStep } from './local/year-laurels';

const LIMIT = 60 * FPS;

function durationLimit(nativeFrames: number) {
  return Math.max(LIMIT, nativeFrames);
}

export type ReferenceCadence = Readonly<{
  slots: number; step: number; plainExtension?: boolean;
  /** Optional identity overlay drawn over appended plain-extension beats. */
  extensionOverlay?: (ctx: Ctx2D, scene: Scene, beatProgress: number, framesLeft: number) => void;
  /** Owns where added items go, for a cut whose ending has to stay last. */
  extend?: (base: Template, plan: ReferencePlan) => Template;
}>;
export type ReferencePlan = Readonly<{
  frames: number;
  used: number;
  clipped: boolean;
  fixed: boolean;
  extra: readonly Readonly<{ photoIndex: number; start: number; end: number; sourceFrames: number }>[];
}>;

export const referenceCadences: Partial<Record<TemplateId, ReferenceCadence>> = {
  'year-in-motion': { slots: motionSlots, step: motionStep, plainExtension: true },
  'platform-diary': { slots: platformSlots, step: platformStep, plainExtension: true },
  'year-laurels': { slots: laurelsSlots, step: laurelsStep, plainExtension: true },
  'shibuya-night': { slots: shibuyaSlots, step: shibuyaStep },
  'travel-journal': { slots: travelJournalSlots, step: travelJournalStep },
  'vlog-one': { slots: vlogOneSlots, step: vlogOneStep },
  'vlog-two': { slots: vlogTwoSlots, step: vlogTwoStep },
  'vlog-three': { slots: vlogThreeSlots, step: vlogThreeStep },
  'little-moments': { slots: littleMomentsSlots, step: littleMomentsStep },
  'recap-moments': { slots: recapMomentsSlots, step: recapMomentsStep },
  'minute-vlog': { slots: minuteVlogSlots, step: minuteVlogStep },
  'recap-2025': { slots: recap2025Slots, step: recap2025Step },
  'party-recap': { slots: partyRecapSlots, step: partyRecapStep },
  'moments-cinema': { slots: momentsCinemaSlots, step: momentsCinemaStep },
  'osaka-neon': { slots: osakaNeonSlots, step: osakaNeonStep, plainExtension: true, extensionOverlay: osakaNeonOverlay },
  'osaka-neon-tall': osakaTallCadence('fill'),
  'osaka-neon-stretch': osakaTallCadence('stretch'),
  'flight-abc': { slots: flightAbcSlots, step: flightAbcStep, plainExtension: true },
  'tokyo-flash': { slots: tokyoFlashSlots, step: tokyoFlashStep, plainExtension: true },
};

export const referenceSlots: Partial<Record<TemplateId, number>> = Object.fromEntries(
  Object.entries(referenceCadences).map(([id, cadence]) => [id, cadence.slots]),
) as Partial<Record<TemplateId, number>>;

export function referenceCadenceFor(id: TemplateId): ReferenceCadence | undefined {
  return referenceCadences[id];
}

export function isFixedReferenceLength(id: TemplateId): boolean {
  return id === 'travel-journal' || id === 'minute-vlog';
}

function videoFrames(photo: ScenePhoto): number {
  return videoDurationFrames(photo);
}

/** Compute the reference-length plus appended-beat schedule for one scene. */
export function planReferenceExtension(
  cadence: ReferenceCadence,
  nativeFrames: number,
  photos: readonly ScenePhoto[],
): ReferencePlan {
  const { slots, step } = cadence;
  const limit = durationLimit(nativeFrames);
  const fixed = nativeFrames >= LIMIT;
  const maxBeats = fixed || !(step > 0) ? 0 : Math.max(0, Math.floor((limit - nativeFrames + 1e-6) / step));
  let beats = 0;
  let used = Math.min(photos.length, slots);
  let clipped = false;
  const extra: { photoIndex: number; start: number; end: number; sourceFrames: number }[] = [];

  if (!fixed) {
    for (let photoIndex = slots; photoIndex < photos.length && beats < maxBeats; photoIndex++) {
      const photo = photos[photoIndex]!;
      const needed = Math.max(1, Math.ceil(videoDurationSeconds(photo) * FPS / step - 1e-6));
      const allocated = Math.min(needed, maxBeats - beats);
      const start = nativeFrames + Math.round(beats * step);
      // Hold the final still (or decoded video frame) through any leftover
      // sub-beat so a full-capacity schedule ends on the 60-second boundary.
      const end = beats + allocated === maxBeats
        ? limit
        : Math.min(limit, nativeFrames + Math.round((beats + allocated) * step));
      if (end <= start) break;
      extra.push({ photoIndex, start, end, sourceFrames: videoFrames(photos[photoIndex]!) });
      used++;
      beats += allocated;
      if (allocated < needed) {
        clipped = true;
        break;
      }
    }
  }

  const frames = extra.at(-1)?.end ?? nativeFrames;
  return { frames, used, clipped, fixed, extra };
}

export function referencePhotoCapacity(cadence: ReferenceCadence, nativeFrames: number): number {
  const limit = durationLimit(nativeFrames);
  if (nativeFrames >= limit || !(cadence.step > 0)) return cadence.slots;
  return cadence.slots + Math.max(0, Math.floor((limit - nativeFrames + 1e-6) / cadence.step));
}

type SlotRange = { start: number; end: number };
const rangeCache = new WeakMap<Template, Map<string, SlotRange>>();

function lastSlotRange(base: Template, scene: Scene, slots: number, nativeFrames: number, step: number): SlotRange {
  let byKey = rangeCache.get(base);
  if (!byKey) {
    byKey = new Map();
    rangeCache.set(base, byKey);
  }
  const key = `${slots}:${nativeFrames}:${step}`;
  const cached = byKey.get(key);
  if (cached) return cached;

  const photos = scene.photos.slice(0, slots).map((photo, index) => ({
    ...photo,
    id: `__reference-slot-${index}`,
  }));
  const source = { ...scene, photos };
  const lastId = photos.at(-1)?.id;
  let lastRunStart: number | undefined;
  let currentStart: number | undefined;
  let currentEnd = 0;
  for (let frame = 0; frame < nativeFrames; frame++) {
    const visible = !!lastId && base.assetsAt(frame, source).some(request => request.id === lastId);
    if (visible) {
      if (currentStart === undefined || frame > currentEnd) currentStart = frame;
      currentEnd = frame + 1;
    } else if (currentStart !== undefined) {
      lastRunStart = currentStart;
      currentStart = undefined;
    }
  }
  if (currentStart !== undefined) lastRunStart = currentStart;
  const range = {
    start: lastRunStart ?? Math.max(0, nativeFrames - Math.round(step)),
    end: nativeFrames,
  };
  byKey.set(key, range);
  return range;
}

/**
 * Keep the authored reference intact for its minimum slots, then reuse only
 * the final visual cell as a new beat for each added item. Videos get enough
 * beats to play through their duration; all items share the 60 second ceiling.
 */
export function extendReference(base: Template, scene: Scene, cadence: ReferenceCadence): Template {
  const { slots, step } = cadence;
  const nativeFrames = base.frames(slots);
  if (scene.photos.length <= slots) return base;

  const plan = planReferenceExtension(cadence, nativeFrames, scene.photos);
  if (cadence.extend) return cadence.extend(base, plan);
  const slotRange = cadence.plainExtension
    ? { start: Math.max(0, nativeFrames - Math.round(step)), end: nativeFrames }
    : lastSlotRange(base, scene, slots, nativeFrames, step);
  const sourceScene = (current: Scene) => ({ ...current, photos: current.photos.slice(0, slots) });
  const appendedPhoto = (frame: number, current: Scene) => {
    const shot = plan.extra.find(item => frame < item.end) ?? plan.extra.at(-1);
    const photo = shot && current.photos[shot.photoIndex];
    if (!shot || !photo) return undefined;
    const sample = sampleAtVideoFrame(photo, frame - shot.start);
    return { shot, photo, sample };
  };
  function position(frame: number, current: Scene) {
    const source = sourceScene(current);
    if (frame < nativeFrames || !plan.extra.length) {
      return { native: Math.min(frame, nativeFrames - 1), view: source, sampleId: undefined, sample: undefined };
    }
    if (cadence.plainExtension) {
      return { native: nativeFrames - 1, view: source, sampleId: undefined, sample: undefined };
    }
    const shot = plan.extra.find(item => frame < item.end) ?? plan.extra.at(-1)!;
    const span = Math.max(1, shot.end - shot.start);
    const progress = Math.max(0, Math.min(0.999999, (frame - shot.start) / span));
    const native = slotRange.start + Math.floor(progress * Math.max(1, slotRange.end - slotRange.start));
    const photo = current.photos[shot.photoIndex];
    if (!photo) return { native: slotRange.end - 1, view: source, sampleId: undefined, sample: undefined };
    const photos = source.photos.slice();
    photos[slots - 1] = photo;
    const sampleProgress = shot.sourceFrames > 0
      ? Math.max(0, Math.min(0.999999, (frame - shot.start) / shot.sourceFrames))
      : 0;
    const sample = photo.samples
      ? Math.min(photo.samples - 1, Math.floor(sampleProgress * photo.samples))
      : undefined;
    return {
      native: Math.min(native, nativeFrames - 1),
      view: { ...source, photos },
      sampleId: sample === undefined ? undefined : photo.id,
      sample,
    };
  }

  return {
    ...base,
    paced: { used: plan.used, clipped: plan.clipped },
    frames: () => plan.frames,
    durationFor: () => plan.frames / FPS,
    assetsAt(frame, current) {
      if (cadence.plainExtension && frame >= nativeFrames) {
        const appended = appendedPhoto(frame, current);
        return appended ? [{ id: appended.photo.id, tier: 'L', ...(appended.sample === undefined ? {} : { sample: appended.sample }) }] : [];
      }
      const { native, view, sampleId, sample } = position(frame, current);
      const requests = base.assetsAt(native, view);
      return sampleId === undefined || sample === undefined
        ? requests
        : requests.map(request => request.id === sampleId ? { ...request, sample } : request);
    },
    draw(ctx, frame, current, get, pixelScale = 1) {
      if (cadence.plainExtension && frame >= nativeFrames) {
        const appended = appendedPhoto(frame, current);
        if (!appended) return;
        const { width, height } = stageFor(base);
        ctx.fillStyle = '#08090c';
        ctx.fillRect(0, 0, width, height);
        const { shot, photo, sample } = appended;
        const beatProgress = Math.max(0, Math.min(1, (frame - shot.start) / Math.max(1, shot.end - shot.start)));
        const zoom = cadence.extensionOverlay ? 1.04 + 0.05 * beatProgress : 1.035;
        coverPhoto(ctx, get(photo.id, 'L', sample), photo, 0, 0, width, height, zoom);
        cadence.extensionOverlay?.(ctx, current, beatProgress, plan.frames - 1 - frame);
        return;
      }
      const { native, view, sampleId, sample } = position(frame, current);
      const display = { ...view, remainingFrames: plan.frames - frame };
      base.draw(ctx, native, display, (id, tier, requested) =>
        get(id, tier, id === sampleId && sample !== undefined ? sample : requested), pixelScale);
    },
  };
}
