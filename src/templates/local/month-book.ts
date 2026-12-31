import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type ScenePhoto, type Template } from '../contract';
import { clamp, photo, smooth, text, uniqueRequests } from './collage-utils';
import { sampleAtVideoFrame, videoDurationSeconds } from '../shared/video-timing';
import { FPS } from '../../core/timeline';

const W = 720, H = 1280, TOTAL = 491;
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const PAPER = '#0c0a15';
const GRID_X = 24, GRID_Y = 224, CELL_W = 210, CELL_H = 244, GAP_X = 20, GAP_Y = 12;
const BPM = 100;
const FIRST_BEAT = 157; // one beat earlier than before; source first cell fades in ~f145-151
const MAX_FRAMES = 60 * FPS;
const OUTRO_FRAMES = 45;

type TimedPhoto = { index: number; start: number; end: number; videoSeconds: number };
type MonthBeatPlan = { items: TimedPhoto[]; total: number; used: number; clipped: boolean };

/** Maximum number of stills that fit on the 100 BPM grid with the outro. */
export function monthBookPhotoCapacity() {
  // The editor plays the native twelve first, then appends extras on the beat
  // grid from frame TOTAL-OUTRO_FRAMES (see native-extension). Capacity must
  // match that path, not the standalone on-beat plan.
  const extrasStart = TOTAL - OUTRO_FRAMES;
  const beatFrames = FPS * 60 / BPM;
  return MONTHS.length + Math.floor((MAX_FRAMES - OUTRO_FRAMES - extrasStart) / beatFrames);
}

function monthBeatPlan(scene: Scene): MonthBeatPlan {
  const beatFrames = FPS * 60 / BPM;
  const items: TimedPhoto[] = [];
  let beat = 0;
  let clipped = false;
  for (let index = 0; index < scene.photos.length; index++) {
    const duration = videoDurationSeconds(scene.photos[index]!);
    const beats = duration > 0 ? Math.max(1, Math.ceil(duration / (60 / BPM))) : 1;
    const start = FIRST_BEAT + Math.round(beat * beatFrames);
    const end = FIRST_BEAT + Math.round((beat + beats) * beatFrames);
    if (start >= MAX_FRAMES - OUTRO_FRAMES) break;
    if (end > MAX_FRAMES - OUTRO_FRAMES && duration === 0) break;
    items.push({ index, start, end: Math.min(end, MAX_FRAMES - OUTRO_FRAMES), videoSeconds: duration });
    if (end > MAX_FRAMES - OUTRO_FRAMES && duration > 0) clipped = true;
    beat += beats;
    if (end >= MAX_FRAMES - OUTRO_FRAMES) break;
  }
  const mediaEnd = items.at(-1)?.end ?? FIRST_BEAT;
  return { items, total: Math.min(MAX_FRAMES, mediaEnd + OUTRO_FRAMES), used: items.length, clipped };
}

function timedSample(photo: ScenePhoto, item: TimedPhoto, frame: number) {
  if (!item.videoSeconds) return undefined;
  return sampleAtVideoFrame(photo, frame - item.start);
}

type CellState = { current: TimedPhoto; previous?: TimedPhoto };
function activeMonths(scene: Scene, plan: MonthBeatPlan, frame: number) {
  const months: Array<CellState | undefined> = Array.from({ length: MONTHS.length });
  for (const item of plan.items) {
    if (frame < item.start) break;
    const cell = item.index % MONTHS.length;
    months[cell] = { current: item, previous: months[cell]?.current };
  }
  return months;
}

const CELL_PHOTO_W = 196, CELL_PHOTO_H = 178;
/** Source intro: title settles first, month labels fade in, then cells fill. */
function drawIntro(ctx: Ctx2D, frame: number, scene: Scene) {
  const title = scene.title ? 'Memories Of ' + scene.title : '';
  ctx.save(); ctx.globalAlpha *= smooth(frame / 45);
  text(ctx, title, W/2, 120, 33, '#e5d8c1', W*.9, { family: 'Georgia, serif', weight: 400 });
  ctx.restore();
  if (scene.subtitle) {
    ctx.save(); ctx.globalAlpha *= smooth((frame - 30) / 30);
    text(ctx, scene.subtitle, W/2, 156, 13, '#918ba0', W*.8, { family: 'Georgia, serif', weight: 400 });
    ctx.restore();
  }
}
function drawLabel(ctx: Ctx2D, frame: number, i: number, x: number, y: number) {
  ctx.save(); ctx.globalAlpha *= smooth((frame - 70) / 30);
  text(ctx, MONTHS[i]!, x + CELL_W/2, y + 18, 19, '#c6bfce', CELL_W*.92, { family: 'Georgia, serif', weight: 400 });
  ctx.restore();
}
function drawCellPhoto(ctx: Ctx2D, scene: Scene, get: AssetLookup, item: TimedPhoto, frame: number, x: number, y: number, alpha: number) {
  const photoData = scene.photos[item.index]!;
  const sample = timedSample(photoData, item, frame);
  const source = get(photoData.id, 'S', sample);
  const dx = x + (CELL_W - CELL_PHOTO_W) / 2, dy = y + 40;
  const progress = clamp((frame - item.start) / Math.max(1, item.end - item.start));
  ctx.save(); ctx.globalAlpha *= alpha * .92;
  photo(ctx, source, photoData, dx, dy, CELL_PHOTO_W, CELL_PHOTO_H, { zoom: 1.025 + .035 * progress, radius: 1, border: '#d9d1de33', borderWidth: 1 });
  ctx.restore();
}

