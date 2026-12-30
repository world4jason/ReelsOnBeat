import { YEAR } from '../config/brand';
import { FPS, pacedFrames } from '../core/timeline';
import { type Scene, STAGE, type Template } from './contract';
import { coverPhoto, displayFont, fitText } from './shared/draw';

// A 35mm strip rolls past: a title cell, one cell per photo, a last cell with the thanks.
const INTRO = 36;
const OUTRO = 45;
const STRIP = { left: 130, width: 820 };
const CELL = { left: 220, width: 640, height: 820, pitch: 920 };
const HOLE = { width: 40, height: 56, pitch: 115 };

const frames = (n: number) => pacedFrames(n, 12);

/** Which cell is at the centre of the screen. Fractions are between two cells. */
function positionAt(frame: number, n: number) {
  const rolling = frames(n) - INTRO - OUTRO;
  return Math.min(1, Math.max(0, (frame - INTRO) / rolling)) * (n + 1);
}

/** The cells on screen, at most three, with the y of each centre. Cell 0 is the title, n + 1 the end. */
function cellsAt(frame: number, scene: Scene) {
  const n = scene.photos.length;
  const position = positionAt(frame, n);
  const cells: { cell: number; y: number }[] = [];
  for (let cell = 0; cell <= n + 1; cell++) {
    const y = STAGE.height / 2 + (cell - position) * CELL.pitch;
    if (Math.abs(y - STAGE.height / 2) < (STAGE.height + CELL.height) / 2) cells.push({ cell, y });
  }
  return cells;
}

/** The months run in photo order from January to December. */
function stampOf(index: number, n: number) {
  const month = 1 + Math.round((index * 11) / Math.max(1, n - 1));
  return `'${String(YEAR % 100).padStart(2, '0')} ${String(month).padStart(2, '0')}`;
}

export const film: Template = {
  id: 'film',
  frames,
  durationFor: (n) => frames(n) / FPS,
  assetsAt: (frame, scene) =>
    cellsAt(frame, scene).flatMap(({ cell }) => {
      const photo = scene.photos[cell - 1];
      return photo ? [{ id: photo.id, tier: 'L' as const }] : [];
    }),
  draw(ctx, frame, scene, assets) {
    const { width, height } = STAGE;
    const n = scene.photos.length;
    const family = displayFont(scene);
    ctx.fillStyle = '#2b2723';
    ctx.fillRect(STRIP.left, 0, STRIP.width, height);

    // The sprocket holes move with the strip.
    ctx.fillStyle = '#e9e2d6';
    const shift = (positionAt(frame, n) * CELL.pitch) % HOLE.pitch;
    for (let y = -shift; y < height; y += HOLE.pitch) {
      ctx.fillRect(STRIP.left + 25, y, HOLE.width, HOLE.height);
      ctx.fillRect(STRIP.left + STRIP.width - 25 - HOLE.width, y, HOLE.width, HOLE.height);
    }

    for (const { cell, y } of cellsAt(frame, scene)) {
      const top = y - CELL.height / 2;
      const photo = scene.photos[cell - 1];
      if (photo) {
        coverPhoto(ctx, assets(photo.id, 'L'), photo, CELL.left, top, CELL.width, CELL.height);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
        ctx.fillRect(CELL.left + CELL.width - 210, top + CELL.height - 100, 190, 80);
        fitText(ctx, stampOf(cell - 1, n), CELL.left + CELL.width - 40, top + CELL.height - 58, {
          size: 56,
          family,
          color: '#ff9a2e',
          maxWidth: 160,
          align: 'right',
        });
        continue;
      }
      ctx.fillStyle = '#e9e2d6';
      ctx.fillRect(CELL.left, top, CELL.width, CELL.height);
      const style = { family, color: '#2b2723', maxWidth: CELL.width - 80 };
      if (cell === 0) {
        fitText(ctx, scene.title, width / 2, y - 50, { ...style, size: 200 });
        fitText(ctx, scene.subtitle, width / 2, y + 120, { ...style, size: 60 });
      } else fitText(ctx, scene.strings.outro, width / 2, y, { ...style, size: 90 });
    }

    // Fades to black at both ends, so the strip leaves the frame softly and the corner stays plain.
    for (const [from, to] of [
      [0, 260],
      [height, height - 260],
    ] as const) {
      const shade = ctx.createLinearGradient(0, from, 0, to);
      shade.addColorStop(0, '#111');
      shade.addColorStop(0.35, '#111');
      shade.addColorStop(1, 'rgba(17, 17, 17, 0)');
      ctx.fillStyle = shade;
      ctx.fillRect(0, Math.min(from, to), width, 260);
    }
  },
};
