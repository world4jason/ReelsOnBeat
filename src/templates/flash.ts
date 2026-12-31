import { accelerate, ease, FPS, layout, locate, pacedFrames } from '../core/timeline';
import { type Scene, STAGE, type Template } from './contract';
import { coverPhoto, displayFont, fitText, placed } from './shared/draw';

// A title, cuts that speed up, then the thanks.
const INTRO = 45;
const OUTRO = 45;
const FADE = 4;

const frames = (n: number) => pacedFrames(n, 7.5);

/** The photo cut to at `frame`, and the one still fading out under it. */
function cutAt(frame: number, scene: Scene) {
  const n = scene.photos.length;
  const available = frames(n) - INTRO - OUTRO;
  // Large legacy drafts and the editor's capacity probe can exceed 85 slots.
  // Keep the six-frame minimum whenever it fits inside the original cut.
  const minimum = Math.min(6, Math.floor(available / Math.max(1, n)));
  const segments = layout(accelerate(n, available, 2, 0.5, minimum), INTRO);
  const hit = locate(segments, frame);
  if (!hit) return null;
  const { start, end } = segments[hit.index]!;
  const fade = (frame - start + 1) / Math.min(FADE, end - start);
  return {
    photo: scene.photos[hit.index]!,
    previous: fade < 1 && hit.index > 0 ? scene.photos[hit.index - 1]! : null,
    fade,
    local: hit.local,
  };
}

export const flash: Template = {
  id: 'flash',
  frames,
  durationFor: (n) => frames(n) / FPS,
  assetsAt(frame, scene) {
    const cut = cutAt(frame, scene);
    if (!cut) return [];
    return [cut.photo, cut.previous].flatMap((photo) => (photo ? [{ id: photo.id, tier: 'L' as const }] : []));
  },
  draw(ctx, frame, scene, assets) {
    const { width, height } = STAGE;
    const cut = cutAt(frame, scene);
    const family = displayFont(scene);
    if (cut) {
      const { photo, previous, fade, local } = cut;
      if (previous) coverPhoto(ctx, assets(previous.id, 'L'), previous, 0, 0, width, height);
      ctx.globalAlpha = previous ? fade : 1;
      // Each cut lands slightly large and settles.
      coverPhoto(ctx, assets(photo.id, 'L'), photo, 0, 0, width, height, 1.08 - 0.08 * ease.outCubic(local * 2));
    } else if (frame < INTRO) {
      placed(ctx, width / 2, height / 2, 0.85 + 0.15 * ease.outBack(frame / 15), 0, () => {
        fitText(ctx, scene.title, 0, -100, { size: 320, family, color: '#fff', maxWidth: 960 });
        ctx.globalAlpha = ease.outCubic((frame - 6) / 12);
        fitText(ctx, scene.subtitle, 0, 160, { size: 80, family, color: '#fff', maxWidth: 960 });
      });
    } else {
      fitText(ctx, scene.strings.outro, width / 2, height / 2, { size: 120, family, color: '#fff', maxWidth: 960 });
    }
  },
};
