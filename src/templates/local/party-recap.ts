import { FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, Template } from '../contract';
import { TITLE, titleLine } from '../shared/title-line';
import { paintSlot, requestFor } from './recap-cut-utils';

const W = 1080;
const H = 1920;
const TOTAL = 551;
const INTRO_END = 90;
const INTRO_SLOTS = 3;
const MAIN_SLOTS = 32;
const INTRO_TRIPTYCH_END = 3;
const INTRO_FIRST_CUT_END = 40;
const INTRO_SECOND_CUT_END = 60;
const INTRO_TITLE_RETURN = 46;
const INTRO_TAIL_END = 105;
const MOSAIC_FIRST_SLOT = 13;
const MOSAIC_END_SLOT = 17;
const MOSAIC_PHASES = [0, 13, 31, 40] as const;

export const slots = 35;
/** Quarter-note cadence at the source's 127 BPM. */
export const step = 1800 / 127;

function mainSlot(frame: number) {
  return Math.min(MAIN_SLOTS - 1, Math.max(0, Math.floor((frame - INTRO_END) / step)));
}

function mosaicAt(frame: number) {
  const first = INTRO_END + MOSAIC_FIRST_SLOT * step;
  const end = INTRO_END + MOSAIC_END_SLOT * step;
  if (frame < first || frame >= end) return undefined;
  let count = 0;
  for (const phase of MOSAIC_PHASES) {
    if (frame - first >= phase) count++;
  }
  return { start: first, end, count, baseIndex: INTRO_SLOTS + MOSAIC_FIRST_SLOT - 1 };
}

function title(ctx: Ctx2D, scene: Scene) {
  const shade = ctx.createLinearGradient(0, H * 0.29, 0, H * 0.68);
  shade.addColorStop(0, 'rgba(5,4,12,0)');
  shade.addColorStop(0.5, 'rgba(5,4,12,.6)');
  shade.addColorStop(1, 'rgba(5,4,12,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, H * 0.28, W, H * 0.4);
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.42)';
  ctx.shadowBlur = 14;
  titleLine(ctx, scene.title.toUpperCase(), {
    x: 547, y: 960, size: 233, family: TITLE.condensed, weight: 900, color: '#fff', maxWidth: W * 0.85,
    stretch: 0.95, tracking: 9,
  });
  titleLine(ctx, scene.subtitle.toUpperCase(), {
    x: 542, y: 1090, size: 119, family: TITLE.garamond, color: '#fff', maxWidth: W * 0.78, tracking: 46,
  });
  ctx.restore();
}

