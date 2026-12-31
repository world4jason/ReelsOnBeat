import { ease, FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, fitText } from '../shared/draw';
import { sampleAtVideoFrame } from '../shared/video-timing';
import { keyed, mirrored, overexposed, recordTransitions, smear, type Paint, type RecordTransition } from './record-transitions';

const W = 1080;
const H = 1920;
const TOTAL = 1231;
const TITLE_END = 148;

/** The collage opening shows five photos before the first full-screen cut. */
export const RECORD_OPENING_PHOTOS = 5;
const LAST_OPENING = RECORD_OPENING_PHOTOS - 1;
const COLLAGE_END = 103;
/** First frame of each opening photo's main appearance. Video starts playing there. */
const openingStarts = [4, 43, 59, 74, 86] as const;

/** Cuts measured on the reference, with the transition that enters each shot. */
const referenceCuts: readonly (readonly [start: number, kind: RecordTransition])[] = [
  [133, 'slash'], [212, 'lens'], [316, 'fan'], [398, 'lens'], [492, 'petals'], [573, 'flash'],
  [661, 'lens'], [752, 'diamonds'], [838, 'dissolve'], [921, 'shatter'], [1016, 'zoom'], [1105, 'tiles'],
];

type Shot = { photo: number; start: number; end: number; kind?: RecordTransition; lead: number; main: number };
/** `paced` plays videos at normal speed. The plain cut fits each clip to its shot. */
type Timeline = { shots: readonly Shot[]; total: number; paced: boolean };
type Box = readonly [x: number, y: number, width: number, height: number];

function timeline(starts: readonly number[], total: number, paced: boolean): Timeline {
  const spans = starts.map((start, i) => (starts[i + 1] ?? total) - start);
  const shots = starts.map((start, i): Shot => {
    const kind = referenceCuts[i % referenceCuts.length]![1];
    const spec = recordTransitions[kind];
    const before = i ? spans[i - 1]! : start - openingStarts[LAST_OPENING]!;
    // Short shots keep every move but leave the photo a clean hold.
    return {
      photo: RECORD_OPENING_PHOTOS + i, start, end: start + spans[i]!, kind,
      lead: Math.min(spec.lead, Math.round(before * .2)),
      main: Math.max(1, Math.min(spec.main, Math.round(spans[i]! * .7))),
    };
  });
  const opening: Shot = { photo: LAST_OPENING, start: openingStarts[LAST_OPENING]!, end: starts[0]!, lead: 0, main: 0 };
  return { shots: [opening, ...shots], total, paced };
}

const nativeTimelines = new Map<number, Timeline>();

function nativeTimeline(count: number): Timeline {
  const found = nativeTimelines.get(count);
  if (found) return found;
  const starts = referenceCuts.map(([start]) => start);
  // More photos than the reference: share the longest shots.
  while (starts.length + RECORD_OPENING_PHOTOS < count) {
    let longest = 0;
    const span = (i: number) => (starts[i + 1] ?? TOTAL) - starts[i]!;
    for (let i = 1; i < starts.length; i++) if (span(i) > span(longest)) longest = i;
    if (span(longest) < 6) break;
    starts.splice(longest + 1, 0, starts[longest]! + Math.floor(span(longest) / 2));
  }
  const result = timeline(starts, TOTAL, false);
  nativeTimelines.set(count, result);
  return result;
}

const photoAt = (scene: Scene, index: number) => scene.photos[index % scene.photos.length]!;

function openingSample(photo: ScenePhoto, index: number, frame: number) {
  return sampleAtVideoFrame(photo, frame - openingStarts[index]!);
}

function shotAt({ shots }: Timeline, frame: number) {
  const found = shots.findIndex(shot => frame < shot.end);
  const index = found < 0 ? shots.length - 1 : found;
  return { shot: shots[index]!, previous: shots[index - 1], next: shots[index + 1] };
}

/** A shot stays visible under the transition that replaces it. */
function visibleEnd({ shots }: Timeline, shot: Shot) {
  return shot.end + (shots[shots.indexOf(shot) + 1]?.main ?? 0);
}

function shotSample(plan: Timeline, scene: Scene, shot: Shot, frame: number) {
  const photo = photoAt(scene, shot.photo);
  if (!photo.samples) return undefined;
  if (plan.paced || shot.photo === LAST_OPENING) return sampleAtVideoFrame(photo, frame - shot.start);
  const progress = Math.max(0, (frame - shot.start) / Math.max(1, visibleEnd(plan, shot) - shot.start));
  return Math.min(photo.samples - 1, Math.floor(progress * photo.samples));
}

function openingPhotos(frame: number): readonly number[] {
  if (frame < 4) return [3, 2, 1];
  if (frame < 43) return [0];
  if (frame < 59) return [1, 0];
  if (frame < 74) return [2, 1, 0];
  if (frame < 79) return [3, 2, 1, 0];
  if (frame < 86) return [3, 2, 1];
  return [4, 3, 2, 1];
}

