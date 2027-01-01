import type { Scene, Template } from './contract';
import { RETRO_SERIES_START } from './local/retro-play';
import { VERTICAL_MOVIE_CUTS } from './vertical-cuts';

export type MediaUsageSpan = {
  id: string;
  start: number;
  end: number;
};

/**
 * Count source photos that make it into the rendered timeline.
 *
 * Timeline spans come from the same per-frame requests as preview and export.
 * Pass the editor's memoized renderedTimeline result so this remains a single
 * scan of the template. Profile artwork before cinema's full montage is not a
 * montage placement and must not inflate its usage count.
 */
export function mediaUsage(
  template: Template,
  scene: Scene,
  spans: readonly MediaUsageSpan[],
): { used: number; reused: number; repeats: number; indices: number[] } {
  if (scene.photos.length === 0) return { used: 0, reused: 0, repeats: 0, indices: [] };

  // When the editor is below its preview threshold it intentionally passes no
  // timeline spans. Treat the current inputs as retained, without false
  // omission or reuse warnings until an actual rendered timeline is available.
  if (spans.length === 0) {
    return {
      used: scene.photos.length,
      reused: 0,
      repeats: 0,
      indices: scene.photos.map((_, index) => index),
    };
  }

  const indexById = new Map(scene.photos.map((photo, index) => [photo.id, index]));
  // Opening flashes are previews of finished layouts and do not count as reuse.
  const montageStart = template.id === 'cinema' ? 446
    : template.id === 'dtmf-grid' ? 7
      : template.id === 'city-moments' ? 3
        : template.id === 'photo-dump' ? 3
        : template.id === 'cinema-memories' ? VERTICAL_MOVIE_CUTS.memories.mediaStarts[0]
      : template.id === 'cinema-2026' ? VERTICAL_MOVIE_CUTS.recap2026.mediaStarts[0]
        : template.id === 'retro-play' ? RETRO_SERIES_START : 0;
  const appearances = new Map<number, number>();
  const firstStart = new Map<number, number>();

  for (const span of spans) {
    if (span.end <= montageStart) continue;
    const index = indexById.get(span.id);
    if (index === undefined) continue;
    appearances.set(index, (appearances.get(index) ?? 0) + 1);
    firstStart.set(index, Math.min(firstStart.get(index) ?? span.start, span.start));
  }

  // This opener fills the screen before the profile page, so it is a real placement.
  if (template.id === 'retro-play' && !appearances.has(0)) {
    appearances.set(0, 1);
    firstStart.set(0, 0);
  }

  const indices = [...appearances.keys()].sort((a, b) =>
    (firstStart.get(a) ?? 0) - (firstStart.get(b) ?? 0) || a - b,
  );
  const reused = [...appearances.values()].filter(count => count > 1).length;
  const repeats = [...appearances.values()].reduce((total, count) => total + Math.max(0, count - 1), 0);

  return { used: indices.length, reused, repeats, indices };
}
