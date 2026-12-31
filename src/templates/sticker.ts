import { ease, FPS } from '../core/timeline';
import { rng } from '../core/rng';
import { type AssetReq, type Scene, type ScenePhoto, STAGE, type Template } from './contract';
import { coverPhoto, fitText, sized } from './shared/draw';
import { sampleAtVideoFrame } from './shared/video-timing';

// A postcard: a street photo fills the screen and creeps one way, a word on each side, while one cut-out object
// after another takes the exact middle on the beat. Nothing turns, fades or casts a shadow: the sticker settles in place.
// A photo with transparent parts is a sticker as it is; any other is one whole, with a thin white edge.
// Photos that are not behind are the stickers. With too few of those left, every photo takes a turn in front too.
const TOTAL = 300;
/** The shot changes. The stickers do not wait for them. */
const CUTS = [0, 57, 104, 149, 213, 242, TOTAL];
const SHOTS = CUTS.length - 1;
/** The frame of the first sticker, and the frames from one beat of the music to the next. */
const FIRST = 6;
const PULSE = 8.66;
const startOf = (pulse: number) => FIRST + Math.round(pulse * PULSE);
const PULSES = Math.ceil((TOTAL - FIRST) / PULSE);
const pulseCount = (photoCount: number) => Math.max(PULSES, photoCount);
const totalFrames = (photoCount: number) => Math.min(60 * FPS,
  Math.max(TOTAL, Math.ceil(FIRST + pulseCount(photoCount) * PULSE)));
/** With fewer stickers than this, the photos behind take turns in front as well. */
const FEWEST = 6;
/** Stage units a frame, and how far the photo behind is drawn past each edge so the drift never shows one. */
const DRIFT = 0.3;
const BLEED = 12;
/**
 * A sticker's long side runs from `small` to `large`, half of them under `median`. All are shares of the width.
 * `widest` is what stays clear of two words that each take all of `WORDS.widest` beside their inset.
 */
const SIZE = { small: 0.3, median: 0.39, large: 0.5, widest: 0.4, edge: 10 };
const WORDS = { inset: 0.06, widest: 0.2, size: 58 };

/** The photo behind each shot, and the sticker of each pulse. */
function cast(photos: readonly ScenePhoto[], pulses: number) {
  // A cut-out is never behind. The photos behind are spread evenly over the others, or come round again.
  const plain = photos.filter((photo) => !photo.cutout);
  const grounds = Array.from(
    { length: SHOTS },
    (_, shot) => plain[Math.floor((shot * Math.max(plain.length, SHOTS)) / SHOTS) % plain.length] ?? null,
  );
  const front = photos.filter((photo) => !grounds.includes(photo));
  if (front.length >= FEWEST) {
    return { grounds, stickers: Array.from({ length: pulses }, (_, pulse) => front[pulse % front.length]!) };
  }
  // Each pulse takes the photo that has waited longest, so a repeat is as far off as it can be.
  const last = new Map<ScenePhoto, number>();
  const stickers: ScenePhoto[] = [];
  for (let pulse = 0; pulse < pulses; pulse++) {
    const end = pulse + 1 < pulses ? startOf(pulse + 1) : totalFrames(photos.length);
    // A sticker can stay over a cut, so it must not be the photo behind on either side of it.
    const behind = grounds.filter((_, shot) => CUTS[shot]! < end && CUTS[shot + 1]! > startOf(pulse));
    let pick: ScenePhoto | null = null;
    for (const photo of photos) {
      if (photo === stickers[pulse - 1] || behind.includes(photo)) continue;
      if (!pick || (last.get(photo) ?? -1) < (last.get(pick) ?? -1)) pick = photo;
    }
    stickers.push(pick!);
    last.set(pick!, pulse);
  }
  return { grounds, stickers };
}

const casts = new WeakMap<readonly ScenePhoto[], ReturnType<typeof cast>>();

/** The shot, the photo behind and the sticker at `frame`. */
function momentAt(frame: number, scene: Scene) {
  let cached = casts.get(scene.photos);
  if (!cached) casts.set(scene.photos, (cached = cast(scene.photos, pulseCount(scene.photos.length))));
  const { grounds, stickers } = cached;
  // Stretch the six-shot background pattern across longer beat-paced cuts so
  // its last photo does not stay behind every remaining sticker.
  const sourceTotal = totalFrames(scene.photos.length);
  const backgroundFrame = Math.min(TOTAL - 1,
    Math.floor(Math.max(0, frame) * TOTAL / sourceTotal));
  const shot = Math.max(0, CUTS.findLastIndex((cut, i) => i < SHOTS && cut <= backgroundFrame));
  let pulse = -1;
  const pulses = pulseCount(scene.photos.length);
  while (pulse + 1 < pulses && startOf(pulse + 1) <= frame) pulse++;
  return {
    shot,
    pulse,
    backgroundFrame,
    groundStart: Math.floor(CUTS[shot]! * sourceTotal / TOTAL),
    ground: grounds[shot]!,
    sticker: stickers[pulse] ?? null,
  };
}

