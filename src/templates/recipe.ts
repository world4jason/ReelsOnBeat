import { ease, FPS } from '../core/timeline';
import { type AssetReq, type Scene, type ScenePhoto, STAGE, type Stage, type Template, type TemplateId } from './contract';
import { coverPhoto, displayFont, fitText } from './shared/draw';

/** A local edit recipe. `cuts` are scene-change times in seconds from the reference video. */
export type Recipe = {
  seconds: number;
  landscape: boolean;
  cuts: number[];
  music: boolean;
};

type Shot = { start: number; end: number; photo: number };
type Plan = { shots: Shot[]; total: number };

const CROSSFADE = Math.round(FPS * 0.13);
const OUTRO_FADE = Math.round(FPS * 0.8);

function makePlan(recipe: Recipe, photoCount: number): Plan {
  const total = Math.max(1, Math.round(recipe.seconds * FPS));
  const cuts = [...new Set(recipe.cuts
    .filter((cut) => Number.isFinite(cut) && cut > 0 && cut * FPS < total)
    .map((cut) => Math.round(cut * FPS)))].sort((a, b) => a - b);
  const boundaries = [0, ...cuts, total];

  // A short reference can have fewer cuts than selected photos. Split its longest shots so each photo appears.
  while (boundaries.length - 1 < photoCount) {
    let longest = -1;
    for (let i = 0; i < boundaries.length - 1; i++) {
      if (boundaries[i + 1]! - boundaries[i]! > (longest < 0 ? 1 : boundaries[longest + 1]! - boundaries[longest]!)) longest = i;
    }
    if (longest < 0 || boundaries[longest + 1]! - boundaries[longest]! < 2) break;
    const middle = Math.floor((boundaries[longest]! + boundaries[longest + 1]!) / 2);
    boundaries.splice(longest + 1, 0, middle);
  }

  const count = boundaries.length - 1;
  const shots = Array.from({ length: count }, (_, i) => ({
    start: boundaries[i]!,
    end: boundaries[i + 1]!,
    photo: i % photoCount,
  }));
  return { shots, total };
}

function sampleAt(photo: ScenePhoto, shot: Shot, frame: number): number | undefined {
  if (!photo.samples) return undefined;
  const progress = Math.max(0, Math.min(0.999999, (frame - shot.start) / Math.max(1, shot.end - shot.start)));
  return Math.min(photo.samples - 1, Math.floor(progress * photo.samples));
}

function shotAt(shots: readonly Shot[], frame: number) {
  const index = shots.findIndex((shot) => frame < shot.end);
  return Math.max(0, index < 0 ? shots.length - 1 : index);
}

function requestFor(photo: ScenePhoto, sample?: number): AssetReq {
  return { id: photo.id, tier: 'L', ...(sample === undefined ? {} : { sample }) };
}

function paintShot(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  image: CanvasImageSource,
  photo: ScenePhoto,
  shot: Shot,
  frame: number,
  width: number,
  height: number,
) {
  const progress = Math.max(0, Math.min(1, (frame - shot.start) / Math.max(1, shot.end - shot.start - 1)));
  // A small alternating drift and push-in keeps still photos moving without obscuring the frame.
  const direction = shot.photo % 2 === 0 ? 1 : -1;
  const x = direction * (progress - 0.5) * width * 0.026;
  const y = Math.sin(progress * Math.PI) * (shot.photo % 3 - 1) * height * 0.015;
  const zoom = 1.055 + 0.045 * ease.inOutCubic(progress);
  ctx.save();
  ctx.translate(x, y);
  coverPhoto(ctx, image, photo, -width * 0.02, -height * 0.02, width * 1.04, height * 1.04, zoom);
  ctx.restore();
}

