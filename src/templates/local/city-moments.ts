import { ease } from '../../core/timeline';
import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type ScenePhoto, type Template } from '../contract';
import { TITLE, titleLine } from '../shared/title-line';
import { sampleAtVideoFrame } from '../shared/video-timing';
import { clamp, photo, uniqueRequests } from './collage-utils';

const W = 720, H = 1280, TOTAL = 1830;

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

const CUTS = [OPENING_END, 220, 284, 348, 411, 475, 538, 602, 665, 729, 792, 856, 920, 983, 1047, 1110, 1174, 1237, 1301, 1365, 1428, 1492, 1555, 1619, 1682, 1746, TOTAL];
const LAST_ACCENT = 1793;
type Shot = { index: number; start: number; end: number };
function currentShot(frame: number, photoCount: number): Shot {
  let i = 0;
  while (i + 1 < CUTS.length && frame >= CUTS[i + 1]!) i++;
  const start = CUTS[i]!;
  const end = CUTS[i + 1] ?? TOTAL;
  if (photoCount >= 34 && start === 1746) {
    return frame < LAST_ACCENT
      ? { index: PANELS.length + i, start, end: LAST_ACCENT }
      : { index: PANELS.length + i + 1, start: LAST_ACCENT, end };
  }
  return { index: PANELS.length + i, start, end };
}
function activeShot(frame: number, scene: Scene) {
  const shot = currentShot(frame, scene.photos.length);
  const index = ((shot.index % scene.photos.length) + scene.photos.length) % scene.photos.length;
  const item = scene.photos[index]!;
  const sample = sampleAtVideoFrame(item, frame - shot.start);
  return { shot, item, sample };
}
function sceneImage(ctx: Ctx2D, frame: number, item: ScenePhoto, source: CanvasImageSource, index: number, start: number, end: number) {
  const p = clamp((frame - start) / Math.max(1, end - start));
  const zoom = 1.035 + .07 * ease.inOutCubic(p);
  const drift = (p - .5) * 18 * (index % 2 ? -1 : 1);
  // Keep the output-stage clip fixed while the overscanned image moves under it.
  // The expanded box also preserves the edge coverage when a user framing is set.
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
  photo(ctx, source, item, drift - 12, -12, W + 24, H + 24, { zoom });
  ctx.restore();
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
function transitionFlash(ctx: Ctx2D, frame: number) {
  const flash = frame === 346 ? { x: 0, alpha: .22 }
    : frame === 347 ? { x: 0, alpha: .68 }
    : frame === 348 ? { x: W / 2, alpha: .68 }
    : frame === 349 ? { x: W / 2, alpha: .22 }
    : undefined;
  if (!flash) return;
  ctx.fillStyle = `rgba(255,249,232,${flash.alpha})`;
  ctx.fillRect(flash.x, 0, W / 2, H);
}
function storyTitle(ctx: Ctx2D, scene: Scene, flash: boolean) {
  const shadow = { x: 2, y: 2, color: 'rgba(0,0,0,.5)' };
  const line = { color: '#fff', maxWidth: W * 0.87, shadow };
  titleLine(ctx, 'Recap', { ...line, x: 305, y: 590, size: 60, family: TITLE.pen, stretch: 0.9, stroke: 1.4 });
  titleLine(ctx, (scene.title.trim() || 'MOMENT').toUpperCase(), {
    ...line, x: 360.5, y: 665, size: 71, family: TITLE.sans, weight: 900, stretch: 0.926,
  });
  // The credit is set larger on the opening flash than on the returning card.
  titleLine(ctx, scene.subtitle.toUpperCase(), flash
    ? { ...line, x: 360.5, y: 687, size: 18.6, family: TITLE.sans, weight: 500, stretch: 1.09 }
    : { ...line, x: 360, y: 689, size: 14.5, family: TITLE.sans, weight: 500, stretch: 1.08 });
}
function drawOpening(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  const { cells, title } = openingAt(frame, scene);
  for (const { panel, item, sample } of cells)
    photo(ctx, get(item.id, 'L', sample), item, panel.x, panel.y, panel.w, panel.h, { zoom: 1 });
  if (title) storyTitle(ctx, scene, frame < FLASH_END);
}
export const template: Template = {
  id: 'city-moments', soundtrack: 'city-moments', stage: { width: W, height: H },
  frames: () => TOTAL, durationFor: () => TOTAL/30,
  assetsAt(frame, scene): AssetReq[] {
    if (frame < OPENING_END) return uniqueRequests(openingAt(frame, scene).cells
      .map(({ item, sample }) => ({ id: item.id, tier: 'L', ...(sample === undefined ? {} : { sample }) })));
    const { item, sample } = activeShot(frame, scene);
    return [{ id: item.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }];
  },
  draw(ctx, frame, scene, get) {
    if (frame < OPENING_END) { drawOpening(ctx, frame, scene, get); return; }
    const { shot, item, sample } = activeShot(frame, scene);
    sceneImage(ctx, frame, item, get(item.id, 'L', sample), shot.index, shot.start, shot.end);
    landingFlash(ctx, frame);
    transitionFlash(ctx, frame);
  },
};
