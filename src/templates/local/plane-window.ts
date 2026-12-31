import { FPS } from '../../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template } from '../contract';
import { coverPhoto, measure, NOTE_FONT, POSTER_FONT } from '../shared/draw';
import { drawLightLeak, LEAK_WIPE, leakWipe } from '../shared/light-leak';
import { videoDurationFrames } from '../shared/video-timing';

const W = 1080;
const H = 1920;
const BLACK = '#000';

// Measured on the reference, in its own frames. Everything in the opening moves at a constant speed.
const NATIVE_FRAMES = 553;
const NATIVE_STARTS = [0, 259, 282, 300, 318, 336, 354, 372, 390, 409, 427, 445, 463, 481, 500, 518, 536] as const;
/** The opening photo hands over to the second one here, through a light leak. */
const OPENING = NATIVE_STARTS[1];
const PLANE_ENTERS = 4.5;
const PLANE_SPEED = 21.2;
const TITLE_BEHIND_PLANE = 813;
const TITLE_HEIGHT = 195;
const TITLE_WIDTH = 882;
/** The part of the title above the slit, which lies on the middle of the picture. */
const TITLE_ABOVE = 132 / TITLE_HEIGHT;
const SLIT_OPENS = 135;
const SLIT_SPEED = 10.55;
const CAPTION_Y = H * 0.506;
/** A set larger than the reference shares its shots, but nothing gets shorter than this. */
const SHORTEST_SHOT = 2;

type Shot = { start: number; end: number; photo: number };
type Plan = (scene: Scene) => readonly Shot[];

const shotsFrom = (starts: readonly number[], total: number, count: number): Shot[] =>
  starts.map((start, index) => ({ start, end: starts[index + 1] ?? total, photo: index % count }));

/** The reference cuts. Longer sets split the longest montage shots; the opening always stays whole. */
function nativeStarts(count: number): readonly number[] {
  let starts: readonly number[] = NATIVE_STARTS;
  while (starts.length < count) {
    const lengths = starts.map((start, index) => (index ? (starts[index + 1] ?? NATIVE_FRAMES) - start : 0));
    const longest = lengths.indexOf(Math.max(...lengths));
    if (lengths[longest]! < SHORTEST_SHOT * 2) break;
    const middle = starts[longest]! + Math.floor(lengths[longest]! / 2);
    starts = [...starts.slice(0, longest + 1), middle, ...starts.slice(longest + 1)];
  }
  return starts;
}

const shotAt = (shots: readonly Shot[], frame: number) =>
  Math.max(0, shots.findIndex(shot => frame < shot.end));

/** Real speed for a clip that fills its shot; a shorter clip is slowed to last, never frozen or looped. */
function sampleAt(photo: ScenePhoto, frame: number, start: number, length: number): number | undefined {
  if (!photo.samples) return undefined;
  const span = Math.max(length, videoDurationFrames(photo));
  return Math.min(photo.samples - 1, Math.max(0, Math.floor((frame - start) * photo.samples / span)));
}

type Layer = { photo: ScenePhoto; sample: number | undefined };
type Moment = { current: Layer; previous: Layer | undefined; index: number };

function momentAt(scene: Scene, shots: readonly Shot[], frame: number): Moment {
  const at = frame < 0 ? 0 : frame >= shots.at(-1)!.end ? shots.length - 1 : shotAt(shots, frame);
  const layer = (index: number): Layer => {
    const shot = shots[index]!;
    const photo = scene.photos[shot.photo]!;
    // The opening clip keeps running underneath the wipe.
    const length = shot.end - shot.start + (index === 0 ? LEAK_WIPE : 0);
    return { photo, sample: sampleAt(photo, frame, shot.start, length) };
  };
  // One photo on its own has nothing to wipe to.
  const wiping = at === 1 && frame < shots[1]!.start + LEAK_WIPE && shots[0]!.photo !== shots[1]!.photo;
  return { current: layer(at), previous: wiping ? layer(0) : undefined, index: at };
}