function drawTitle(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  frame: number,
  total: number,
  scene: Scene,
  width: number,
  height: number,
) {
  if (!scene.title && !scene.subtitle) return;
  const titleFrames = Math.min(total * 0.38, FPS * 3.2);
  const fadeOutStart = titleFrames - FPS * 0.65;
  const alpha = ease.smooth(frame / Math.max(1, FPS * 0.2)) * (1 - ease.smooth((frame - fadeOutStart) / Math.max(1, titleFrames - fadeOutStart)));
  if (alpha <= 0) return;

  ctx.save();
  ctx.globalAlpha = alpha;
  const shade = ctx.createRadialGradient(width / 2, height * 0.48, 0, width / 2, height * 0.48, Math.max(width, height) * 0.64);
  shade.addColorStop(0, 'rgba(0,0,0,.43)');
  shade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, width, height);

  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = Math.max(4, width * 0.012);
  const family = displayFont(scene);
  fitText(ctx, scene.title, width / 2, height * 0.465, {
    size: Math.min(width * 0.13, height * 0.17),
    family,
    color: '#fff',
    maxWidth: width * 0.87,
    weight: 700,
  });
  ctx.shadowBlur = 0;
  fitText(ctx, scene.subtitle, width / 2, height * 0.535, {
    size: Math.min(width * 0.037, height * 0.047),
    family: scene.fontStack,
    color: 'rgba(255,255,255,.94)',
    maxWidth: width * 0.82,
    weight: 500,
  });
  ctx.restore();
}

/** Makes a reusable, local photo template from reference-video cut times. */
export function makeRecipe(id: TemplateId, recipe: Recipe): Template {
  if (!Number.isFinite(recipe.seconds) || recipe.seconds <= 0) throw new RangeError('Recipe duration must be positive');
  if (!Array.isArray(recipe.cuts)) throw new TypeError('Recipe cuts must be an array');
  const stage: Stage = recipe.landscape ? { width: 1280, height: 720 } : STAGE;
  const width = stage.width;
  const height = stage.height;
  const plans = new WeakMap<Scene, Plan>();

  function plan(scene: Scene): Plan {
    let result = plans.get(scene);
    if (!result) {
      result = makePlan(recipe, Math.max(1, scene.photos.length));
      plans.set(scene, result);
    }
    return result;
  }

  function active(scene: Scene, frame: number) {
    const current = plan(scene);
    const index = shotAt(current.shots, frame);
    return { ...current, index, shot: current.shots[index]! };
  }

  return {
    id,
    ...(recipe.music ? { soundtrack: id } : {}),
    stage,
    frames: () => Math.max(1, Math.round(recipe.seconds * FPS)),
    durationFor: () => recipe.seconds,
    assetsAt(frame, scene) {
      if (!scene.photos.length) return [];
      const { shots, index, shot } = active(scene, frame);
      const photo = scene.photos[shot.photo]!;
      const requests = [requestFor(photo, sampleAt(photo, shot, frame))];
      const previous = shots[index - 1];
      if (previous && frame - shot.start < CROSSFADE) {
        const oldPhoto = scene.photos[previous.photo]!;
        requests.push(requestFor(oldPhoto, sampleAt(oldPhoto, previous, previous.end - 1)));
      }
      return requests;
    },
    draw(ctx, frame, scene, assets) {
      ctx.fillStyle = '#08090c';
      ctx.fillRect(0, 0, width, height);
      if (scene.photos.length) {
        const { shots, index, shot } = active(scene, frame);
        const photo = scene.photos[shot.photo]!;
        const sample = sampleAt(photo, shot, frame);
        const image = assets(photo.id, 'L', sample);
        const previous = shots[index - 1];
        if (previous && frame - shot.start < CROSSFADE) {
          const oldPhoto = scene.photos[previous.photo]!;
          paintShot(ctx, assets(oldPhoto.id, 'L', sampleAt(oldPhoto, previous, previous.end - 1)), oldPhoto,
            previous, previous.end - 1, width, height);
          ctx.save();
          ctx.globalAlpha = ease.smooth((frame - shot.start) / CROSSFADE);
          paintShot(ctx, image, photo, shot, frame, width, height);
          ctx.restore();
        } else {
          paintShot(ctx, image, photo, shot, frame, width, height);
        }
      }

      drawTitle(ctx, frame, Math.max(1, Math.round(recipe.seconds * FPS)), scene, width, height);
      const fadeStart = Math.max(0, Math.round(recipe.seconds * FPS) - OUTRO_FADE);
      if (frame >= fadeStart) {
        ctx.fillStyle = `rgba(0,0,0,${ease.smooth((frame - fadeStart) / Math.max(1, OUTRO_FADE - 1))})`;
        ctx.fillRect(0, 0, width, height);
      }
    },
  };
}
