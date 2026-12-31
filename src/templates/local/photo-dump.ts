import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type Template } from '../contract';
import { clamp, image, photo, photoRequest, smooth, text, uniqueRequests } from './collage-utils';

const W = 720, H = 1280, TOTAL = 1800;
const COLLAGE_CARD_FRAMES = 15;
const COLLAGE_FRAMES = 204;
const CUTS = [204, 287, 388, 404, 420, 436, 454, 471, 489, 505, 522, 538, 557, 573, 590, 607, 625, 642, 659, 677, 695, 712, 730, 748, 765, 783, 800, 818, 836, 854, 872, 889, 908, 926, 944, 963, 981, 1000, 1019, 1037, 1056, 1074, 1093, 1111, 1130, 1148, 1167, 1185, 1204, 1222, 1241, 1259, 1278, 1296, 1314, 1333, 1351, 1370, 1388, 1407, 1425, 1444, 1462, 1481, 1499, 1518, 1536, 1555, 1573, 1592, 1610, 1629, 1647, 1666, 1684, 1702, 1720, 1738, 1756, 1774, 1790, TOTAL];
const CARDS = [
  [18, 42, 284, 245], [335, 120, 335, 300], [95, 330, 280, 295], [390, 463, 274, 250],
  [22, 680, 309, 290], [362, 742, 316, 305], [90, 957, 285, 267], [397, 1056, 295, 188],
  [12, 110, 250, 280], [288, 685, 262, 230], [230, 315, 284, 280], [420, 71, 260, 300],
] as const;

function collage(ctx: Ctx2D, f: number, scene: Scene, get: AssetLookup) {
  ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#ebe4d4'; ctx.fillRect(0, 0, W, 16);
  const visible = Math.min(CARDS.length, scene.photos.length, Math.max(1, Math.floor(f / COLLAGE_CARD_FRAMES) + 1));
  for (let i = 0; i < visible; i++) {
    const [x, y, w, h] = CARDS[i]!;
    const at = i * COLLAGE_CARD_FRAMES;
    const t = smooth((f - at) / 16);
    const rotation = (i % 2 ? 1 : -1) * (0.018 + 0.012 * smooth((f - 210) / 60));
    const current = image(scene, get, i, f, 0, TOTAL, 'S');
    const border = 7;
    ctx.save();
    ctx.shadowColor = 'rgba(32,25,14,.22)'; ctx.shadowBlur = 9; ctx.shadowOffsetY = 4;
    ctx.fillStyle = '#fffcf6'; ctx.fillRect(x - border, y - border, w + border * 2, h + border * 2);
    ctx.restore();
    photo(ctx, current.source, current.item, x, y, w, h, { zoom: 1.03 + 0.035 * t, alpha: t, rotate: rotation });
  }
  if (f > 206) {
    ctx.fillStyle = '#f4f0e655'; ctx.fillRect(0, 0, W, H);
    text(ctx, scene.title, W / 2, H - 68, 25, '#494137', W * .75, { family: 'Georgia, serif', weight: 500 });
  }
}
function slideshow(ctx: Ctx2D, f: number, scene: Scene, get: AssetLookup) {
  let n = 0;
  while (n + 1 < CUTS.length && f >= CUTS[n + 1]!) n++;
  const start = CUTS[n]!, end = CUTS[n + 1] ?? TOTAL;
  const current = image(scene, get, CARDS.length + n, f, 0, TOTAL);
  const progress = clamp((f - start) / Math.max(1, end - start));
  photo(ctx, current.source, current.item, 0, 0, W, H, { zoom: 1.04 + .065 * progress });
  const shade = ctx.createLinearGradient(0, H * .54, 0, H);
  shade.addColorStop(0, '#0000'); shade.addColorStop(1, '#0a080a8c');
  ctx.fillStyle = shade; ctx.fillRect(0, 0, W, H);
  if (f < 290) text(ctx, scene.title, W / 2, H * .80, 35, '#fff', W * .8, { family: 'Georgia, serif', weight: 500, shadow: true });
}

export const template: Template = {
  id: 'photo-dump', soundtrack: 'photo-dump', stage: { width: W, height: H },
  frames: () => TOTAL, durationFor: () => TOTAL / 30,
  assetsAt(frame, scene): AssetReq[] {
    if (scene.photos.length === 0) return [];
    if (frame < COLLAGE_FRAMES) {
      const visible = Math.min(CARDS.length, scene.photos.length, Math.max(1, Math.floor(frame / COLLAGE_CARD_FRAMES) + 1));
      return uniqueRequests(Array.from({ length: visible }, (_, i) => photoRequest(scene, i, frame, TOTAL, 'S')));
    }
    let cut = 0;
    while (cut + 1 < CUTS.length && frame >= CUTS[cut + 1]!) cut++;
    return [photoRequest(scene, CARDS.length + cut, frame, TOTAL)];
  },
  draw(ctx, frame, scene, get) {
    if (frame < COLLAGE_FRAMES) collage(ctx, frame, scene, get);
    else slideshow(ctx, frame, scene, get);
  },
};
