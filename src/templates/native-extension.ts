import { FPS } from '../core/timeline';
import type { Scene, ScenePhoto, Template, TemplateId } from './contract';
import { INTRO as END_ROLL_INTRO } from './local/end-roll-intro';
import { sampleAtVideoFrame, videoDurationSeconds } from './shared/video-timing';

const MINUTE_LIMIT = 60 * FPS;
// Each extra item continues the last authored shot. The calendar's closing
// text and Here With Me's fade have their own frames after that shot.
const cadence: Partial<Record<TemplateId, { bpm: number; beats?: number; closing?: number }>> = {
  cinema: { bpm: 131.7 },
  pairs: { bpm: 152 },
  'here-with-me': { bpm: 68.8, beats: 4, closing: 22 },
  'dtmf-grid': { bpm: 111.9 },
  'month-book': { bpm: 100, closing: 45 },
  'pop-grid': { bpm: 103.4 },
  'season-end': { bpm: 118.68 },
  // The last reference beat ends three frames before the video does.
  'end-roll': { bpm: 132.6, closing: 3 },
};

type ExtraShot = { photo: ScenePhoto; start: number; end: number; view: Scene };

export function appendNativeBeats(base: Template, scene: Scene, sourceCount: number): Template {
  const matchedGrid = base.id === 'dtmf-grid' && !scene.adjustment?.music;
  const source: Scene = {
    ...scene,
    adjustment: scene.adjustment && !matchedGrid
      ? { ...scene.adjustment, lengthMode: 'original' }
      : scene.adjustment,
    photos: scene.photos.slice(0, sourceCount),
  };
  const nativeFrames = base.frames(sourceCount);
  const limit = Math.max(MINUTE_LIMIT, nativeFrames);
  const { bpm, beats = 1, closing = 0 } = cadence[base.id]!;
  const interval = FPS * 60 * beats / bpm;
  const start = nativeFrames - closing;
  const lastShotEnd = limit - closing;
  const calendar = base.id === 'month-book';
  // Composite templates return every visible layer. Continue the final visual cell
  // and its last consecutive shot rather than replaying the first layer.
  const last = base.assetsAt(start - 1, source).at(-1)!.id;
  const slot = source.photos.findIndex(photo => photo.id === last);
  let shotStart = start - 1;
  if (!calendar) {
    while (shotStart > 0 && base.assetsAt(shotStart - 1, source).at(-1)?.id === last) shotStart--;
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
    const photos = calendar ? (shots.at(-1)?.view ?? source).photos.slice() : source.photos.slice();
    // Calendar extras advance through the grid instead of all replacing December.
    if (calendar) photos[shots.length % sourceCount] = photo;
    else {
      if (slot > 0) photos[slot - 1] = shots.at(-1)?.photo ?? source.photos[slot]!;
      photos[slot] = photo;
    }
    const previous = end;
    end = Math.min(target, lastShotEnd);
    shots.push({ start: previous, end, photo, view: { ...source, photos } });
    clipped = target > end;
    if (clipped) break;
  }

  const total = end + closing;
  // The credits start after the opening and scroll through the added photos.
  const creditStart = base.id === 'end-roll' ? END_ROLL_INTRO : 0;
  const creditFrameAt = (frame: number) => frame < creditStart ? frame
    : creditStart + (frame - creditStart) * (nativeFrames - 1 - creditStart) / (total - 1 - creditStart);
  function position(frame: number): { view: Scene; native: number; id?: string; sample?: number } {
    if (frame < start) return { view: source, native: frame };
    if (frame >= end) {
      const last = shots.at(-1);
      const closingView = { view: last?.view ?? source, native: start + frame - end };
      // The end roll fades out on its last shot, so a clip there keeps playing.
      return base.id === 'end-roll' && last?.photo.samples
        ? { ...closingView, id: last.photo.id, sample: sampleAtVideoFrame(last.photo, frame - last.start) }
        : closingView;
    }
    const shot = shots.find(item => frame < item.end)!;
    const progress = (frame - shot.start) / (shot.end - shot.start);
    const native = base.id === 'pairs'
      ? start - 1
      : shotStart + Math.floor(progress * (start - shotStart));
    const samples = shot.photo.samples;
    const sample = samples ? sampleAtVideoFrame(shot.photo, frame - shot.start) : undefined;
    return { view: shot.view, native, id: shot.photo.id, sample };
  }

  return {
    ...base,
    paced: { used: sourceCount + shots.length, clipped },
    frames: () => total,
    durationFor: () => total / FPS,
    assetsAt(frame) {
      const { native, view, id, sample } = position(frame);
      const requests = base.assetsAt(native, view);
      return sample === undefined ? requests : requests.map(req => req.id === id ? { ...req, sample } : req);
    },
    draw(ctx, frame, _scene, get, pixelScale = 1) {
      const { native, view, id, sample } = position(frame);
      const display = base.id === 'end-roll' || base.id === 'season-end'
        ? { ...view, creditFrame: creditFrameAt(frame), remainingFrames: total - frame }
        : base.id === 'cinema' ? { ...view, outputFrame: frame, remainingFrames: total - frame } : view;
      base.draw(ctx, native, display, (key, tier, requested) =>
        get(key, tier, key === id && sample !== undefined ? sample : requested), pixelScale);
    },
  };
}
