import { type AssetLookup, type AssetReq, type Ctx2D, type Scene, type ScenePhoto, type Template } from '../contract';
import { clamp, image, photo, photoRequest, smooth, text, uniqueRequests } from './collage-utils';
import { FPS } from '../../core/timeline';

const W = 720, H = 1280, TOTAL = 491;
const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
const PAPER = '#0c0a15';
const GRID_X = 24, GRID_Y = 224, CELL_W = 210, CELL_H = 244, GAP_X = 20, GAP_Y = 12;
const BPM = 100;
const FIRST_BEAT = 175;
const MAX_FRAMES = 60 * FPS;
const OUTRO_FRAMES = 45;

type TimedPhoto = { index: number; start: number; end: number; videoSeconds: number };
type MonthBeatPlan = { items: TimedPhoto[]; total: number; used: number; clipped: boolean };

const videoSeconds = (photo: ScenePhoto) => {
  const stored = (photo as ScenePhoto & { videoSeconds?: number }).videoSeconds;
  return stored && Number.isFinite(stored) && stored > 0 ? stored : photo.samples ? photo.samples / FPS : 0;
};

/** Maximum number of stills that fit on the 100 BPM grid with the outro. */
export function monthBookPhotoCapacity() {
  const lastMediaFrame = MAX_FRAMES - OUTRO_FRAMES;
  const beatFrames = FPS * 60 / BPM;
  let count = 0;
  while (FIRST_BEAT + Math.round((count + 1) * beatFrames) <= lastMediaFrame) count++;
  return count;
}

function monthBeatPlan(scene: Scene): MonthBeatPlan {
  const beatFrames = FPS * 60 / BPM;
  const items: TimedPhoto[] = [];
  let beat = 0;
  let clipped = false;
  for (let index = 0; index < scene.photos.length; index++) {
    const duration = videoSeconds(scene.photos[index]!);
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
  if (!photo.samples || !item.videoSeconds) return undefined;
  const progress = clamp((frame - item.start) / Math.max(1, item.videoSeconds * FPS), 0, 0.999999);
  return Math.min(photo.samples - 1, Math.floor(progress * photo.samples));
}

function activeMonths(scene: Scene, plan: MonthBeatPlan, frame: number) {
  const months: Array<TimedPhoto | undefined> = Array.from({ length: MONTHS.length });
  for (const item of plan.items) {
    if (frame < item.start) break;
    months[item.index % MONTHS.length] = item;
  }
  return months;
}

/** A sixty-second preset whose month cards advance on the song pulse and end with the supplied media. */
export function monthBookOnBeat(base: Template, scene: Scene): Template {
  const plan = monthBeatPlan(scene);
  const render = (ctx: Ctx2D, frame: number, current: Scene, get: AssetLookup) => {
    ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
    const title = current.title ? 'Memories Of ' + current.title : '';
    text(ctx, title, W/2, 120, 33, '#e5d8c1', W*.9, { family: 'Georgia, serif', weight: 400 });
    if (current.subtitle) text(ctx, current.subtitle, W/2, 156, 13, '#918ba0', W*.8, { family: 'Georgia, serif', weight: 400 });
    const months = activeMonths(current, plan, frame);
    for (let i = 0; i < MONTHS.length; i++) {
      const col = i % 3, row = Math.floor(i / 3);
      const x = GRID_X + col * (CELL_W + GAP_X), y = GRID_Y + row * (CELL_H + GAP_Y);
      text(ctx, MONTHS[i]!, x + CELL_W/2, y + 18, 19, '#c6bfce', CELL_W*.92, { family: 'Georgia, serif', weight: 400 });
      const item = months[i];
      if (!item) continue;
      const photoData = current.photos[item.index]!;
      const alpha = smooth((frame - item.start) / 18);
      const sample = timedSample(photoData, item, frame);
      const source = get(photoData.id, 'S', sample);
      const w = 160, h = 143;
      const dx = x + (CELL_W - w) / 2, dy = y + 42;
      const progress = clamp((frame - item.start) / Math.max(1, item.end - item.start));
      ctx.save(); ctx.globalAlpha *= alpha * .92;
      photo(ctx, source, photoData, dx, dy, w, h, { zoom: 1.025 + .035 * progress, radius: 1, border: '#d9d1de33', borderWidth: 1 });
      ctx.restore();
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
      return uniqueRequests(activeMonths(current, plan, frame).flatMap(item => {
        if (!item) return [];
        const photoData = current.photos[item.index]!;
        const sample = timedSample(photoData, item, frame);
        return [{ id: photoData.id, tier: 'S' as const, ...(sample === undefined ? {} : { sample }) }];
      }));
    },
    draw: render,
  };
}

// In a partial edit leave the later months empty rather than assigning
// one photo to several months. Preserve the original 22-frame spacing.
const revealStart = (i: number) => 175 + i * 22;
const pageFrames = (count: number) => count > 0 && count < MONTHS.length ? revealStart(count) : TOTAL;
const monthPhoto = (i: number, count: number) => count <= MONTHS.length ? i : Math.round(i * (count - 1) / 11);

function drawPage(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  ctx.fillStyle = PAPER; ctx.fillRect(0, 0, W, H);
  const title = scene.title ? 'Memories Of ' + scene.title : '';
  text(ctx, title, W/2, 120, 33, '#e5d8c1', W*.9, { family: 'Georgia, serif', weight: 400 });
  if (scene.subtitle) text(ctx, scene.subtitle, W/2, 156, 13, '#918ba0', W*.8, { family: 'Georgia, serif', weight: 400 });
  for (let i=0; i<MONTHS.length; i++) {
    const col = i%3, row = Math.floor(i/3);
    const x = GRID_X + col*(CELL_W+GAP_X), y=GRID_Y+row*(CELL_H+GAP_Y);
    text(ctx, MONTHS[i]!, x+CELL_W/2, y+18, 19, '#c6bfce', CELL_W*.92, { family:'Georgia, serif', weight:400 });
    if (i >= scene.photos.length) continue;
    const start = revealStart(i);
    const alpha = smooth((frame-start)/18);
    if (alpha <= .001) continue;
    const p = image(scene,get,monthPhoto(i, scene.photos.length),frame,0,TOTAL,'S');
    const w=160,h=143;
    const dx=x+(CELL_W-w)/2, dy=y+42;
    ctx.save(); ctx.globalAlpha*=alpha*.92;
    photo(ctx,p.source,p.item,dx,dy,w,h,{zoom:1.025+.035*clamp((frame-start)/42),radius:1,border:'#d9d1de33',borderWidth:1});
    ctx.restore();
  }
  if (frame > 445) {
    const alpha=smooth((frame-445)/25);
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
    for(let i=0;i<Math.min(MONTHS.length,scene.photos.length);i++) if(frame>revealStart(i)) current.push(photoRequest(scene,monthPhoto(i, scene.photos.length),frame,TOTAL,'S'));
    return uniqueRequests(current);
  },
  draw(ctx,frame,scene,get){drawPage(ctx,frame,scene,get);},
};
