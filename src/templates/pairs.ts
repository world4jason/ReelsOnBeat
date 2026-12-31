import { ease, FPS } from '../core/timeline';
import { pairLabel, splitPairs } from './pair-groups';
import { type Scene, type ScenePhoto, STAGE, type Template } from './contract';
import { coverPhoto, fitText, measure } from './shared/draw';
import { sampleAtVideoFrame } from './shared/video-timing';

const TOTAL = 300;
const SETTLE = 247; // Hold the finished grid for the last 53 frames.
const GLIDE = 21;
const PLACE = { width: 422, height: 316, left: [81, 577], top: [422, 902, 1382] } as const;
/** The first flash of a pair: as wide as the page, in its middle. */
const WIDE = { x: 0, y: (STAGE.height - STAGE.width * 0.75) / 2, width: STAGE.width, height: STAGE.width * 0.75 };
const GROUND = '#fcfcfc';
const INK = '#242424';

const placeOf = (pair: number) => ({ x: PLACE.left[pair % 2]!, y: PLACE.top[pair >> 1]! });

type Cell = { pair: number; photo: ScenePhoto; startedAt: number };

function sampleAt(photo: ScenePhoto, frame: number, start: number) {
  return sampleAtVideoFrame(photo, frame - start);
}

/** Give every photo one turn, reserving time for the last in each group to glide into place.
 * Absolute boundaries keep cuts identical when seeking, changing speed and exporting. */
function momentAt(frame: number, scene: Scene) {
  const groups = scene.pairGroups ?? splitPairs(scene.photos);
  const count = groups.filter(group => group.length).length;
  const perPhoto = (SETTLE - GLIDE * count) / scene.photos.length;
  const settled: Cell[] = [];
  let seen = 0;
  for (const [pair, group] of groups.entries()) {
    if (!group.length) continue;
    const start = settled.length * GLIDE + seen * perPhoto;
    seen += group.length;
    const end = (settled.length + 1) * GLIDE + seen * perPhoto;
    const last = group.length - 1;
    if (frame < end) {
      const index = Math.min(last, Math.floor((frame - start) / perPhoto));
      const photo = scene.photos.find(p => p.id === group[index])!;
      // Shrink gently through the earlier photos. Save most of the movement for the final photo.
      const lead = last * perPhoto;
      const elapsed = frame - start;
      const t = !lead ? elapsed / (end - start) : elapsed < lead
        ? 0.2 * elapsed / lead
        : 0.2 + 0.8 * (elapsed - lead) / (end - start - lead);
      return { settled, flight: { ...fly(pair, photo, t, scene), startedAt: start + index * perPhoto } };
    }
    settled.push({ pair, photo: scene.photos.find(p => p.id === group[last])!, startedAt: start + last * perPhoto });
  }
  return { settled, flight: null };
}

function fly(pair: number, photo: ScenePhoto, t: number, scene: Scene) {
  // Cruise for 75% of the distance, then brake to zero with continuous velocity.
  const progress = t < 0.6 ? t * 1.25 : 1 - 0.25 * ((1 - t) / 0.4) ** 2;
  const place = placeOf(pair);
  const travel = Math.max(0, progress) ** ((scene.adjustment?.amount ?? 100) / 100);
  const between = (a: number, b: number) => a + (b - a) * travel;
  const width = between(WIDE.width, PLACE.width);
  return {
    pair, photo, opacity: 1 - ease.smooth((t - 0.8) / 0.2),
    tier: width > 500 ? ('L' as const) : ('S' as const),
    x: between(WIDE.x, place.x),
    y: between(WIDE.y, place.y),
    width,
    height: between(WIDE.height, PLACE.height),
  };
}

export const pairs: Template = {
  id: 'pairs',
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  assetsAt(frame, scene) {
    const { settled, flight } = momentAt(frame, scene);
    const reqs = settled.map(({ photo, startedAt }) => {
      const sample = sampleAt(photo, frame, startedAt);
      return { id: photo.id, tier: 'S' as const, ...(sample === undefined ? {} : { sample }) };
    });
    if (!flight) return reqs;
    const { photo, tier, startedAt } = flight;
    const sample = sampleAt(photo, frame, startedAt);
    return [...reqs, { id: photo.id, tier, ...(sample === undefined ? {} : { sample }) }];
  },
  draw(ctx, frame, scene, assets) {
    // A typewriter face where the device has one. The same device draws the preview and the video.
    const mono = `"Courier New", Courier, ${scene.fontStack}`;
    const months = scene.strings.months;
    const option = scene.adjustment?.option;
    const label = (pair: number) => option === 2 ? '' : option === 1 ? String(pair + 1).padStart(2, '0') : pairLabel(months, pair);
    ctx.fillStyle = GROUND;
    ctx.fillRect(0, 0, STAGE.width, STAGE.height);

    // Three lines scattered over the head of the page.
    const head = { size: 24, family: mono, color: INK };
    fitText(ctx, scene.subtitle, 83, 260, { ...head, maxWidth: 855, align: 'left' });
    fitText(ctx, scene.strings.outro, 938, 285, { ...head, maxWidth: 855, align: 'right' });
    fitText(ctx, scene.title, 450, 323, { ...head, maxWidth: 700 });

    const { settled, flight } = momentAt(frame, scene);
    ctx.font = `400 21px ${mono}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = INK;
    for (let pair = 0; pair < 6; pair++) {
      const { x, y } = placeOf(pair);
      // The bottom of the ink, not the baseline, is 12 above the place: Chinese glyphs hang below it.
      const hang = measure(ctx, label(pair)).actualBoundingBoxDescent;
      ctx.fillText(label(pair), x, y - 12 - hang, PLACE.width);
    }
    for (const { pair, photo, startedAt } of settled) {
      const { x, y } = placeOf(pair);
      coverPhoto(ctx, assets(photo.id, 'S', sampleAt(photo, frame, startedAt)), photo, x, y, PLACE.width, PLACE.height);
    }
    if (!flight) return;

    const { photo, tier, startedAt, x, y, width, height } = flight;
    coverPhoto(ctx, assets(photo.id, tier, sampleAt(photo, frame, startedAt)), photo, x, y, width, height);
    ctx.save();
    ctx.globalAlpha *= flight.opacity;
    fitText(ctx, label(flight.pair), x + width / 2, y + height * 0.515, {
      size: width * 0.077,
      weight: 300,
      family: scene.fontStack,
      color: '#fff',
      maxWidth: width * 0.8,
    });
    ctx.restore();
  },
};
