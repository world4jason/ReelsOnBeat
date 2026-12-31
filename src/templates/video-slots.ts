import { FPS } from '../core/timeline';
import type { Scene, ScenePhoto, Template, VideoEdit } from './contract';
import { FLASH_END, FLASH_STILL } from './local/dtmf-grid';
import { sampleAtVideoFrame, videoDurationFrames } from './shared/video-timing';

type Run = { start: number; end: number; soloStart: number; soloEnd: number; soloSince: number };
type Clip = { photo: ScenePhoto; runs: Run[] };
type Slot = { slotSeconds: number; extraSeconds: number; canExtend: boolean };
const empty: Slot = { slotSeconds: 0, extraSeconds: 0, canExtend: false };

function segment(photo: ScenePhoto, edit = photo.videoEdit) {
  const frames = videoDurationFrames(photo);
  const start = Math.max(0, Math.min(frames - 1, Math.round((edit?.startSeconds ?? 0) * FPS)));
  const end = Math.max(start + 1, Math.min(frames, Math.round((edit?.endSeconds ?? frames / FPS) * FPS)));
  return { start, end };
}

// Read the actual photo cut, including native transitions and repeated appearances.
// Multiple tiers of the same asset at one frame still constitute a single shot.
export function videoLayout(cut: Template, still: Scene, scene: Scene, beat: number, limit: number) {
  const frames = cut.frames(still.photos.length);
  const clips = new Map<string, Clip>();
  for (const photo of scene.photos) {
    if (videoDurationFrames(photo)) clips.set(photo.id, { photo, runs: [] });
  }
  const flash = cut.id === 'dtmf-grid';
  for (let f = flash ? FLASH_END : 0; f < frames; f++) {
    const requests = cut.assetsAt(f, still);
    const solo = requests.every(req => req.id === requests[0]?.id);
    for (const { id } of requests) {
      const clip = clips.get(id);
      if (!clip) continue;
      let run = clip.runs.at(-1);
      if (run && run.end > f) continue;
      if (!run || run.end !== f) {
        run = { start: f, end: f, soloStart: f, soloEnd: f, soloSince: f };
        clip.runs.push(run);
      }
      run.end++;
      if (!solo) run.soloSince = f + 1;
      if (run.end - run.soloSince > run.soloEnd - run.soloStart) {
        run.soloStart = run.soloSince;
        run.soloEnd = run.end;
      }
    }
  }

  const candidates = Array.from(clips, ([id, { photo, runs }]) => {
    const longest = runs.reduce<Run | undefined>((best, run) =>
      !best || run.end - run.start > best.end - best.start ? run : best, undefined);
    return { id, photo, longest };
  }).sort((a, b) => (a.longest?.start ?? frames) - (b.longest?.start ?? frames));

  function plan(target?: string, proposed?: VideoEdit) {
    const slots = new Map<string, Slot>();
    const stretches: { start: number; end: number; extra: number }[] = [];
    let added = 0;
    let beats = 0;
    const budget = Math.max(0, limit - frames);
    const maxBeats = beat > 0 ? Math.floor(budget / beat) : 0;
    for (const { id, photo, longest } of candidates) {
      if (!longest) continue;
      const edit = id === target && proposed ? proposed : photo.videoEdit;
      const { start, end } = segment(photo, edit);
      const length = longest.end - longest.start;
      const need = end - start - length;
      let count = 0;
      if (beats < maxBeats && need > 0 && longest.soloEnd - longest.soloStart >= Math.floor(beat)) {
        count = Math.min(Math.ceil(need / beat), maxBeats - beats);
      }
      const extra = Math.round((beats + count) * beat) - added;
      const applied = edit?.extend ? extra : 0;
      if (applied) {
        stretches.push({ start: longest.soloStart, end: longest.soloEnd, extra: applied });
        beats += count;
        added += applied;
      }
      slots.set(id, { slotSeconds: (length + applied) / FPS, extraSeconds: extra / FPS, canExtend: extra > 0 });
    }
    return { slots, stretches, total: frames + added };
  }

  function render(): Template {
    const { slots, stretches, total } = plan();
    // Expand only a solo interval. The map visits every authored frame in
    // order, including every frame of each subsequent still and transition.
    const native = new Int32Array(total);
    const starts = new Int32Array(frames);
    let out = 0;
    let index = 0;
    for (let f = 0; f < frames; f++) {
      starts[f] = out;
      const stretch = stretches[index];
      let copies = 1;
      if (stretch && f >= stretch.start) {
        const k = f - stretch.start;
        const ratio = stretch.extra / (stretch.end - stretch.start);
        copies += Math.floor((k + 1) * ratio + 1e-7) - Math.floor(k * ratio + 1e-7);
        if (f + 1 === stretch.end) index++;
      }
      native.fill(f, out, out + copies);
      out += copies;
    }
    const ranges = new Map(Array.from(clips, ([id, clip]) => [id, segment(clip.photo)]));
    function sample(id: string, frame: number, fallback?: number) {
      const clip = clips.get(id);
      if (!clip) return fallback;
      // The nine-cell cover is an authored freeze of the completed grid.
      const at = flash && frame < FLASH_END ? starts[FLASH_STILL]! : frame;
      const f = native[at]!;
      const run = clip.runs.find(r => r.start <= f && f < r.end);
      const { start, end } = ranges.get(id)!;
      const elapsed = run ? at - starts[run.start]! : 0;
      return sampleAtVideoFrame(clip.photo, Math.min(end - 1, start + elapsed));
    }
    return {
      ...cut, videoSlots: slots, frames: () => total, durationFor: () => total / FPS,
      assetsAt(frame) {
        return cut.assetsAt(native[frame] ?? frame, still).map(req =>
          clips.has(req.id) ? { ...req, sample: sample(req.id, frame) } : req);
      },
      draw(ctx, frame, _scene, get, scale) {
        cut.draw(ctx, native[frame] ?? frame, still,
          (id, tier, original) => get(id, tier, sample(id, frame, original)), scale);
      },
    };
  }
  return { render, info: (id: string, edit?: VideoEdit) => plan(id, edit).slots.get(id) ?? empty };
}