function assetsFor(plan: Timeline, frame: number, scene: Scene): AssetReq[] {
  if (!scene.photos.length) return [];
  const requests = new Map<string, AssetReq>();
  const add = (photo: ScenePhoto, sample: number | undefined) => requests.set(
    `${photo.id}:${sample ?? ''}`, { id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) });
  if (frame < COLLAGE_END) {
    for (const index of openingPhotos(frame)) {
      const photo = photoAt(scene, index);
      add(photo, openingSample(photo, index, frame));
    }
    return [...requests.values()];
  }
  const { shot, previous } = shotAt(plan, frame);
  add(photoAt(scene, shot.photo), shotSample(plan, scene, shot, frame));
  if (previous && shot.kind && frame < shot.start + shot.main && !recordTransitions[shot.kind].backdrop)
    add(photoAt(scene, previous.photo), shotSample(plan, scene, previous, frame));
  return [...requests.values()];
}

const lerp = (from: Box, to: Box, p: number): Box =>
  [0, 1, 2, 3].map(i => from[i]! + (to[i]! - from[i]!) * p) as unknown as Box;

/** Draws `photo` over `content` and shows only `view`. Inner edges keep a thin dark seam. */
function panel(ctx: Ctx2D, image: CanvasImageSource, photo: ScenePhoto, view: Box, content: Box) {
  const seam = 3;
  const left = view[0] * W + (view[0] > .001 ? seam : 0);
  const top = view[1] * H + (view[1] > .001 ? seam : 0);
  const right = (view[0] + view[2]) * W - (view[0] + view[2] < .999 ? seam : 0);
  const bottom = (view[1] + view[3]) * H - (view[1] + view[3] < .999 ? seam : 0);
  if (right <= left || bottom <= top) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(left, top, right - left, bottom - top);
  ctx.clip();
  coverPhoto(ctx, image, photo, content[0] * W, content[1] * H, content[2] * W, content[3] * H, 1.03);
  ctx.restore();
}

const LEFT: Box = [0, 0, .5, 1];
const RIGHT: Box = [.5, 0, .5, 1];
const TOP_RIGHT: Box = [.5, 0, .5, .5];
const BOTTOM_LEFT: Box = [0, .5, .5, .5];
const BOTTOM_RIGHT: Box = [.5, .5, .5, .5];
/** A half-width panel shows the middle of the full-size photo. */
const LEFT_CROP: Box = [-.25, 0, 1, 1];

const whip = [[4, .5], [5, .35], [6, .13], [7, -.05], [8, -.13], [9, -.25], [10, -.18], [11, -.1], [12, -.03], [14, .06], [18, .04], [28, 0]] as const;
const pushRight = [[42, 0], [43, .03], [44, .13], [45, .25], [46, .36], [47, .47], [48, .5]] as const;
const pushDown = [[58, 0], [63, .5]] as const;
const pushAgain = [[73, 0], [74, .07], [75, .17], [76, .28], [77, .4], [78, .5]] as const;
const centreWidth = [[86, 0], [87, .012], [88, .04], [89, .1], [90, .17], [93, .36], [98, .66], [101, .87], [103, 1]] as const;

function drawCollage(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  const place = (index: number, view: Box, content: Box) => {
    const photo = photoAt(scene, index);
    panel(ctx, get(photo.id, 'L', openingSample(photo, index, frame)), photo, view, content);
  };
  const paint = (index: number): Paint => c => {
    const photo = photoAt(scene, index);
    coverPhoto(c, get(photo.id, 'L', openingSample(photo, index, frame)), photo, 0, 0, W, H, 1.03);
  };
  if (frame >= 4 && frame < 43) {
    const speed = Math.abs(keyed(whip, frame + .5) - keyed(whip, frame - .5));
    smear(ctx, speed > .03 ? 16 : 1, (c, step) => mirrored(c, paint(0), (keyed(whip, frame) + step * speed * .6) * W));
    return;
  }
  if (frame >= 43 && frame < 59) {
    const x = keyed(pushRight, frame);
    place(1, [x - .5, 0, .5, 1], [x - .75, 0, 1, 1]);
    place(0, [x, 0, 1 - x, 1], [x, 0, 1, 1]);
    return;
  }
  if (frame >= 59 && frame < 74) {
    const y = keyed(pushDown, frame);
    place(2, [0, y - .5, 1, .5], [0, y - .75, 1, 1]);
    place(1, lerp(LEFT, BOTTOM_LEFT, y * 2), lerp(LEFT_CROP, BOTTOM_LEFT, y * 2));
    place(0, lerp(RIGHT, BOTTOM_RIGHT, y * 2), lerp([.5, 0, 1, 1], BOTTOM_RIGHT, y * 2));
    return;
  }
  const x = frame >= 74 && frame < 79 ? keyed(pushAgain, frame) : .5;
  place(3, [x - .5, 0, .5, 1], [x - .75, 0, 1, 1]);
  place(2, lerp([0, 0, 1, .5], TOP_RIGHT, x * 2), lerp([0, -.25, 1, 1], TOP_RIGHT, x * 2));
  place(1, [x, .5, .5, .5], [x, .5, .5, .5]);
  if (x < .5) place(0, [x + .5, .5, .5, .5], [x + .5, .5, .5, .5]);
  if (frame < 86) return;
  // The next photo opens from the seam, overexposed until it fills the frame.
  const width = keyed(centreWidth, frame) * W;
  ctx.save();
  ctx.beginPath();
  ctx.rect((W - width) / 2, 0, width, H);
  ctx.clip();
  overexposed(ctx, paint(LAST_OPENING), keyed([[86, .9], [92, .5], [103, 0]], frame));
  ctx.restore();
  ctx.fillStyle = '#d9fff4';
  for (const side of [-1, 1]) ctx.fillRect(W / 2 + side * width / 2 - 4, 0, 8, H);
}

