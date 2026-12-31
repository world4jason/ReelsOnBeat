import { intro } from './cinema';
import { ease, FPS } from '../core/timeline';
import type { AssetLookup, AssetReq, Ctx2D, Scene, ScenePhoto, Template, TemplateId } from './contract';
import { coverPhoto, fitText } from './shared/draw';
import { VERTICAL_MOVIE_CUTS, type VerticalMovieCutId } from './vertical-cuts';
import { drawMovieControls } from './movie-controls';

const W = 1080,
  H = 1920,
  LIMIT = 60 * FPS;
const RED = '#e50916',
  WHITE = '#f8f8fa',
  SANS = 'Arial, sans-serif',
  DISPLAY = 'Anton, Impact, "Arial Black", sans-serif';
const MEMORIES_PHOTO_FADE_END = 28;
type CutData = (typeof VERTICAL_MOVIE_CUTS)[VerticalMovieCutId];
const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const smooth = (n: number) => ease.smooth(clamp(n));
function text(
  ctx: Ctx2D,
  value: string,
  x: number,
  y: number,
  size: number,
  color = WHITE,
  family = SANS,
  weight = 600,
  maxWidth = W,
  align: CanvasTextAlign = 'left',
) {
  fitText(ctx, value, x, y, { size, family, color, maxWidth, weight, align });
}
function box(ctx: Ctx2D, x: number, y: number, w: number, h: number, r: number, color: string) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
}
function sampleAt(photo: ScenePhoto, start: number, end: number, frame: number) {
  if (!photo.samples) return undefined;
  return Math.min(
    photo.samples - 1,
    Math.floor(clamp((frame - start) / Math.max(1, end - start), 0, 0.999999) * photo.samples),
  );
}
function cadenceAt(cuts: CutData, index: number) {
  return cuts.extensionCadenceFrames[index % cuts.extensionCadenceFrames.length]!;
}
function plannedStarts(cuts: CutData, requested: number) {
  const n = Math.max(0, Math.floor(requested));
  const starts: number[] = cuts.mediaStarts.slice(0, Math.min(n, cuts.sourceMediaCount));
  let cursor: number = cuts.sourceFrames,
    i = 0;
  // Preserve the last partial beat when the minute ends mid-shot.
  while (starts.length < n && cursor < LIMIT) {
    starts.push(cursor);
    cursor += cadenceAt(cuts, i++);
  }
  return starts;
}
function durationFor(cuts: CutData, requested: number) {
  const n = Math.max(0, Math.floor(requested));
  if (n === 0) return cuts.mediaStarts[0]!;
  if (n < cuts.sourceMediaCount) return cuts.mediaStarts[n] ?? cuts.sourceFrames;
  let total = cuts.sourceFrames;
  for (let i = 0; i < n - cuts.sourceMediaCount; i++) total += cadenceAt(cuts, i);
  return Math.min(LIMIT, total);
}
function sampleRequest(p: ScenePhoto, start: number, end: number, frame: number): AssetReq {
  const sample = sampleAt(p, start, end, frame);
  return { id: p.id, tier: 'L', ...(sample === undefined ? {} : { sample }) };
}

// Paint only the folded N so the same mark can sit over a shot or title card.
function brand(ctx: Ctx2D, x: number, y: number, height: number, frame = 28) {
  const zoom = 1 + 0.38 * smooth((frame - 34) / 28) + 1.8 * clamp((frame - 61) / 9) ** 3;
  const scale = height * zoom / 244;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale * (1 - 0.75 * smooth((frame - 64) / 6)), scale);
  ctx.globalAlpha *= 1 - smooth((frame - 66) / 4);
  ctx.fillStyle = '#b00810';
  ctx.fillRect(-66, 122, 43, -244 * ease.outCubic(frame / 12));
  ctx.fillRect(23, -122, 43, 244 * ease.outCubic((frame - 10) / 10));
  const fold = ctx.createLinearGradient(-66, -122, 66, 122);
  fold.addColorStop(0, '#e10512');
  fold.addColorStop(0.55, '#fa0714');
  fold.addColorStop(1, '#bd0209');
  ctx.fillStyle = fold;
  ctx.shadowColor = '#450000a0';
  ctx.shadowBlur = 10;
  const reveal = ease.outCubic((frame - 4) / 11);
  ctx.beginPath();
  ctx.moveTo(-66, -122);
  ctx.lineTo(-23, -122);
  ctx.lineTo(-23 + 89 * reveal, -122 + 244 * reveal);
  ctx.lineTo(-66 + 89 * reveal, -122 + 244 * reveal);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
