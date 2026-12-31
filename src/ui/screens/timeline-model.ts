import { FPS } from '../../core/timeline';
import type { Scene, Template, VideoEdit } from '../../templates/contract';

export type TimelineSpan = {
  id: string;
  start: number;
  end: number;
  lane: number;
};

/** Build intervals from the same per-frame asset requests used by preview and export. */
export function renderedTimeline(template: Template, scene: Scene, totalFrames = template.frames(scene.photos.length)): TimelineSpan[] {
  const open = new Map<string, number>();
  const spans: Omit<TimelineSpan, 'lane'>[] = [];

  for (let frame = 0; frame < totalFrames; frame++) {
    const active = new Set(template.assetsAt(frame, scene).map(request => request.id));
    for (const [id, start] of open) {
      if (!active.has(id)) {
        spans.push({ id, start, end: frame });
        open.delete(id);
      }
    }
    for (const id of active) if (!open.has(id)) open.set(id, frame);
  }
  for (const [id, start] of open) spans.push({ id, start, end: totalFrames });

  // Give simultaneous assets separate visual rows while allowing later spans
  // to reuse a row once the preceding span has ended.
  const laneEnds: number[] = [];
  return spans.sort((a, b) => a.start - b.start || a.end - b.end || a.id.localeCompare(b.id))
    .map(span => {
      let lane = laneEnds.findIndex(end => end <= span.start);
      if (lane < 0) lane = laneEnds.length;
      laneEnds[lane] = span.end;
      return { ...span, lane };
    });
}