/** A sixty-second preset whose month cards advance on the song pulse and end with the supplied media. */
export function monthBookOnBeat(base: Template, scene: Scene): Template {
  const plan = monthBeatPlan(scene);
  const render = (ctx: Ctx2D, frame: number, current: Scene, get: AssetLookup) => {
    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
    drawIntro(ctx, frame, current);
    const months = activeMonths(current, plan, frame);
    for (let i = 0; i < MONTHS.length; i++) {
      const col = i % 3, row = Math.floor(i / 3);
      const x = GRID_X + col * (CELL_W + GAP_X), y = GRID_Y + row * (CELL_H + GAP_Y);
      drawLabel(ctx, frame, i, x, y);
      const cell = months[i];
      if (!cell) continue;
      const alpha = smooth((frame - cell.current.start) / 18);
      // Crossfade same-cell replacements instead of blinking the old photo out.
      if (cell.previous && alpha < 1) drawCellPhoto(ctx, current, get, cell.previous, frame, x, y, 1 - alpha);
      drawCellPhoto(ctx, current, get, cell.current, frame, x, y, alpha);
    }
    if (frame > plan.total - OUTRO_FRAMES) {
      const alpha = smooth((frame - (plan.total - OUTRO_FRAMES)) / 25);
      ctx.save(); ctx.globalAlpha *= alpha;
      text(ctx, 'A YEAR TO REMEMBER', W/2, H-37, 11, '#9b94a4', W*.8, { family: 'Georgia, serif', weight: 400 });
      ctx.restore();
    }
  };
  return {
    ...base,
    paced: { used: plan.used, clipped: plan.clipped },
    frames: () => plan.total,
    durationFor: () => plan.total / FPS,
    assetsAt(frame, current) {
      return uniqueRequests(activeMonths(current, plan, frame).flatMap(cell => {
        if (!cell) return [];
        const items = cell.previous && frame - cell.current.start < 18 ? [cell.previous, cell.current] : [cell.current];
        return items.map(item => {
          const photoData = current.photos[item.index]!;
          const sample = timedSample(photoData, item, frame);
          return { id: photoData.id, tier: 'S' as const, ...(sample === undefined ? {} : { sample }) };
        });
      }));
    },
    draw: render,
  };
}

// Native (original-length) playback pages through groups of twelve instead of
// sampling twelve photos out of a larger set and silently dropping the rest.
// Each page reveals on the source cadence; a cell crossfades from the previous
// page's photo when its turn comes, so every photo keeps a full page of exposure.
const REVEAL_FIRST = 157, REVEAL_STEP = 22, PAGE_SPAN = 320;
const revealStart = (page: number, i: number) => REVEAL_FIRST + page * PAGE_SPAN + i * REVEAL_STEP;
const pageCount = (count: number) => Math.max(1, Math.ceil(count / MONTHS.length));
const pageFrames = (count: number) => {
  if (count > 0 && count < MONTHS.length) return revealStart(0, count);
  const pages = pageCount(count);
  return pages === 1 ? TOTAL : revealStart(pages - 1, 11) + 104;
};

function nativeCell(scene: Scene, frame: number, i: number): CellState | undefined {
  let state: CellState | undefined;
  for (let page = 0; page < pageCount(scene.photos.length); page++) {
    const index = page * MONTHS.length + i;
    if (index >= scene.photos.length) break;
    const start = revealStart(page, i);
    if (frame < start) break;
    state = { current: { index, start, end: start + PAGE_SPAN, videoSeconds: videoDurationSeconds(scene.photos[index]!) }, previous: state?.current };
  }
  return state;
}

function drawPage(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
  drawIntro(ctx, frame, scene);
  for (let i=0; i<MONTHS.length; i++) {
    const col = i%3, row = Math.floor(i/3);
    const x = GRID_X + col*(CELL_W+GAP_X), y=GRID_Y+row*(CELL_H+GAP_Y);
    drawLabel(ctx, frame, i, x, y);
    const cell = nativeCell(scene, frame, i);
    if (!cell) continue;
    const alpha = smooth((frame - cell.current.start) / 18);
    if (cell.previous && alpha < 1) drawCellPhoto(ctx, scene, get, cell.previous, frame, x, y, 1 - alpha);
    if (alpha > .001) drawCellPhoto(ctx, scene, get, cell.current, frame, x, y, alpha);
  }
  const total = pageFrames(scene.photos.length);
  if (frame > total - 46) {
    const alpha=smooth((frame-(total-46))/25);
    ctx.save();ctx.globalAlpha*=alpha;
    text(ctx, 'A YEAR TO REMEMBER', W/2, H-37, 11, '#9b94a4', W*.8, {family:'Georgia, serif',weight:400});
    ctx.restore();
  }
}
export const template: Template = {
  id:'month-book',soundtrack:'month-book',stage:{width:W,height:H},
  frames:pageFrames,durationFor:count=>pageFrames(count)/FPS,
  assetsAt(frame,scene):AssetReq[]{
    const current=[] as AssetReq[];
    for(let i=0;i<MONTHS.length;i++) {
      const cell = nativeCell(scene, frame, i);
      if (!cell) continue;
      const items = cell.previous && frame - cell.current.start < 18 ? [cell.previous, cell.current] : [cell.current];
      for (const item of items) {
        const photoData = scene.photos[item.index]!;
        const sample = timedSample(photoData, item, frame);
        current.push({ id: photoData.id, tier: 'S', ...(sample === undefined ? {} : { sample }) });
      }
    }
    return uniqueRequests(current);
  },
  draw(ctx,frame,scene,get){drawPage(ctx,frame,scene,get);},
};
