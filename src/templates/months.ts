import { ease, FPS } from '../core/timeline';
import { type Scene, STAGE, type Template } from './contract';
import { coverPhoto, displayFont, fitText } from './shared/draw';

// A title, one page per month, then the thanks. Its length does not depend on the number of photos.
const INTRO = 36;
const PAGE = 33;
const OUTRO = 36;
const TOTAL = INTRO + 12 * PAGE + OUTRO;
/** Lettering beside the month's name, the same in every language. */
const ABBREVIATIONS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/**
 * The photos of month 0..11, in the user's order. From 12 photos up, each month has its own run of
 * them; below 12, a photo serves neighbouring months.
 */
function monthPhotos(month: number, n: number): [from: number, to: number] {
  const from = Math.floor((month * n) / 12);
  return [from, n >= 12 ? Math.floor(((month + 1) * n) / 12) : from + 1];
}

function pageAt(frame: number, scene: Scene) {
  const since = frame - INTRO;
  if (since < 0 || since >= 12 * PAGE) return null;
  const month = Math.floor(since / PAGE);
  const local = since % PAGE;
  const [from, to] = monthPhotos(month, scene.photos.length);
  // Several photos in one month cut one after another.
  return { month, local, photo: scene.photos[from + Math.floor((local * (to - from)) / PAGE)]! };
}

export const months: Template = {
  id: 'months',
  frames: () => TOTAL,
  durationFor: () => TOTAL / FPS,
  assetsAt(frame, scene) {
    const page = pageAt(frame, scene);
    return page ? [{ id: page.photo.id, tier: 'L' }] : [];
  },
  draw(ctx, frame, scene, assets) {
    const { width, height } = STAGE;
    const family = displayFont(scene);
    const ink = '#2a1d12';
    const accent = '#ff5b2e';
    ctx.fillStyle = '#fff6ec';
    ctx.fillRect(0, 0, width, height);

    const page = pageAt(frame, scene);
    if (!page) {
      if (frame < INTRO) {
        fitText(ctx, scene.title, width / 2, height / 2 - 100, { size: 320, family, color: accent, maxWidth: 960 });
        fitText(ctx, scene.subtitle, width / 2, height / 2 + 160, { size: 80, family, color: ink, maxWidth: 960 });
      } else {
        fitText(ctx, scene.strings.outro, width / 2, height / 2, { size: 120, family, color: ink, maxWidth: 960 });
      }
      return;
    }
    const { month, local, photo } = page;
    fitText(ctx, scene.strings.months[month]!, 60, 210, {
      size: 140,
      weight: 800,
      family: scene.fontStack,
      color: ink,
      maxWidth: 600,
      align: 'left',
    });
    fitText(ctx, ABBREVIATIONS[month]!, width - 60, 215, { size: 100, family, color: accent, maxWidth: 300, align: 'right' });
    const slide = 60 * (1 - ease.outCubic(local / 8));
    coverPhoto(ctx, assets(photo.id, 'L'), photo, 60 + slide, 340, width - 120, 1200);
    fitText(ctx, photo.caption, width / 2, 1650, {
      size: 64,
      weight: 600,
      family: scene.fontStack,
      color: ink,
      maxWidth: 960,
    });
  },
};