export function frameTimecode(frame: number) {
  const wholeSeconds = Math.floor(frame / FPS);
  const minutes = Math.floor(wholeSeconds / 60);
  const seconds = wholeSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export type VideoSlotHint = { kind: 'trimmed'; seconds: string } | { kind: 'freeze' };

type VideoSlot = { slotSeconds: number; extraSeconds: number; canExtend: boolean };

type VideoRun = {
  min: number;
  max: number;
  previousMax: number;
  explicit: boolean;
  sawBeforeEnd: boolean;
  tail: number;
  maxTail: number;
};

type VideoRequest = { samples: number[]; explicit: boolean };

/** Analyze the real video samples requested by a template, including loops and resets. */
export function videoSlotHints(template: Template, scene: Scene): ReadonlyMap<string, VideoSlotHint> {
  const videos = new Map<string, Scene['photos'][number]>(scene.photos
    .filter(photo => (photo.videoSeconds ?? 0) > 0 && (photo.samples ?? 0) > 1)
    .map(photo => [photo.id, photo] as const));
  if (!videos.size) return new Map();

  // editorTemplate supplies the actual per-photo shot length. Use it instead
  // of inferring a slot from its rendered samples, which can now start at a
  // user-selected source offset and continue with the selected segment's tail.
  const suppliedSlots: ReadonlyMap<string, VideoSlot> | undefined = template.videoSlots;
  if (suppliedSlots?.size) {
    const hints = new Map<string, VideoSlotHint>();
    for (const [id, photo] of videos) {
      const slot = suppliedSlots.get(id);
      if (!slot || !Number.isFinite(slot.slotSeconds) || slot.slotSeconds <= 0) continue;
      const sourceSeconds = photo.videoSeconds ?? 0;
      const edit: VideoEdit | undefined = photo.videoEdit;
      const startSeconds = edit ? Math.max(0, Math.min(sourceSeconds, edit.startSeconds)) : 0;
      const endSeconds = edit ? Math.max(startSeconds, Math.min(sourceSeconds, edit.endSeconds)) : sourceSeconds;
      const segmentSeconds = endSeconds - startSeconds;
      const tolerance = 1 / FPS;
      if (segmentSeconds > slot.slotSeconds + tolerance) {
        const seconds = slot.slotSeconds < 0.05 ? '<0.1' : Number(slot.slotSeconds.toFixed(1)).toString();
        hints.set(id, { kind: 'trimmed', seconds });
      } else if (segmentSeconds + tolerance < slot.slotSeconds) {
        hints.set(id, { kind: 'freeze' });
      }
    }
    return hints;
  }

  const runs = new Map<string, VideoRun>();
  const finished = new Map<string, VideoRun[]>();
  const store = (id: string, run: VideoRun) => {
    const items = finished.get(id) ?? [];
    items.push(run);
    finished.set(id, items);
  };
  const makeRun = (request: VideoRequest): VideoRun => {
    const min = Math.min(...request.samples);
    const max = Math.max(...request.samples);
    return { min, max, previousMax: max, explicit: request.explicit, sawBeforeEnd: false, tail: 0, maxTail: 0 };
  };

  for (let frame = 0; frame < template.frames(scene.photos.length); frame++) {
    const requested = new Map<string, VideoRequest>();
    for (const asset of template.assetsAt(frame, scene)) {
      const photo = videos.get(asset.id);
      if (!photo) continue;
      const count = Math.max(1, photo.samples ?? 0);
      const item = requested.get(asset.id) ?? { samples: [], explicit: false };
      item.samples.push(Math.max(0, Math.min(count - 1, Math.trunc(asset.sample ?? 0))));
      item.explicit ||= asset.sample !== undefined;
      requested.set(asset.id, item);
    }

    for (const [id, run] of runs) {
      const next = requested.get(id);
      if (!next) {
        store(id, run);
        runs.delete(id);
        continue;
      }
      const photo = videos.get(id)!;
      const finalSample = (photo.samples ?? 1) - 1;
      const min = Math.min(...next.samples);
      const max = Math.max(...next.samples);
      if (run.previousMax >= finalSample - 1 && min <= 1) {
        store(id, run);
        const restarted = makeRun(next);
        restarted.sawBeforeEnd = min < finalSample;
        restarted.tail = min === finalSample ? 1 : 0;
        restarted.maxTail = restarted.tail;
        runs.set(id, restarted);
      } else {
        run.min = Math.min(run.min, min);
        run.max = Math.max(run.max, max);
        run.previousMax = max;
        run.explicit ||= next.explicit;
        run.sawBeforeEnd ||= min < finalSample;
        run.tail = min === finalSample ? run.tail + 1 : 0;
        run.maxTail = Math.max(run.maxTail, run.tail);
      }
      requested.delete(id);
    }
    for (const [id, request] of requested) {
      const run = makeRun(request);
      const finalSample = (videos.get(id)?.samples ?? 1) - 1;
      run.sawBeforeEnd = Math.min(...request.samples) < finalSample;
      run.tail = Math.min(...request.samples) === finalSample ? 1 : 0;
      run.maxTail = run.tail;
      runs.set(id, run);
    }
  }
  for (const [id, run] of runs) store(id, run);

  const hints = new Map<string, VideoSlotHint>();
  for (const [id, allRuns] of finished) {
    const photo = videos.get(id);
    if (!photo) continue;
    const finalSample = (photo.samples ?? 1) - 1;
    const sampled = allRuns.filter(run => run.explicit);
    if (!sampled.length) continue;
    if (sampled.some(run => run.min <= 1 && run.sawBeforeEnd && run.maxTail > 3)) {
      hints.set(id, { kind: 'freeze' });
      continue;
    }
    if (sampled.some(run => run.min > 1 || run.max >= finalSample - 1)) continue;
    const sourceSeconds = photo.videoSeconds ?? 0;
    const used = Math.max(...sampled.map(run => run.max / finalSample * sourceSeconds));
    if (sourceSeconds - used <= sourceSeconds / finalSample * 2) continue;
    hints.set(id, { kind: 'trimmed', seconds: used < 0.05 ? '<0.1' : Number(used.toFixed(1)).toString() });
  }
  return hints;
}