const center = (
  ctx: Ctx2D,
  s: string,
  x: number,
  y: number,
  size: number,
  maxWidth: number,
  color = WHITE,
  family = SANS,
  weight = 600,
) => text(ctx, s, x, y, size, color, family, weight, maxWidth, 'center');

function pointer(ctx: Ctx2D, x: number, y: number, k: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  ctx.fillStyle = 'white';
  ctx.strokeStyle = 'black';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  for (const [a, b] of [
    [0, 94],
    [24, 70],
    [46, 114],
    [63, 105],
    [43, 63],
    [78, 63],
  ] as const)
    ctx.lineTo(a, b);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}
function shade(ctx: Ctx2D, start: number, end: number, alpha: number) {
  const g = ctx.createLinearGradient(0, start, 0, end);
  g.addColorStop(0, 'transparent');
  g.addColorStop(1, 'rgba(0,0,0,' + alpha + ')');
  ctx.fillStyle = g;
  ctx.fillRect(0, Math.min(start, end), W, Math.abs(end - start));
}
function card(ctx: Ctx2D, img: CanvasImageSource, p: ScenePhoto, x: number, y: number, w: number, h: number) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 29);
  ctx.clip();
  coverPhoto(ctx, img, p, x, y, w, h);
  ctx.restore();
}
function memoriesPage(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup, cuts: CutData) {
  const hero = scene.photos[0];
  if (hero)
    coverPhoto(
      ctx,
      get(hero.id, 'L', sampleAt(hero, 0, cuts.mediaStarts[0], frame)),
      hero,
      0,
      0,
      W,
      1450,
      1 + 0.05 * clamp((frame - 137) / 155),
    );
  shade(ctx, 270, 1450, 0.85);
  shade(ctx, 350, 0, 0.18);
  text(ctx, 'NETFLIX', 38, 90, 67, RED, DISPLAY, 400, 242);
  for (const [i, label] of ['Tv Shows', 'Movie', 'My List'].entries())
    text(ctx, label, 318 + 195 * i, 92, 34, WHITE, SANS, 700, 176);
  brand(ctx, 72, 550, 86);
  text(ctx, 'Series', 145, 550, 60, WHITE, 'Georgia, serif', 400, 340);
  ctx.save();
  ctx.shadowColor = '#000a';
  ctx.shadowBlur = 12;
  text(ctx, scene.title, 20, 690, 105, WHITE, scene.fontStack, 900, 1020);
  text(ctx, scene.subtitle, 20, 785, 84, WHITE, scene.fontStack, 600, 1020);
  center(ctx, 'Episode 1', 540, 1005, 68, 640, WHITE, SANS, 500);
  ctx.restore();
  const hit = frame >= 287;
  box(ctx, 344, 1080, 183, 65, 4, hit ? '#fff' : RED);
  center(ctx, '▶  PLAY', 435, 1112, 26, 150, hit ? RED : WHITE);
  box(ctx, 538, 1080, 208, 65, 4, '#171717bb');
  center(ctx, '＋ MY LIST', 642, 1112, 26, 190);
  center(ctx, 'Healing • Slice of life • Comedy', 540, 1258, 52, 980, WHITE, 'Georgia, serif', 400);
  text(ctx, 'New on netflix', 31, 1398, 46, WHITE, SANS, 500, 590);
  scene.photos.slice(1, 4).forEach((p, i) => {
    const x = 10 + i * 371 + 240 * (1 - smooth((frame - 137) / 50));
    card(ctx, get(p.id, 'L', sampleAt(p, 0, 1, 0)), p, x, 1450, 342, 460);
    text(ctx, String(i + 1), x + 18, 1495, 54, '#fffd', DISPLAY, 400, 90);
    brand(ctx, x + 288, 1497, 48);
    center(ctx, 'Episode ' + (i + 2), x + 171, 1845, 43, 296);
    if (i === 1 && frame >= 218 && frame < 258) {
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'white';
      ctx.beginPath();
      ctx.roundRect(x, 1450, 342, 460, 29);
      ctx.stroke();
    }
  });
  if (frame >= 185) {
    const t = smooth((frame - 235) / 44);
    pointer(ctx, 570 - 135 * t, 1920 - 215 * smooth((frame - 185) / 28) - 600 * t, hit ? 0.75 : 1);
  }
}
const heroFrames = [167, 206, 221, 238, 251, 270] as const;
function heroIndex(frame: number) {
  return heroFrames.findLastIndex((f) => frame >= f);
}
function recapPage(ctx: Ctx2D, frame: number, scene: Scene, get: AssetLookup) {
  const idx = heroIndex(frame);
  const hero = scene.photos[idx];
  if (hero)
    coverPhoto(
      ctx,
      get(hero.id, 'L', sampleAt(hero, heroFrames[idx]!, heroFrames[idx + 1]!, frame)),
      hero,
      0,
      0,
      W,
      1210,
      1 + 0.025 * clamp((frame - heroFrames[idx]!) / 30),
    );
  shade(ctx, 490, 1210, 1);
  shade(ctx, 300, 0, 0.54);
  brand(ctx, 85, 94, 78);
  ctx.save();
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(606, 84, 14, 0, Math.PI * 2);
  ctx.moveTo(616, 94);
  ctx.lineTo(632, 110);
  ctx.moveTo(696, 101);
  ctx.lineTo(708, 87);
  ctx.bezierCurveTo(708, 53, 749, 53, 749, 87);
  ctx.lineTo(761, 101);
  ctx.closePath();
  ctx.moveTo(721, 110);
  ctx.lineTo(736, 110);
  for (const y of [73, 89, 105]) {
    ctx.moveTo(950, y);
    ctx.lineTo(995, y);
  }
  ctx.stroke();
  box(ctx, 738, 53, 24, 24, 12, RED);
  box(ctx, 809, 56, 66, 66, 13, '#974442');
  center(ctx, '☺', 842, 89, 48, 62);
  ctx.restore();
  for (const [i, label] of ['TV Shows', 'Movies', 'My List'].entries())
    center(ctx, label, 278 + i * 262, 203, 42, 215);
  brand(ctx, 438, 870, 50);
  text(ctx, 'S E R I E S', 480, 870, 32, WHITE, SANS, 600, 250);
  center(ctx, 'Episodes of', 540, 962, 60, 800, WHITE, 'Georgia, serif', 500);
  center(
    ctx,
    scene.title.slice(0, Math.ceil(scene.title.length * clamp((frame - 143) / 13))),
    540,
    1071,
    126,
    940,
    WHITE,
    scene.fontStack,
    900,
  );
  box(ctx, 421, 1157, 238, 87, 9, '#fff9ed');
  center(ctx, '▶   Play', 540, 1200, 36, 210, '#000');
  center(ctx, '＋', 330, 1192, 54, 88);
  center(ctx, 'My List', 330, 1242, 26, 128);
  center(ctx, 'ⓘ', 742, 1192, 55, 90);
  center(ctx, 'Info', 742, 1242, 26, 126);
  if (frame >= 167) {
    text(ctx, scene.subtitle.toUpperCase(), 84, 1294, 39, WHITE, scene.fontStack, 800, 900);
    scene.photos
      .slice(1, 5)
      .forEach((p, i) => card(ctx, get(p.id, 'L', sampleAt(p, 0, 1, 0)), p, 75 + i * 302, 1337, 280, 399));
  }
  box(ctx, 0, 1767, W, 2, 0, '#444');
  for (const [i, label] of ['Home', 'Games', 'New & Hot', 'Fast Laughs', 'Downloads'].entries()) {
    const x = 107 + 216 * i,
      c = i ? '#aaa' : WHITE;
    center(ctx, ['⌂', '✜', '▣', '☺', '↓'][i]!, x, 1820, 54, 106, c);
    center(ctx, label, x, 1871, 26, 194, c);
  }
  box(ctx, 545, 1776, 42, 42, 21, RED);
  center(ctx, '1', 566, 1797, 26, 34);
  if (frame >= 200)
    pointer(
      ctx,
      930 - 406 * smooth((frame - 211) / 52),
      1400 - 206 * smooth((frame - 211) / 52),
      frame > 264 ? 0.48 : 0.63,
    );
}
function montage(
  ctx: Ctx2D,
  frame: number,
  scene: Scene,
  get: AssetLookup,
  starts: readonly number[],
  total: number,
  variant: VerticalMovieCutId,
) {
  let index = 0;
  while (index + 1 < starts.length && starts[index + 1]! <= frame) index++;
  const photo = scene.photos[index];
  if (!photo) return;
  const start = starts[index]!,
    end = starts[index + 1] ?? total;
  coverPhoto(
    ctx,
    get(photo.id, 'L', sampleAt(photo, start, end, frame)),
    photo,
    0,
    0,
    W,
    H,
    1 + 0.034 * smooth((frame - start) / (end - start)),
  );
  shade(ctx, 380, 0, 0.2);
  shade(ctx, 1430, H, 0.48);
  if (variant === 'memories') brand(ctx, 66, 100, 94);
  else if (frame < 923)
    center(ctx, 'S1:E1 “' + scene.title + ' memories”', 540, 181, 44, 932, WHITE, scene.fontStack, 800);
  const x = variant === 'memories' ? 68 : 0,
    y = variant === 'memories' ? 1726 : 1746;
  const elapsed = (frame - starts[0]!) / (total - starts[0]!);
  box(ctx, x, y, W - 2 * x, 5, 2, '#ffffffc0');
  box(ctx, x, y, (W - 2 * x) * elapsed, 5, 2, RED);
  box(ctx, x + (W - 2 * x) * elapsed - 7, y - 5, 15, 15, 8, RED);
  if (variant === 'memories') {
    const time = frame - starts[0]!;
    const stamp = [0, Math.floor(time / FPS), time % FPS].map((v) => String(v).padStart(2, '0')).join(':');
    text(ctx, stamp, W - x, y - 20, 22, '#fffd', SANS, 500, 180, 'right');
  }
  drawMovieControls(ctx, 70, y + 10, W - 140, 61);
}
function makeTemplate(
  id: TemplateId,
  variant: 'memories' | 'recap2026',
  cuts: CutData,
  logoEnd: number,
): Template {
  const page = variant === 'memories' ? memoriesPage : recapPage;
  const pageStart = logoEnd;
  const photoFadeEnd = variant === 'memories' ? MEMORIES_PHOTO_FADE_END : 70;
  return {
    id,
    soundtrack: id,
    stage: { width: W, height: H },
    frames: (n) => durationFor(cuts, n),
    durationFor: (n) => durationFor(cuts, n) / FPS,
    assetsAt(frame, scene) {
      if (!scene.photos.length) return [];
      if (frame < pageStart) {
        const sourceFrame = Math.floor((frame * 138) / pageStart);
        const photo = scene.photos[0]!;
        return sourceFrame < photoFadeEnd ? [sampleRequest(photo, 0, 70, sourceFrame)] : [];
      }
      const starts = plannedStarts(cuts, scene.photos.length),
        total = durationFor(cuts, scene.photos.length);
      if (frame < cuts.mediaStarts[0]!) {
        if (variant === 'recap2026' && frame < heroFrames[0]) return [];
        const hero = variant === 'memories' ? 0 : heroIndex(frame);
        const first = scene.photos[hero];
        const requests = first
          ? [
              variant === 'memories'
                ? sampleRequest(first, 0, cuts.mediaStarts[0], frame)
                : sampleRequest(first, heroFrames[hero]!, heroFrames[hero + 1]!, frame),
            ]
          : [];
        return requests.concat(
          scene.photos.slice(1, variant === 'memories' ? 4 : 5).map((p) => sampleRequest(p, 0, 1, 0)),
        );
      }
      let index = 0;
      while (index + 1 < starts.length && starts[index + 1]! <= frame) index++;
      const photo = scene.photos[index];
      if (!photo) return [];
      return [sampleRequest(photo, starts[index]!, starts[index + 1] ?? total, frame)];
    },
    draw(ctx, frame, scene, get) {
      ctx.fillStyle = '#030304';
      ctx.fillRect(0, 0, W, H);
      const starts = plannedStarts(cuts, scene.photos.length),
        total = durationFor(cuts, scene.photos.length);
      if (frame < pageStart) {
        const sourceFrame = Math.floor((frame * 138) / pageStart);
        const showRibbon = variant === 'memories' && sourceFrame < 70;
        if (!showRibbon) {
          ctx.save();
          ctx.translate(W / 2, H / 2);
          const scale = sourceFrame < 70 ? 3.08 : H / 720;
          ctx.scale(sourceFrame < 70 ? scale : W / 1280, scale);
          ctx.translate(-640, -360);
          intro(ctx, sourceFrame);
          ctx.restore();
        }
        if (sourceFrame < photoFadeEnd) {
          const photo = scene.photos[0];
          if (photo) {
            ctx.save();
            ctx.globalAlpha *= 0.92 * (1 - smooth(sourceFrame / photoFadeEnd));
            coverPhoto(ctx, get(photo.id, 'L', sampleAt(photo, 0, 70, sourceFrame)), photo, 0, 0, W, H, 1.025);
            ctx.restore();
          }
        }
        if (showRibbon) brand(ctx, W / 2, H / 2, 244 * 3.08, sourceFrame);
        return;
      }
      if (frame < cuts.mediaStarts[0]!) {
        page(ctx, frame, scene, get, cuts);
        return;
      }
      montage(ctx, frame, scene, get, starts, total, variant);
    },
  };
}

export const netflixMemories = makeTemplate('cinema-memories', 'memories', VERTICAL_MOVIE_CUTS.memories, 137);
export const netflix2026 = makeTemplate('cinema-2026', 'recap2026', VERTICAL_MOVIE_CUTS.recap2026, 120);
