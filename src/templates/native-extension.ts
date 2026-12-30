import { FPS } from '../core/timeline';
import type { Scene, ScenePhoto, Template, TemplateId } from './contract';

const LIMIT = 60 * FPS;
// Each extra item continues the last authored shot. The calendar's closing
// text and Here With Me's fade have their own frames after that shot.
const cadence: Partial<Record<TemplateId, { bpm: number; beats?: number; closing?: number }>> = {
  cinema: { bpm: 131.7 },
  'here-with-me': { bpm: 68.8, beats: 4, closing: 22 },
  'dtmf-grid': { bpm: 111.9 },
  'month-book': { bpm: 100, closing: 45 },
  'pop-grid': { bpm: 103.4 },
  'season-end': { bpm: 118.68 },
  'end-roll': { bpm: 132.6 },
};

type ExtraShot = { photo: ScenePhoto; start: number; end: number; view: Scene };

export function appendNativeBeats(base: Template, scene: Scene, sourceCount: number): Template {
  const source: Scene = { ...scene, photos: scene.photos.slice(0, sourceCount) };
  const nativeFrames = base.frames(sourceCount);
  const { bpm, beats = 1, closing = 0 } = cadence[base.id]!;
  const interval = FPS * 60 * beats / bpm;
  const start = nativeFrames - closing;
  const calendar = base.id === 'month-book';
  // A photo may appear in an opening collage before its main shot. Locate
  // the last consecutive shot, rather than replaying from its first appearance.
  const last = base.assetsAt(start - 1, source)[0]!.id;
  const slot = source.photos.findIndex(photo => photo.id === last);
  let shotStart = start - 1;
  if (!calendar) {
    while (shotStart > 0 && base.assetsAt(shotStart - 1, source)[0]?.id === last) shotStart--;
  }

  const shots: ExtraShot[] = [];
  let elapsed = 0;
  let end = start;
  let clipped = false;
  for (const photo of scene.photos.slice(sourceCount)) {
    // Avoid flashing a new still for only the tail of an unfinished beat.
    if (start + Math.round((elapsed + 1) * interval) > LIMIT - closing) break;
    const length = photo.samples ? (photo.videoSeconds ?? photo.samples / FPS) * FPS : 0;
    elapsed += Math.max(1, Math.ceil(length / interval - 1e-7));
    const target = start + Math.round(elapsed * interval);
    const photos = calendar ? (shots.at(-1)?.view ?? source).photos.slice() : source.photos.slice();
    // Calendar extras advance through the grid instead of all replacing December.
    if (calendar) photos[shots.length % sourceCount] = photo;
    else {
      if (slot > 0) photos[slot - 1] = shots.at(-1)?.photo ?? source.photos[slot]!;
      photos[slot] = photo;
    }
    const previous = end;
    end = Math.min(target, LIMIT - closing);
    shots.push({ start: previous, end, photo, view: { ...source, photos } });
    clipped = target > end;
  }

  const total = end + closing;
  function position(frame: number) {
    if (frame < start) return { view: source, native: frame };
    if (frame >= end) return { view: shots.at(-1)?.view ?? source, native: start + frame - end };
    const shot = shots.find(item => frame < item.end)!;
    const progress = (frame - shot.start) / (shot.end - shot.start);
    const native = shotStart + Math.floor(progress * (start - shotStart));
    const samples = shot.photo.samples;
    const sample = samples ? Math.min(samples - 1, Math.floor(progress * samples)) : undefined;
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
    draw(ctx, frame, _scene, get) {
      const { native, view, id, sample } = position(frame);
      const display = base.id === 'end-roll' || base.id === 'season-end'
        ? { ...view, creditFrame: frame * (nativeFrames - 1) / (total - 1), remainingFrames: total - frame }
        : view;
      base.draw(ctx, native, display, (key, tier, requested) =>
        get(key, tier, key === id && sample !== undefined ? sample : requested));
    },
  };
}
