import { ease } from '../../core/timeline';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type ScenePhoto, type Template } from '../contract';
import { sampleAtVideoFrame } from '../shared/video-timing';
import { clamp, image, photo, photoRequest, text, uniqueRequests } from './collage-utils';

const W = 720, H = 1280, TOTAL = 1800;

// The opening, measured frame by frame on the reference and its music: the
// finished three rows flash, go black, build up again, then a 2x2 grid fills.
const FLASH_END = 3, FLASH_LOOK = 62, TITLE_IN = 60, OPENING_END = 140;
type Panel = { start: number; end: number; x: number; y: number; w: number; h: number };
const ROW_2 = 422, ROW_3 = 854;
const PANELS: readonly Panel[] = [
  { start: 13, end: 76, x: 0, y: 0, w: W, h: ROW_2 },
  { start: 28, end: 76, x: 0, y: ROW_2, w: W, h: ROW_3 - ROW_2 },
  { start: 44, end: 76, x: 0, y: ROW_3, w: W, h: H - ROW_3 },
  { start: 76, end: OPENING_END, x: 0, y: 0, w: W / 2, h: H / 2 },
  { start: 92, end: OPENING_END, x: W / 2, y: H / 2, w: W / 2, h: H / 2 },
  { start: 108, end: OPENING_END, x: 0, y: H / 2, w: W / 2, h: H / 2 },
  { start: 124, end: OPENING_END, x: W / 2, y: 0, w: W / 2, h: H / 2 },
];
type Cell = { panel: Panel; item: ScenePhoto; sample: number | undefined };

function openingAt(frame: number, scene: Scene): { cells: Cell[]; title: boolean } {
  const at = frame < FLASH_END ? FLASH_LOOK : frame;
  const cells = PANELS.flatMap((panel, index) => {
    if (at < panel.start || at >= panel.end) return [];
    const item = scene.photos[index % scene.photos.length]!;
    return [{ panel, item, sample: sampleAtVideoFrame(item, at - panel.start) }];
  });
  return { cells, title: at >= TITLE_IN };
}

const CUTS = [OPENING_END, 220, 284, 346, 350, 411, 475, 538, 602, 665, 729, 792, 856, 920, 983, 1047, 1110, 1174, 1237, 1301, 1365, 1428, 1492, 1555, 1619, 1682, 1746, TOTAL];
function currentShot(frame: number) {
  let i = 0;
  while (i + 1 < CUTS.length && frame >= CUTS[i + 1]!) i++;
  return { index: PANELS.length + i, start: CUTS[i]!, end: CUTS[i + 1] ?? TOTAL };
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
/** The first full-screen shot lands overexposed and settles within half a second. */
function landingFlash(ctx: Ctx2D, frame: number) {
  const alpha = .45 * (1 - ease.smooth(clamp((frame - OPENING_END) / 12)));
  if (alpha <= 0) return;
  ctx.fillStyle = `rgba(245,246,236,${alpha})`; ctx.fillRect(0, 0, W, H);
}
function storyTitle(ctx: Ctx2D, scene: Scene) {
  const center = H / 2;
  text(ctx, 'Keep this', W/2, center-47, 34, '#fff', W*.78, { family: 'Georgia, serif', weight: 400, shadow: true });
  text(ctx, 'MOMENT', W/2, center, 62, '#fff', W*.87, { family: 'Arial, sans-serif', weight: 800, shadow: true });
  text(ctx, scene.title + (scene.subtitle ? '  ·  ' + scene.subtitle : ''), W/2, center+46, 13, '#fff', W*.78, { family: 'Arial, sans-serif', weight: 500, shadow: true });
}
function drawOpening(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const { cells, title } = openingAt(frame, scene);
  for (const { panel, item, sample } of cells)
    photo(ctx, get(item.id, 'L', sample), item, panel.x, panel.y, panel.w, panel.h, { zoom: 1 });
  if (title) storyTitle(ctx, scene);
}
export const template: Template = {
  id: 'city-moments', soundtrack: 'city-moments', stage: { width: W, height: H },
  frames: () => TOTAL, durationFor: () => TOTAL/30,
  assetsAt(frame, scene): AssetReq[] {
    if (frame < OPENING_END) return uniqueRequests(openingAt(frame, scene).cells
      .map(({ item, sample }) => ({ id: item.id, tier: 'L', ...(sample === undefined ? {} : { sample }) })));
    return [photoRequest(scene, currentShot(frame).index, frame, TOTAL)];
  },
  draw(ctx, frame, scene, get) {
    if (frame < OPENING_END) { drawOpening(ctx, frame, scene, get); return; }
    const shot = currentShot(frame);
    sceneImage(ctx, frame, scene, get, shot.index, shot.start, shot.end);
    landingFlash(ctx, frame);
  },
};
