import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type ScenePhoto } from '../contract';
import { sampleAtVideoFrame } from '../shared/video-timing';
import { photo, smooth, text, uniqueRequests } from './collage-utils';

const W = 720;
const H = 1280;

/** The opening finishes on twelve overlapping photographs. */
export const COLLAGE_SLOTS = 12;

type Card = readonly [x: number, y: number, width: number, height: number];

// Positions are measured on the settled collage at source frames 180–184.
// Later entries cover earlier ones at the overlaps, as they do in the reference.
const CARDS: readonly Card[] = [
  [0, 0, 305, 420],
  [240, 0, 290, 420],
  [530, 0, 190, 260],
  [0, 260, 320, 260],
  [530, 260, 190, 180],
  [0, 520, 195, 290],
  [195, 420, 335, 500],
  [530, 440, 190, 360],
  [0, 920, 300, 360],
  [300, 920, 180, 360],
  [480, 920, 240, 180],
  [480, 1040, 240, 240],
];

const COVER_END = 3;
const REVEAL_START = 3;
const REVEAL_STEP = 10;
const REVEAL_FRAMES = 11;
const frameFor = (index: number) => REVEAL_START + index * REVEAL_STEP;

function cardAt(scene: Scene, slot: number, elapsed: number) {
  const item = scene.photos[slot % scene.photos.length]!;
  return {
    item,
    sample: sampleAtVideoFrame(item, elapsed),
  };
}

function visibleCount(frame: number) {
  if (frame < COVER_END) return COLLAGE_SLOTS;
  return Math.min(
    COLLAGE_SLOTS,
    Math.max(1, Math.floor((frame - REVEAL_START) / REVEAL_STEP) + 1),
  );
}

/** Every opening image and its current video sample, shared with drawOpening. */
export function openingAssets(frame: number, scene: Scene): AssetReq[] {
  if (scene.photos.length === 0) return [];
  const count = visibleCount(frame);
  return uniqueRequests(Array.from({ length: count }, (_, slot) => {
    const elapsed = frame < COVER_END ? 0 : Math.max(0, frame - frameFor(slot));
    const { item, sample } = cardAt(scene, slot, elapsed);
    return { id: item.id, tier: 'S' as const, ...(sample === undefined ? {} : { sample }) };
  }));
}

/** F0–2 show the title collage. From F3 it rebuilds in ten-frame steps. */
export function drawOpening(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  ctx.fillStyle = '#f1eedc';
  ctx.fillRect(0, 0, W, H);
  if (scene.photos.length === 0) return;

  const cover = frame < COVER_END;
  const count = visibleCount(frame);
  for (let slot = 0; slot < count; slot++) {
    const itemIndex = slot % scene.photos.length;
    const item: ScenePhoto = scene.photos[itemIndex]!;
    const elapsed = cover ? 0 : Math.max(0, frame - frameFor(slot));
    const sample = sampleAtVideoFrame(item, elapsed);
    const [x, y, width, height] = CARDS[slot]!;
    const alpha = cover ? 1 : .12 + .88 * smooth(elapsed / REVEAL_FRAMES);
    photo(ctx, get(item.id, 'S', sample), item, x, y, width, height, {
      alpha,
      zoom: 1.02,
    });
  }

  if (cover) {
    text(ctx, scene.title.trim() || 'Friendship', W * .5, H * .5, 50, '#fff', W * .65, {
      family: "'Snell Roundhand', cursive",
      weight: 500,
      shadow: true,
    });
  }
}