function draw(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  ctx.fillStyle = '#080710';
  ctx.fillRect(0, 0, W, H);
  if (frame < INTRO_END) {
    const gap = 9;
    const height = (H - gap * 2) / 3;
    const boxes = [
      { x: 0, y: 0, width: W, height },
      { x: 0, y: height + gap, width: W, height },
      { x: 0, y: (height + gap) * 2, width: W, height },
    ];
    if (frame < INTRO_TRIPTYCH_END || frame >= INTRO_SECOND_CUT_END) {
      for (let i = 0; i < INTRO_SLOTS; i++) {
        const box = boxes[i]!;
        const start = frame < INTRO_TRIPTYCH_END ? 0 : INTRO_SECOND_CUT_END;
        const end = frame < INTRO_TRIPTYCH_END ? INTRO_TRIPTYCH_END : INTRO_TAIL_END;
        const progress = (frame - start) / Math.max(1, end - start);
        const zoom = 1.04 + progress * 0.045 + i * 0.006;
        paintSlot(ctx, scene, get, i, frame, start, end, box, zoom);
      }
      // The reference returns to the three-panel title composition before its flash cut.
      if (frame >= INTRO_SECOND_CUT_END || frame < INTRO_TRIPTYCH_END) {
        ctx.fillStyle = 'rgba(5,4,12,.27)';
        ctx.fillRect(0, boxes[1]!.y, W, boxes[1]!.height);
        title(ctx, scene);
      }
      if (frame >= INTRO_END - 5) {
        ctx.fillStyle = `rgba(255,255,255,${(INTRO_END - 1 - frame) / 4 * 0.9})`;
        ctx.fillRect(0, H * 2 / 3, W, H / 3);
      }
      return;
    }

    const fullIndex = frame < INTRO_FIRST_CUT_END ? 0 : 1;
    const start = frame < INTRO_FIRST_CUT_END ? INTRO_TRIPTYCH_END : INTRO_FIRST_CUT_END;
    const end = frame < INTRO_FIRST_CUT_END ? INTRO_FIRST_CUT_END : INTRO_SECOND_CUT_END;
    const progress = (frame - start) / Math.max(1, end - start);
    paintSlot(ctx, scene, get, fullIndex, frame, start, end,
      { x: -18, y: -18, width: W + 36, height: H + 36 }, 1.035 + progress * 0.04);
    if (fullIndex === 1 && frame >= INTRO_TITLE_RETURN) title(ctx, scene);
    return;
  }

  if (frame < INTRO_TAIL_END) {
    const boxes = [
      { x: 0, y: 0, width: W, height: H / 3 },
      { x: 0, y: H / 3, width: W, height: H / 3 },
      { x: 0, y: H * 2 / 3, width: W, height: H / 3 },
    ];
    const progress = (frame - INTRO_SECOND_CUT_END) / (INTRO_TAIL_END - INTRO_SECOND_CUT_END);
    for (let i = 0; i < 2; i++) {
      paintSlot(ctx, scene, get, i, frame, INTRO_SECOND_CUT_END, INTRO_TAIL_END, boxes[i]!, 1.04 + progress * 0.045 + i * 0.006);
    }
    paintSlot(ctx, scene, get, 3, frame, INTRO_END, INTRO_TAIL_END, boxes[2]!);
    ctx.fillStyle = 'rgba(5,4,12,.27)';
    ctx.fillRect(0, boxes[1]!.y, W, boxes[1]!.height);
    title(ctx, scene);
    return;
  }

  const mosaic = mosaicAt(frame);
  if (mosaic) {
    const baseStart = INTRO_END + (mosaic.baseIndex - INTRO_SLOTS) * step;
    paintSlot(ctx, scene, get, mosaic.baseIndex, frame, baseStart, baseStart + step,
      { x: 0, y: 0, width: W, height: H }, 1.04);
    const cells = [
      { x: 0, y: 0, width: W / 2, height: H / 2 },
      { x: W / 2, y: 0, width: W / 2, height: H / 2 },
      { x: W / 2, y: H / 2, width: W / 2, height: H / 2 },
      { x: 0, y: H / 2, width: W / 2, height: H / 2 },
    ];
    for (let cell = 0; cell < mosaic.count; cell++) {
      const index = INTRO_SLOTS + MOSAIC_FIRST_SLOT + cell;
      const start = INTRO_END + (index - INTRO_SLOTS) * step;
      paintSlot(ctx, scene, get, index, frame, start, start + step, cells[cell]!, 1.04);
    }
    return;
  }

  const index = INTRO_SLOTS + mainSlot(frame);
  const start = INTRO_END + mainSlot(frame) * step;
  const end = Math.min(TOTAL, INTRO_END + (mainSlot(frame) + 1) * step);
  const progress = Math.max(0, Math.min(1, (frame - start) / Math.max(1, end - start)));
  const direction = mainSlot(frame) % 2 === 0 ? 1 : -1;
  const dx = direction * (progress - 0.5) * W * 0.018;
  ctx.save();
  ctx.translate(dx, 0);
  paintSlot(ctx, scene, get, index, frame, start, end, { x: -18, y: -18, width: W + 36, height: H + 36 }, 1.04 + progress * 0.035);
  ctx.restore();

}

export const template: Template = {
  id: 'party-recap',
  soundtrack: 'party-recap',
  stage: { width: W, height: H },
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  partialFrames(count) {
    if (count >= slots) return undefined;
    if (count <= INTRO_SLOTS) return INTRO_END;
    return Math.min(TOTAL, Math.ceil(INTRO_END + (count - INTRO_SLOTS) * step));
  },
  assetsAt(frame, scene): AssetReq[] {
    if (frame < INTRO_END) {
      if (frame < INTRO_TRIPTYCH_END || frame >= INTRO_SECOND_CUT_END) {
        const start = frame < INTRO_TRIPTYCH_END ? 0 : INTRO_SECOND_CUT_END;
        const end = frame < INTRO_TRIPTYCH_END ? INTRO_TRIPTYCH_END : INTRO_TAIL_END;
        const indices = [0, 1, 2];
        return indices.flatMap(index => requestFor(scene, index, frame, start, end));
      }
      const index = frame < INTRO_FIRST_CUT_END ? 0 : 1;
      const start = frame < INTRO_FIRST_CUT_END ? INTRO_TRIPTYCH_END : INTRO_FIRST_CUT_END;
      const end = frame < INTRO_FIRST_CUT_END ? INTRO_FIRST_CUT_END : INTRO_SECOND_CUT_END;
      return requestFor(scene, index, frame, start, end);
    }
    if (frame < INTRO_TAIL_END) {
      return [0, 1, 3].flatMap(index => requestFor(scene, index, frame, index === 3 ? INTRO_END : INTRO_SECOND_CUT_END, INTRO_TAIL_END));
    }
    const mosaic = mosaicAt(frame);
    if (mosaic) {
      const baseStart = INTRO_END + (mosaic.baseIndex - INTRO_SLOTS) * step;
      return [
        ...requestFor(scene, mosaic.baseIndex, frame, baseStart, baseStart + step),
        ...Array.from({ length: mosaic.count }, (_, cell) => {
          const index = INTRO_SLOTS + MOSAIC_FIRST_SLOT + cell;
          const start = INTRO_END + (index - INTRO_SLOTS) * step;
          return requestFor(scene, index, frame, start, start + step);
        }).flat(),
      ];
    }
    const index = INTRO_SLOTS + mainSlot(frame);
    const start = INTRO_END + mainSlot(frame) * step;
    const end = Math.min(TOTAL, INTRO_END + (mainSlot(frame) + 1) * step);
    return requestFor(scene, index, frame, start, end);
  },
  draw,
};