function sampleAt(photo: ScenePhoto, frame: number, start: number) {
  return sampleAtVideoFrame(photo, frame - start);
}

/** The size a sticker's picture is drawn at, inside its white edge if it has one. A photo keeps one size. */
function stickerSize(sticker: ScenePhoto, scene: Scene) {
  // Steps of the golden ratio from a seeded start: a handful of photos still covers the whole range of sizes.
  const u = (rng(scene.seed)() + scene.photos.indexOf(sticker) * 0.618034) % 1;
  const share =
    u < 0.5
      ? SIZE.small + (SIZE.median - SIZE.small) * 2 * u
      : SIZE.median + (SIZE.large - SIZE.median) * (2 * u - 1);
  const edge = sticker.cutout ? 0 : [SIZE.edge, 0, 22][scene.adjustment?.option ?? 0]!;
  const long = STAGE.width * share - 2 * edge;
  const fit = sized(sticker.aspect, long, long, true);
  const narrow = Math.min(1, (STAGE.width * SIZE.widest - 2 * edge) / fit.width);
  return { width: fit.width * narrow, height: fit.height * narrow, edge };
}

export const sticker: Template = {
  id: 'sticker',
  frames: (count) => totalFrames(count),
  durationFor: (count) => totalFrames(count) / FPS,
  assetsAt(frame, scene) {
    const { pulse, ground, groundStart, sticker } = momentAt(frame, scene);
    const groundSample = ground ? sampleAt(ground, frame, groundStart) : undefined;
    const reqs: AssetReq[] = ground
      ? [{ id: ground.id, tier: 'L', ...(groundSample === undefined ? {} : { sample: groundSample }) }]
      : [];
    if (!sticker) return reqs;
    const stickerSample = sampleAt(sticker, frame, startOf(pulse));
    return [...reqs, { id: sticker.id, tier: sticker.cutout ? 'C' : 'S', ...(stickerSample === undefined ? {} : { sample: stickerSample }) }];
  },
  draw(ctx, frame, scene, assets) {
    const { width, height } = STAGE;
    const { shot, pulse, backgroundFrame, groundStart, ground, sticker } = momentAt(frame, scene);
    ctx.fillStyle = '#efe7da';
    ctx.fillRect(0, 0, width, height);
    if (ground) {
      // One way for the whole shot, passing the middle halfway through it.
      const way = rng(scene.seed + (shot + 1) * 4259)() * 2 * Math.PI;
      const run = DRIFT * (backgroundFrame - (CUTS[shot]! + CUTS[shot + 1]! - 1) / 2);
      const x = Math.cos(way) * run - BLEED;
      const y = Math.sin(way) * run - BLEED;
      coverPhoto(ctx, assets(ground.id, 'L', sampleAt(ground, frame, groundStart)), ground, x, y, width + 2 * BLEED, height + 2 * BLEED);
    }

    if (sticker) {
      const size = stickerSize(sticker, scene);
      const settle = 0.97 + 0.03 * ease.outCubic((frame - startOf(pulse)) / 2);
      const scale = settle * ((scene.adjustment?.amount ?? 100) / 100);
      ctx.save();
      ctx.translate((width * (1 - scale)) / 2, (height * (1 - scale)) / 2);
      ctx.scale(scale, scale);
      const x = (width - size.width) / 2;
      const y = (height - size.height) / 2;
      if (size.edge) {
        ctx.fillStyle = '#fff';
        ctx.fillRect(x - size.edge, y - size.edge, size.width + 2 * size.edge, size.height + 2 * size.edge);
      }
      ctx.drawImage(assets(sticker.id, sticker.cutout ? 'C' : 'S', sampleAt(sticker, frame, startOf(pulse))), x, y, size.width, size.height);
      ctx.restore();
    }

    const words = {
      size: WORDS.size,
      weight: 600,
      family: scene.fontStack,
      color: ground ? '#fff' : '#26221e',
      maxWidth: width * WORDS.widest,
    };
    fitText(ctx, scene.title, width * WORDS.inset, height / 2, { ...words, align: 'left' });
    fitText(ctx, scene.subtitle, width * (1 - WORDS.inset), height / 2, { ...words, align: 'right' });
  },
};
