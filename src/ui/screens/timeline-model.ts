import { FPS } from '../../core/timeline';
import type { Scene, Template } from '../../templates/contract';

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
  const frames = frame % FPS;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}
