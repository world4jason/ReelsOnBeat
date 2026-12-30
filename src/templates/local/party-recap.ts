import { FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, Template } from '../contract';
import { fitText } from '../shared/draw';
import { paintSlot, requestFor, trackedText } from './recap-cut-utils';

const W = 1080;
const H = 1920;
const TOTAL = 551;
const INTRO_END = 90;
const INTRO_SLOTS = 3;
const MAIN_SLOTS = 32;

export const slots = 35;
/** Quarter-note cadence at the source's 127 BPM. */
export const step = 1800 / 127;

function mainSlot(frame: number) {
  return Math.min(MAIN_SLOTS - 1, Math.max(0, Math.floor((frame - INTRO_END) / step)));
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
  fitText(ctx, scene.title.toUpperCase(), W / 2, H * 0.45, {
    size: 180, family: 'Anton, Impact, sans-serif', color: '#fff', maxWidth: W * 0.85, weight: 700,
  });
  trackedText(ctx, scene.subtitle.toUpperCase(), W / 2, H * 0.515, {
    size: 58, family: 'Georgia, serif', color: '#fff', maxWidth: W * 0.78, weight: 500, tracking: 23,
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
    for (let i = 0; i < INTRO_SLOTS; i++) {
      const box = boxes[i]!;
      const progress = frame / INTRO_END;
      const zoom = 1.04 + progress * 0.045 + i * 0.006;
      paintSlot(ctx, scene, get, i, frame, 0, INTRO_END, box, zoom);
    }
    // A dark translucent band makes the replaceable title legible over the centre clip.
    ctx.fillStyle = 'rgba(5,4,12,.27)';
    ctx.fillRect(0, boxes[1]!.y, W, boxes[1]!.height);
    title(ctx, scene);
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
    if (frame < INTRO_END) return [0, 1, 2].flatMap((index) => requestFor(scene, index, frame, 0, INTRO_END));
    const index = INTRO_SLOTS + mainSlot(frame);
    const start = INTRO_END + mainSlot(frame) * step;
    const end = Math.min(TOTAL, INTRO_END + (mainSlot(frame) + 1) * step);
    return requestFor(scene, index, frame, start, end);
  },
  draw,
};
