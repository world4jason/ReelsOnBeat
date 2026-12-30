import { ease } from '../../core/timeline';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type Template } from '../contract';
import { clamp, image, photo, photoRequest, text } from './collage-utils';

const W = 720, H = 1280, TOTAL = 1800;
const CUTS = [0, 77, 141, 220, 284, 346, 350, 411, 475, 538, 602, 665, 729, 792, 856, 920, 983, 1047, 1110, 1174, 1237, 1301, 1365, 1428, 1492, 1555, 1619, 1682, 1746, TOTAL];
function currentShot(frame: number) {
  let i = 0;
  while (i + 1 < CUTS.length && frame >= CUTS[i + 1]!) i++;
  return { index: i, start: CUTS[i]!, end: CUTS[i + 1] ?? TOTAL };
}
function sceneImage(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup, index: number, start: number, end: number) {
  const item = image(scene, get, index, frame, 0, TOTAL);
  const p = clamp((frame - start) / Math.max(1, end - start));
  const zoom = 1.035 + .07 * ease.inOutCubic(p);
  const drift = (p - .5) * 18 * (index % 2 ? -1 : 1);
  photo(ctx, item.source, item.item, drift, 0, W, H, { zoom });
  const shade = ctx.createLinearGradient(0, H*.36, 0, H);
  shade.addColorStop(0, 'rgba(0,0,0,.05)'); shade.addColorStop(.45, 'rgba(0,0,0,.04)'); shade.addColorStop(1, 'rgba(0,0,0,.44)');
  ctx.fillStyle = shade; ctx.fillRect(0, 0, W, H);
}
function storyTitle(ctx: Ctx2D, frame: number, scene: Scene) {
  const alpha = ease.smooth(frame/22) * (1 - ease.smooth((frame-440)/36));
  if (alpha <= 0) return;
  ctx.save(); ctx.globalAlpha *= alpha;
  const center = H * .52;
  text(ctx, 'Keep this', W/2, center-42, 34, '#fff', W*.78, { family: 'Georgia, serif', weight: 400, shadow: true });
  text(ctx, 'MOMENT', W/2, center+5, 62, '#fff', W*.87, { family: 'Arial, sans-serif', weight: 800, shadow: true });
  text(ctx, scene.title + (scene.subtitle ? '  ·  ' + scene.subtitle : ''), W/2, center+57, 13, '#fff', W*.78, { family: 'Arial, sans-serif', weight: 500, shadow: true });
  ctx.restore();
}
export const template: Template = {
  id: 'city-moments', soundtrack: 'city-moments', stage: { width: W, height: H },
  frames: () => TOTAL, durationFor: () => TOTAL/30,
  assetsAt(frame, scene): AssetReq[] {
    const shot = currentShot(frame);
    return [photoRequest(scene, shot.index, frame, TOTAL)];
  },
  draw(ctx, frame, scene, get) {
    const shot = currentShot(frame);
    sceneImage(ctx, frame, scene, get, shot.index, shot.start, shot.end);
    storyTitle(ctx, frame, scene);
  },
};
