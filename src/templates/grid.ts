import { YEAR } from '../config/brand';
import { distribute, ease, FPS, layout, locate, pacedFrames } from '../core/timeline';
import { type Scene, type ScenePhoto, STAGE, type Template } from './contract';
import { coverPhoto, displayFont, fitText, placed } from './shared/draw';

// 3×3 pages fill cell by cell, then the view pulls back from the year spelled out in photos.
const MOSAIC = 105;
const ZOOM = 60;
const CELL = 320;
const GAP = 16;
const TILE = 130;

/** 3×5 digits, one string per row. */
const DIGITS = [
  '111101101101111', '010110010010111', '111001111100111', '111001111001111', '101101111001001',
  '111100111001111', '111100111101111', '111001001001001', '111101111101111', '111101111001111',
];

/** The lit tiles of the four digits of the year, two over two: 7 columns by 11 rows. */
const LIT = [...String(YEAR)].flatMap((digit, i) =>
  [...DIGITS[Number(digit)]!].flatMap((on, at) =>
    on === '1' ? [{ column: (i % 2) * 4 + (at % 3), row: Math.floor(i / 2) * 6 + Math.floor(at / 3) }] : [],
  ),
);

const frames = (n: number) => pacedFrames(n, 8);

/** The nine photos of the page showing at `frame`, or `null` once the mosaic has started. */
function pageAt(frame: number, scene: Scene) {
  const n = scene.photos.length;
  const pages = Math.ceil(n / 9);
  const segments = layout(distribute(frames(n) - MOSAIC, Array.from({ length: pages }, () => 1), 1));
  const hit = locate(segments, frame);
  if (!hit) return null;
  const { start, end } = segments[hit.index]!;
  // A short last page starts over from the first photos, so no cell stays empty.
  const photos = Array.from({ length: 9 }, (_, cell) => scene.photos[(hit.index * 9 + cell) % n]!);
  return { photos, age: frame - start, step: Math.floor(((end - start) * 0.7) / 9) };
}

const small = (photos: readonly ScenePhoto[]) =>
  [...new Set(photos.map((photo) => photo.id))].map((id) => ({ id, tier: 'S' as const }));

export const grid: Template = {
  id: 'grid',
  frames,
  durationFor: (n) => frames(n) / FPS,
  assetsAt: (frame, scene) => small(pageAt(frame, scene)?.photos ?? scene.photos.slice(0, LIT.length)),
  draw(ctx, frame, scene, assets) {
    const { width, height } = STAGE;
    const family = displayFont(scene);
    const ink = '#17171b';
    ctx.fillStyle = '#f3efe9';
    ctx.fillRect(0, 0, width, height);

    const page = pageAt(frame, scene);
    if (page) {
      fitText(ctx, scene.title, width / 2, 250, { size: 220, family, color: ink, maxWidth: 960 });
      const left = (width - 3 * CELL - 2 * GAP) / 2;
      const top = (height - 3 * CELL - 2 * GAP) / 2;
      page.photos.forEach((photo, cell) => {
        const shown = (page.age - cell * page.step + 1) / 8;
        if (shown <= 0) return;
        const x = left + (cell % 3) * (CELL + GAP) + CELL / 2;
        const y = top + Math.floor(cell / 3) * (CELL + GAP) + CELL / 2;
        placed(ctx, x, y, 0.6 + 0.4 * ease.outBack(shown), 0, () => {
          coverPhoto(ctx, assets(photo.id, 'S'), photo, -CELL / 2, -CELL / 2, CELL, CELL);
        });
      });
      fitText(ctx, scene.subtitle, width / 2, 1660, { size: 70, family, color: ink, maxWidth: 960 });
      return;
    }

    const since = frame - (frames(scene.photos.length) - MOSAIC);
    const scale = 3.2 - 2.2 * ease.inOutCubic(since / ZOOM);
    placed(ctx, width / 2, height / 2 - 100, scale, 0, () => {
      LIT.forEach(({ column, row }, i) => {
        const photo = scene.photos[i % scene.photos.length]!;
        const x = (column - 3.5) * TILE;
        const y = (row - 5.5) * TILE;
        coverPhoto(ctx, assets(photo.id, 'S'), photo, x + 3, y + 3, TILE - 6, TILE - 6);
      });
    });
    ctx.globalAlpha = ease.outCubic((since - ZOOM + 12) / 12);
    fitText(ctx, scene.strings.outro, width / 2, 1710, { size: 100, family, color: ink, maxWidth: 960 });
  },
};
