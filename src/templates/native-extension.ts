import { FPS } from '../core/timeline';
import type { Scene, ScenePhoto, Template, TemplateId } from './contract';
import { INTRO as END_ROLL_INTRO } from './local/end-roll-intro';
import { splitPairs, type PairGroups } from './pair-groups';
import { sampleAtVideoFrame, videoDurationSeconds } from './shared/video-timing';

const MINUTE_LIMIT = 60 * FPS;
// Each extra item continues the last authored shot. The calendar's closing
// text and Here With Me's fade have their own frames after that shot.
const cadence: Partial<Record<TemplateId, { bpm: number; beats?: number; closing?: number }>> = {
  cinema: { bpm: 131.7 },
  pairs: { bpm: 152 },
  'here-with-me': { bpm: 68.8, beats: 4, closing: 22 },
  'month-book': { bpm: 100, closing: 45 },
  'pop-grid': { bpm: 103.4 },
  'season-end': { bpm: 118.68 },
  // The last reference beat ends three frames before the video does.
  'end-roll': { bpm: 132.6, closing: 3 },
};

type ExtraShot = { photo: ScenePhoto; start: number; end: number; view: Scene; cell?: number };

export function appendNativeBeats(base: Template, scene: Scene, sourceCount: number): Template {
  const source: Scene = {
    ...scene,
    adjustment: scene.adjustment
      ? { ...scene.adjustment, lengthMode: 'original' }
      : scene.adjustment,
    photos: scene.photos.slice(0, sourceCount),
  };
  const nativeFrames = base.frames(sourceCount);
  const limit = Math.max(MINUTE_LIMIT, nativeFrames);
  const authoredCadence = cadence[base.id];
  const closing = authoredCadence?.closing ?? 0;
  const interval = authoredCadence
    ? FPS * 60 * (authoredCadence.beats ?? 1) / authoredCadence.bpm
    : inferredPhotoInterval(base, source, sourceCount, nativeFrames);
  const start = nativeFrames - closing;
  const lastShotEnd = limit - closing;
  const calendar = base.id === 'month-book';
  const pairsGrid = base.id === 'pairs';
  // The authored pairs cut settles six month-pair cells. Extras rotate through
  // those cells on the same beat grid instead of replacing only the last cell,
  // so every cell keeps updating and each extra remains visible for a full round.
  let pairGroups: PairGroups | undefined;
  let pairCells: { group: number; slot: number }[] = [];
  if (pairsGrid) {
    const sourceIds = new Set(source.photos.map(photo => photo.id));
    const groupedIds = source.pairGroups?.flat() ?? [];
    pairGroups = source.pairGroups?.length === 6
      && groupedIds.length === source.photos.length
      && new Set(groupedIds).size === groupedIds.length
      && groupedIds.every(id => sourceIds.has(id))
      ? source.pairGroups
      : splitPairs(source.photos);
    pairCells = pairGroups.flatMap((group, groupIndex) => {
      const lastId = group.at(-1);
      const slot = lastId === undefined ? -1 : source.photos.findIndex(photo => photo.id === lastId);
      return slot < 0 ? [] : [{ group: groupIndex, slot }];
    });
  }
  const pairSource: Scene = pairsGrid ? { ...source, pairGroups } : source;
  // Composite templates return every visible layer. Continue the final visual cell
  // and its last consecutive shot rather than replaying the first layer.
  const last = base.assetsAt(start - 1, pairSource).at(-1)!.id;
  const slot = source.photos.findIndex(photo => photo.id === last);
  let shotStart = start - 1;
  if (!calendar) {
    while (shotStart > 0 && base.assetsAt(shotStart - 1, pairSource).at(-1)?.id === last) shotStart--;
  }

  const shots: ExtraShot[] = [];
  let elapsed = 0;
  let end = start;
  let clipped = false;
  for (const photo of scene.photos.slice(sourceCount)) {
    const length = photo.samples ? videoDurationSeconds(photo) * FPS : 0;
    const beatsNeeded = Math.max(1, Math.ceil(length / interval - 1e-7));
    const target = start + Math.round((elapsed + beatsNeeded) * interval);
    const remaining = lastShotEnd - end;
    // Keep a new still only when most of its authored beat remains.
    // The final beat may end at the minute boundary, without moving earlier cuts.
    if (remaining <= 0 || (!length && target > lastShotEnd && remaining < interval * 0.75)) break;
    elapsed += beatsNeeded;
    const photos = calendar || pairsGrid
      ? (shots.at(-1)?.view ?? pairSource).photos.slice()
      : source.photos.slice();
    let cell: number | undefined;
    let viewPairGroups = pairGroups;
    // Calendar extras advance through the grid instead of all replacing December.
    if (calendar) {
      cell = shots.length % sourceCount;
      photos[cell] = photo;
    } else if (pairsGrid && pairCells.length) {
      cell = shots.length % pairCells.length;
      const targetCell = pairCells[cell]!;
      photos[targetCell.slot] = photo;
      const previousGroups = shots.at(-1)?.view.pairGroups ?? pairGroups!;
      viewPairGroups = previousGroups.map((group, groupIndex) =>
        groupIndex === targetCell.group ? [...group.slice(0, -1), photo.id] : group);
    } else {
      if (slot > 0) photos[slot - 1] = shots.at(-1)?.photo ?? source.photos[slot]!;
      photos[slot] = photo;
    }
    const previous = end;
    end = Math.min(target, lastShotEnd);
    shots.push({
      start: previous, end, photo, cell,
      view: { ...pairSource, photos, ...(pairsGrid ? { pairGroups: viewPairGroups } : {}) },
    });
    clipped = target > end;
    if (clipped) break;
  }

  const total = end + closing;
  // The credits start after the opening and scroll through the added photos.
  const creditStart = base.id === 'end-roll' ? END_ROLL_INTRO : 0;
  const creditFrameAt = (frame: number) => frame < creditStart ? frame
    : creditStart + (frame - creditStart) * (nativeFrames - 1 - creditStart) / (total - 1 - creditStart);
  function position(frame: number): {
    view: Scene; native: number; id?: string; sample?: number;
    samples?: ReadonlyMap<string, number>;
    previousView?: Scene; shotStart?: number; shotIndex?: number;
  } {
    if (frame < start) return { view: pairSource, native: frame };
    // Pairs and calendar extras stay in their cell for a full round. Keep every
    // occupying video advancing from the frame it entered that cell (and keep
    // an outgoing calendar video clamped during its 18-frame crossfade).
    const cellSamples = () => {
      if (!pairsGrid && !calendar) return undefined;
      const occupying = new Map<number, ExtraShot>();
      let outgoing: ExtraShot | undefined;
      for (const shot of shots) {
        if (shot.start > frame) break;
        if (shot.cell !== undefined) {
          if (calendar && frame - shot.start < 18) outgoing = occupying.get(shot.cell);
          occupying.set(shot.cell, shot);
        }
      }
      const result = new Map<string, number>();
      const add = (shot: ExtraShot | undefined) => {
        if (!shot?.photo.samples) return;
        const sample = sampleAtVideoFrame(shot.photo, frame - shot.start);
        if (sample !== undefined) result.set(shot.photo.id, sample);
      };
      for (const shot of occupying.values()) add(shot);
      add(outgoing);
      return result;
    };
    if (frame >= end) {
      const last = shots.at(-1);
      const closingView = {
        view: last?.view ?? pairSource, native: start + frame - end, samples: cellSamples(),
      };
      // The end roll fades out on its last shot, so a clip there keeps playing.
      return base.id === 'end-roll' && last?.photo.samples
        ? { ...closingView, id: last.photo.id, sample: sampleAtVideoFrame(last.photo, frame - last.start) }
        : closingView;
    }
    const shot = shots.find(item => frame < item.end)!;
    const progress = (frame - shot.start) / (shot.end - shot.start);
    const native = pairsGrid
      ? start - 1
      : shotStart + Math.floor(progress * (start - shotStart));
    const sample = shot.photo.samples
      ? sampleAtVideoFrame(shot.photo, frame - shot.start)
      : undefined;
    const shotIndex = shots.indexOf(shot);
    return { view: shot.view, native, id: shot.photo.id, sample, samples: cellSamples(),
      previousView: calendar ? (shots[shotIndex - 1]?.view ?? source) : undefined,
      shotStart: shot.start, shotIndex };
  }

  return {
    ...base,
    paced: { used: sourceCount + shots.length, clipped },
    frames: () => total,
    durationFor: () => total / FPS,
    assetsAt(frame) {
      const { native, view, id, sample, samples, previousView, shotStart } = position(frame);
      const applySample = (req: ReturnType<Template['assetsAt']>[number]) => {
        const resolved = samples?.get(req.id) ?? (req.id === id ? sample : undefined);
        return resolved === undefined ? req : { ...req, sample: resolved };
      };
      const mapped = base.assetsAt(native, view).map(applySample);
      // Calendar replacements crossfade; preload the outgoing cell too.
      if (previousView && shotStart !== undefined && frame - shotStart < 18) {
        const seen = new Set(mapped.map(req => req.id + ':' + (req.sample ?? '')));
        return [...mapped, ...base.assetsAt(native, previousView).map(applySample).filter(req => !seen.has(req.id + ':' + (req.sample ?? '')))];
      }
      return mapped;
    },
    draw(ctx, frame, _scene, get, pixelScale = 1) {
      const { native, view, id, sample, samples, previousView, shotStart, shotIndex } = position(frame);
      const resolveGet: Parameters<Template['draw']>[3] = (key, tier, requested) =>
        get(key, tier, samples?.get(key) ?? (key === id && sample !== undefined ? sample : requested));
      if (calendar && previousView && shotStart !== undefined && shotIndex !== undefined && frame - shotStart < 18) {
        const t = Math.max(0, Math.min(1, (frame - shotStart) / 18));
        const alpha = t * t * (3 - 2 * t);
        base.draw(ctx, native, previousView, resolveGet, pixelScale);
        // Cell geometry mirrors month-book's grid; clip so only the replaced
        // cell crossfades over the outgoing page.
        const cell = shotIndex % sourceCount, col = cell % 3, row = Math.floor(cell / 3);
        ctx.save();
        ctx.beginPath();
        ctx.rect(24 + col * 230 + 7, 224 + row * 256 + 40, 196, 178);
        ctx.clip();
        ctx.globalAlpha *= alpha;
        base.draw(ctx, native, view, resolveGet, pixelScale);
        ctx.restore();
        return;
      }
      const display = base.id === 'end-roll' || base.id === 'season-end'
        ? { ...view, creditFrame: creditFrameAt(frame), remainingFrames: total - frame }
        : base.id === 'cinema' || base.id === 'here-with-me'
          ? { ...view, outputFrame: frame, remainingFrames: total - frame }
          : view;
      base.draw(ctx, native, display, resolveGet, pixelScale);
    },
  };
}

/** Continue an imported cut's recent photo cadence when it has no authored beat map. */
function inferredPhotoInterval(base: Template, scene: Scene, sourceCount: number, nativeFrames: number): number {
  const starts = [0];
  let previous = base.assetsAt(0, scene).at(-1)?.id;
  for (let frame = 1; frame < nativeFrames; frame++) {
    const current = base.assetsAt(frame, scene).at(-1)?.id;
    if (current !== undefined && current !== previous) starts.push(frame);
    previous = current;
  }
  const intervals = starts.slice(1).map((frame, index) => frame - starts[index]!).filter(value => value > 0);
  const recent = intervals.slice(-Math.min(8, Math.max(1, sourceCount - 1))).sort((a, b) => a - b);
  if (!recent.length) return FPS / 2;
  const middle = Math.floor(recent.length / 2);
  return recent.length % 2 ? recent[middle]! : (recent[middle - 1]! + recent[middle]!) / 2;
}
