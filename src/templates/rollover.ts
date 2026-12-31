import { ease, FPS } from '../core/timeline';
import { type AssetReq, type Scene, STAGE, type Template } from './contract';
import { coverPhoto } from './shared/draw';
import { drawYear } from './shared/year';
import { sampleAtVideoFrame } from './shared/video-timing';

// Hard cuts between still photos, a quarter of a second each, then three slower ones to end on. Over them a small
// year stands from the first frame to the last, while its last digit rolls over to the next year.
// The length does not depend on the number of photos: they come round again.
const TOTAL = 300;
/** Shots of 7.5 frames, so the cuts fall on 8 and 7 frames in turn. */
const EVEN = 34;
/** The first frame of every shot. The last three shots last 10, 14 and 21 frames. */
const STARTS = [...Array.from({ length: EVEN }, (_, i) => Math.round(i * 7.5)), 255, 265, 279];
/** The frame at which the new year is in place and the old digit is gone. */
const ROLLED = 149;

/** Ease over the first and last tenth, keeping the middle at a steady speed. */
function rollProgress(frame: number) {
  const t = Math.min(1, frame / ROLLED);
  const ramp = 0.1;
  const distance = (u: number) => (u * u) / (2 * ramp * (1 - ramp));
  if (t < ramp) return distance(t);
  if (t > 1 - ramp) return 1 - distance(1 - t);
  return (t - ramp / 2) / (1 - ramp);
}

/** The last three shots are the last three photos. Before them the photos go in order and come round again. */
function photoAt(frame: number, scene: Scene) {
  const shot = STARTS.findLastIndex((start) => start <= frame);
  const n = scene.photos.length;
  const rawIndex = shot < EVEN ? shot % n : n - (STARTS.length - shot);
  let index = ((rawIndex % n) + n) % n;
  // With some counts the last quarter-second shot would show the same photo as the shot after it.
  if (shot === EVEN - 1 && index === n - 3) index = n - 2;
  const start = STARTS[shot]!;
  const end = STARTS[shot + 1] ?? TOTAL;
  return { photo: scene.photos[index]!, start, zoom: 1 + 0.015 * (frame - start) / (end - start - 1) };
}

function sampleAt(photo: Scene['photos'][number], frame: number, start: number) {
  return sampleAtVideoFrame(photo, frame - start);
}

export const rollover: Template = {
  id: 'rollover',
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  assetsAt(frame, scene): AssetReq[] {
    const { photo, start } = photoAt(frame, scene);
    const sample = sampleAt(photo, frame, start);
    return [{ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
  },
  draw(ctx, frame, scene, assets) {
    const { width, height } = STAGE;
    const { photo, start, zoom } = photoAt(frame, scene);
    coverPhoto(ctx, assets(photo.id, 'L', sampleAt(photo, frame, start)), photo, 0, 0, width, height, zoom);
    const { option = 0, amount = 100 } = scene.adjustment ?? {};
    ctx.fillStyle = ['rgba(0, 0, 0, 0.28)', 'transparent', 'rgba(0, 0, 0, 0.54)'][option]!;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#fff';

    const scale = amount / 100;
    ctx.translate(width * (1 - scale) / 2, height * (1 - scale) / 2);
    ctx.scale(scale, scale);
    drawYear(ctx, scene, {
      day: Math.round((365 * frame) / (TOTAL - 1)),
      rolled: rollProgress(frame),
      oldOpacity: ease.smooth((ROLLED - frame) / 6),
    });
  },
};