function label(ctx: Ctx2D, value: string, y: number, size: number, color: string, weight: number) {
  fitText(ctx, value, W / 2, y, { size, family: 'Anton, Arial, sans-serif', color, weight, maxWidth: W * .86 });
}

function drawText(ctx: Ctx2D, plan: Timeline, frame: number, scene: Scene) {
  const alpha = 1 - ease.smooth(Math.max(0, Math.min(1, (frame - 104) / 44)));
  if (alpha > .01) {
    ctx.save();
    ctx.globalAlpha = alpha;
    label(ctx, scene.title, H * .17, 45, '#fff2de', 800);
    label(ctx, scene.subtitle, H * .205, 92, '#f3a06e', 900);
    ctx.restore();
  }
  const { shot } = shotAt(plan, frame);
  // Paper and black openings stay empty, without a number floating on them.
  const bare = shot.kind && recordTransitions[shot.kind].backdrop && frame < shot.start + shot.main;
  if (frame > TITLE_END && !bare) {
    const count = Math.min(30, Math.ceil(frame / plan.total * 30));
    label(ctx, String(count).padStart(2, '0'), H * .84, 76, '#fff', 800);
    ctx.fillStyle = '#ffffffa0';
    ctx.fillRect(W * .3, H * .855, W * .4, 2);
  }
}

function drawShots(ctx: Ctx2D, plan: Timeline, frame: number, scene: Scene, get: AssetLookup) {
  const { shot, previous, next } = shotAt(plan, frame);
  const paint = (item: Shot): Paint => c => {
    const photo = photoAt(scene, item.photo);
    const progress = Math.max(0, Math.min(1, (frame - item.start) / Math.max(1, visibleEnd(plan, item) - item.start)));
    coverPhoto(c, get(photo.id, 'L', shotSample(plan, scene, item, frame)), photo, 0, 0, W, H, 1.03 + .04 * progress);
  };
  if (previous && shot.kind && frame < shot.start + shot.main) {
    const spec = recordTransitions[shot.kind];
    spec.in(ctx, (frame - shot.start) / shot.main * spec.main, paint(shot), paint(previous));
    return;
  }
  const leaving = next?.kind && recordTransitions[next.kind];
  if (next && leaving && leaving.out && next.lead && frame >= next.start - next.lead) {
    leaving.out(ctx, (frame - next.start + next.lead) / next.lead * leaving.lead, paint(shot));
    return;
  }
  paint(shot)(ctx);
}

function render(ctx: Ctx2D, plan: Timeline, frame: number, scene: Scene, get: AssetLookup) {
  ctx.fillStyle = '#080b0d';
  ctx.fillRect(0, 0, W, H);
  if (!scene.photos.length) return;
  if (frame < COLLAGE_END) drawCollage(ctx, frame, scene, get);
  else drawShots(ctx, plan, frame, scene, get);
  drawText(ctx, plan, frame, scene);
}

export const template: Template = {
  id: 'travel-record',
  soundtrack: 'travel-record',
  stage: { width: W, height: H },
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  assetsAt: (frame, scene) => assetsFor(nativeTimeline(scene.photos.length), Math.max(0, frame), scene),
  draw: (ctx, frame, scene, get) => render(ctx, nativeTimeline(scene.photos.length), Math.max(0, frame), scene, get),
};

/** The same opening and transitions, cut on the longer soundtrack's own cues. */
export function travelRecordOnBeat(base: Template, cues: readonly number[], total: number): Template {
  // The band starts closing before the first cue, exactly as in the reference.
  const plan = timeline([referenceCuts[0]![0], ...cues.slice(1)], total, true);
  return {
    ...base,
    frames: () => total,
    durationFor: () => total / FPS,
    assetsAt: (frame, scene) => assetsFor(plan, frame, scene),
    draw: (ctx, frame, scene, get) => render(ctx, plan, frame, scene, get),
  };
}
