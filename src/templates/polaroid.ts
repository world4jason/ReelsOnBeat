import { distribute, ease, FPS, layout, pacedFrames } from '../core/timeline';
import { rng } from '../core/rng';
import { type AssetReq, type Scene, STAGE, type Template } from './contract';
import { coverPhoto, displayFont, fitText, placed } from './shared/draw';

// Polaroids drop onto a table and stack up.
const INTRO = 36;
const OUTRO = 45;
/** Earlier cards still drawn under the newest; the ones below them are hidden anyway. */
const PILE = 6;
const CARD = { width: 760, height: 920, edge: 40, photo: 680 };

const frames = (n: number) => pacedFrames(n, 10);

/** The newest card at `frame`, and how many frames ago it dropped. */
function topAt(frame: number, scene: Scene) {
  const n = scene.photos.length;
  const drops = layout(distribute(frames(n) - INTRO - OUTRO, Array.from({ length: n }, () => 1), 1), INTRO);
  const drop = drops.findLast((segment) => frame >= segment.start);
  return drop ? { index: drop.index, age: frame - drop.start, length: drop.end - drop.start } : null;
}

/** The cards on the table, oldest first. Only the newest needs the large photo. */
function cardsAt(frame: number, scene: Scene) {
  const top = topAt(frame, scene);
  if (!top) return { top, cards: [] };
  const first = Math.max(0, top.index - PILE);
  const cards = scene.photos.slice(first, top.index + 1).map((photo, i) => ({
    photo,
    index: first + i,
    tier: (first + i === top.index ? 'L' : 'S') as AssetReq['tier'],
  }));
  return { top, cards };
}

export const polaroid: Template = {
  id: 'polaroid',
  frames,
  durationFor: (n) => frames(n) / FPS,
  assetsAt: (frame, scene) => cardsAt(frame, scene).cards.map(({ photo, tier }) => ({ id: photo.id, tier })),
  draw(ctx, frame, scene, assets) {
    const { width, height } = STAGE;
    const family = displayFont(scene);
    ctx.fillStyle = '#eadfce';
    ctx.fillRect(0, 0, width, height);
    fitText(ctx, scene.title, width / 2, 240, { size: 200, family, color: '#2a241d', maxWidth: 960 });
    fitText(ctx, scene.subtitle, width / 2, 392, { size: 56, family, color: '#6b6155', maxWidth: 960 });

    const { top, cards } = cardsAt(frame, scene);
    for (const { photo, index, tier } of cards) {
      const random = rng(scene.seed + index * 7919);
      const angle = ((random() * 16 - 8) * Math.PI) / 180;
      const x = width / 2 + random() * 120 - 60;
      const y = 1030 + random() * 120 - 60;
      // Only the newest card is still falling.
      const fall = top && index === top.index ? (top.age + 1) / Math.min(10, top.length) : 1;
      placed(ctx, x, y, 1.25 - 0.25 * ease.outBack(fall), angle, () => {
        const left = -CARD.width / 2;
        const up = -CARD.height / 2;
        ctx.globalAlpha = ease.outCubic(fall * 2);
        // A flat shadow looks the same at every output size.
        ctx.fillStyle = 'rgba(60, 40, 20, 0.16)';
        ctx.fillRect(left + 8, up + 18, CARD.width, CARD.height);
        ctx.fillStyle = '#fff';
        ctx.fillRect(left, up, CARD.width, CARD.height);
        coverPhoto(ctx, assets(photo.id, tier), photo, left + CARD.edge, up + CARD.edge, CARD.photo, CARD.photo);
        const below = up + CARD.edge + CARD.photo;
        // Centred in the white strip under the photo.
        fitText(ctx, photo.caption, 0, (below + up + CARD.height) / 2, {
          size: 56,
          weight: 600,
          family: scene.fontStack,
          color: '#2a241d',
          maxWidth: CARD.photo,
        });
      });
    }

    ctx.globalAlpha = ease.outCubic((frame - (frames(scene.photos.length) - OUTRO)) / 12);
    fitText(ctx, scene.strings.outro, width / 2, 1700, { size: 90, family, color: '#2a241d', maxWidth: 960 });
  },
};
