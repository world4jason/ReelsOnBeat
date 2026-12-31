import { FPS } from '../../core/timeline';
import type { Scene, Template } from '../contract';
import { makeRecipe } from '../recipe';
import { fitText } from '../shared/draw';

const SECONDS = 13.666666666666666;
const CUTS = [0.7, 1.533, 2.4, 3.2, 4.2, 5.3, 7.4, 8.133, 8.9, 9.967, 10.733, 11.833, 12.667];
const WORDS = ['A = Airport', 'B = Boarding', 'C = check in', 'D = Departure', 'E = Entrance', 'F = Flight', 'G = Gate'];
const W = 1080;
const H = 1920;
const TOTAL = Math.round(SECONDS * FPS);
const cutFrames = CUTS.map((seconds) => Math.round(seconds * FPS));

export const slots = 14;
/** One extra photo per second after the source's 14 authored cuts. */
export const step = 30;

const authored = makeRecipe('flight-abc', { seconds: SECONDS, landscape: false, cuts: CUTS, music: true });

function captionAt(frame: number, scene: Scene) {
  let shot = 0;
  while (shot < cutFrames.length && frame >= cutFrames[shot]!) shot++;
  if (shot < WORDS.length) return WORDS[shot]!;
  const words = scene.subtitle.trim().split(/\s+/u).filter(Boolean);
  if (!words.length) return '';
  const visible = Math.ceil(words.length * (shot - WORDS.length + 1) / (slots - WORDS.length));
  return words.slice(0, visible).join(' ');
}

function drawCaption(ctx: Parameters<Template['draw']>[0], frame: number, scene: Scene) {
  const text = captionAt(frame, scene);
  if (!text) return;
  const shot = cutFrames.findIndex((cut) => frame < cut);
  const index = shot < 0 ? cutFrames.length : shot;

  ctx.save();
  const y = index < WORDS.length ? H * 0.59 : H * 0.67;
  const shade = ctx.createRadialGradient(W / 2, y, 0, W / 2, y, W * .58);
  shade.addColorStop(0, 'rgba(0,0,0,.62)');
  shade.addColorStop(.42, 'rgba(0,0,0,.50)');
  shade.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);
  ctx.shadowColor = 'rgba(0,0,0,.95)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2;
  fitText(ctx, text, W / 2, y, {
    size: index < WORDS.length ? 56 : 50,
    family: 'Georgia, "Times New Roman", serif',
    color: '#fff',
    maxWidth: W * 0.84,
    weight: 600,
  });
  ctx.restore();
}

export const template: Template = {
  ...authored,
  partialFrames(count) {
    if (count >= slots) return undefined;
    if (count <= 0) return 1;
    return cutFrames[Math.min(cutFrames.length - 1, count - 1)] ?? TOTAL;
  },
  draw(ctx, frame, scene, assets, pixelScale = 1) {
    // The base recipe supplies the photo cuts and motion; its generic title is not in this reference.
    authored.draw(ctx, frame, { ...scene, title: '', subtitle: '' }, assets, pixelScale);
    drawCaption(ctx, frame, scene);
  },
};