function planePath(ctx: Ctx2D, top: number) {
  const x = W / 2;
  // One side from the nose down to the tail notch, then the same points mirrored back up.
  const side = [[50, 192], [267, 393], [267, 449], [46, 328], [26, 500], [116, 580], [116, 627]] as const;
  ctx.beginPath();
  ctx.moveTo(x, top);
  ctx.bezierCurveTo(x + 34, top, x + 50, top + 50, x + 50, top + 192);
  for (const [dx, dy] of side) ctx.lineTo(x + dx, top + dy);
  ctx.lineTo(x, top + 575);
  for (const [dx, dy] of side.toReversed()) ctx.lineTo(x - dx, top + dy);
  ctx.bezierCurveTo(x - 50, top + 50, x - 34, top, x, top);
  ctx.closePath();
  ctx.fill();
}

/** The title fits the reference's box: full width for a short word, smaller for a long one, never cut. */
function titleBox(ctx: Ctx2D, scene: Scene) {
  ctx.font = `700 200px ${POSTER_FONT}, ${scene.fontStack}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const ink = measure(ctx, scene.title);
  const ascent = ink.actualBoundingBoxAscent;
  const height = Math.max(1, ascent + ink.actualBoundingBoxDescent);
  const left = ink.actualBoundingBoxLeft;
  const width = Math.max(1, left + ink.actualBoundingBoxRight);
  const scaleY = Math.min(TITLE_HEIGHT / height, TITLE_WIDTH / (width * 0.9));
  // The reference sets its capitals a little tighter than the font does.
  const scaleX = Math.min(scaleY, TITLE_WIDTH / width);
  return { ascent, scaleX, scaleY, centre: (width / 2 - left) * scaleX, top: H / 2 - TITLE_ABOVE * height * scaleY };
}

function fillTitle(ctx: Ctx2D, scene: Scene, shift: number) {
  if (!scene.title.trim()) return;
  const box = titleBox(ctx, scene);
  ctx.save();
  ctx.translate(W / 2 - box.centre, box.top + shift + box.ascent * box.scaleY);
  ctx.scale(box.scaleX, box.scaleY);
  ctx.fillText(scene.title, 0, 0);
  ctx.restore();
}

function clipped(ctx: Ctx2D, top: number, bottom: number, draw: () => void) {
  if (bottom <= top) return;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, W, bottom - top);
  ctx.clip();
  draw();
  ctx.restore();
}

/** Every shape that shows the photo at this frame: the plane, the title, and the slit that opens inside it. */
function openingShapes(ctx: Ctx2D, frame: number, scene: Scene) {
  ctx.fillStyle = '#fff';
  // The reference holds its cover composition for three frames, cuts to
  // black for two, and only then flies the plane in from the bottom.
  if (frame >= 3 && frame < 5) return;
  if (frame < 3) frame = 75;
  const planeTop = H - PLANE_SPEED * (frame - PLANE_ENTERS);
  if (planeTop < H && planeTop > -640) planePath(ctx, planeTop);
  const slit = Math.max(0, (frame - SLIT_OPENS) * SLIT_SPEED);
  if (!slit) {
    fillTitle(ctx, scene, Math.max(0, planeTop + TITLE_BEHIND_PLANE - (H / 2 - TITLE_HEIGHT * TITLE_ABOVE)));
    return;
  }
  const upper = H / 2 - slit;
  const lower = H / 2 + slit;
  clipped(ctx, 0, upper, () => fillTitle(ctx, scene, -slit));
  clipped(ctx, lower, H, () => fillTitle(ctx, scene, slit));
  ctx.fillRect(0, upper, W, lower - upper);
}

const masks = new WeakMap<Ctx2D, OffscreenCanvas | HTMLCanvasElement>();

function maskFor(ctx: Ctx2D, pixelScale: number) {
  const width = Math.round(W * pixelScale);
  const height = Math.round(H * pixelScale);
  const found = masks.get(ctx);
  if (found?.width === width && found.height === height) return found;
  const canvas = typeof OffscreenCanvas === 'undefined'
    ? Object.assign(document.createElement('canvas'), { width, height })
    : new OffscreenCanvas(width, height);
  masks.set(ctx, canvas);
  return canvas;
}

function drawOpening(ctx: Ctx2D, frame: number, scene: Scene, image: CanvasImageSource, photo: ScenePhoto, outputScale: number) {
  if ((frame - SLIT_OPENS) * SLIT_SPEED >= H / 2) {
    coverPhoto(ctx, image, photo, 0, 0, W, H);
    return;
  }
  ctx.fillStyle = BLACK;
  ctx.fillRect(0, 0, W, H);
  const mask = maskFor(ctx, Math.max(1, outputScale));
  const layer = mask.getContext('2d') as Ctx2D | null;
  if (!layer) throw new Error('plane-window: no 2D context for the cutout');
  const scale = mask.width / W;
  layer.setTransform(scale, 0, 0, scale, 0, 0);
  layer.globalCompositeOperation = 'source-over';
  layer.clearRect(0, 0, W, H);
  openingShapes(layer, frame, scene);
  // The photo stays still while the shapes move over it.
  layer.globalCompositeOperation = 'source-in';
  layer.imageSmoothingQuality = 'high';
  coverPhoto(layer, image, photo, 0, 0, W, H);
  ctx.drawImage(mask, 0, 0, W, H);
}

/** `TRAVEL` reads as `Travel`: this face draws small letters as low capitals, as the reference does. */
const captionOf = (title: string) =>
  title.replace(/[A-Z]{2,}/g, word => word[0]! + word.slice(1).toLowerCase());

function drawCaption(ctx: Ctx2D, scene: Scene) {
  const text = captionOf(scene.title.trim());
  if (!text) return;
  ctx.save();
  const size = 78;
  const font = (px: number) => `700 ${px}px ${NOTE_FONT}, ${scene.fontStack}`;
  ctx.font = font(size);
  const { width } = measure(ctx, text);
  const limit = W * 0.6;
  if (width > limit) ctx.font = font(Math.floor(size * limit / width));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(255,255,255,.88)';
  ctx.fillText(text, W / 2, CAPTION_Y, limit);
  ctx.restore();
}

function drawMontage(ctx: Ctx2D, step: number, scene: Scene, moment: Moment, get: AssetLookup) {
  const paint = ({ photo, sample }: Layer) => coverPhoto(ctx, get(photo.id, 'L', sample), photo, 0, 0, W, H);
  if (moment.previous) {
    paint(moment.previous);
    clipped(ctx, 0, H * leakWipe(step), () => paint(moment.current));
  } else paint(moment.current);
}

function cutWith(plan: Plan, total: number): Template {
  return {
    id: 'plane-window',
    soundtrack: 'plane-window',
    stage: { width: W, height: H },
    frames: () => total,
    durationFor: () => total / FPS,
    assetsAt(frame, scene) {
      if (!scene.photos.length) return [];
      const { current, previous } = momentAt(scene, plan(scene), frame);
      const layers = previous ? [current, previous] : [current];
      return layers.map(({ photo, sample }): AssetReq => ({ id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) }));
    },
    draw(ctx, frame, scene, get, outputScale = 1) {
      if (!scene.photos.length) return;
      const shots = plan(scene);
      const moment = momentAt(scene, shots, frame);
      const step = frame - OPENING;
      if (moment.index === 0) {
        const { photo, sample } = moment.current;
        drawOpening(ctx, frame, scene, get(photo.id, 'L', sample), photo, outputScale);
      } else drawMontage(ctx, step, scene, moment, get);
      if (shots.length > 1 && step >= 0) drawLightLeak(ctx, step, W, H);
      // The caption arrives with the first new picture and then stays to the end.
      if (moment.index > 0 && leakWipe(step) >= 0.4) drawCaption(ctx, scene);
    },
  };
}

const plans = new WeakMap<Scene, readonly Shot[]>();

const native = cutWith(scene => {
  const found = plans.get(scene);
  if (found) return found;
  const count = scene.photos.length;
  const shots = shotsFrom(nativeStarts(count), NATIVE_FRAMES, count);
  plans.set(scene, shots);
  return shots;
}, NATIVE_FRAMES);

export const template: Template = {
  ...native,
  // Fewer photos than the reference stop after the last one instead of
  // cycling back to the first photo for the remaining montage shots.
  partialFrames(count) {
    if (count >= NATIVE_STARTS.length) return undefined;
    return count > 0 ? NATIVE_STARTS[count] : 0;
  },
};

/** The same film with one shot for every photo after the opening, starting on the given frames. */
export function planeWindowOnBeat(starts: readonly number[], total: number): Template {
  const shots = shotsFrom([0, ...starts], total, starts.length + 1);
  return cutWith(() => shots, total);
}
