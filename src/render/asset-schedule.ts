import { FPS } from '../core/timeline';
import type { AssetReq, Scene, Template } from '../templates/contract';

/** Cache only requests, never bitmaps. A fixed half-second jump would skip several fast cuts. */
export function assetSchedule(tpl: Template, scene: Scene, loop: boolean) {
  const total = tpl.frames(scene.photos.length);
  const requests: AssetReq[][] = [];
  const arrivals: AssetReq[][] = [];
  const at = (frame: number) => (requests[frame] ??= tpl.assetsAt(frame, scene));

  function upcoming(frame: number) {
    const end = Math.min(frame + FPS / 2, loop ? Infinity : total - 1);
    for (let i = frame + 1; i <= end; i++) {
      const index = i % total;
      if (!arrivals[index]) {
        const previous = at((i - 1) % total);
        arrivals[index] = at(index).filter(
          ({ id, tier, sample }) => !previous.some((item) => item.id === id && item.tier === tier && item.sample === sample),
        );
      }
      if (arrivals[index].length) return arrivals[index];
    }
    return [];
  }

  return { at, upcoming, total };
}
