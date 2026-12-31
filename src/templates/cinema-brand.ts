import { ease } from '../core/timeline';
import type { Ctx2D } from './contract';

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (n: number) => ease.smooth(clamp(n));

export function drawCinemaBrand(ctx: Ctx2D, x: number, y: number, height: number, frame = 28) {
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

// Each integer is one finished stroke. The sources repeat different frames.
const strokes = {
  wide: [0, 0, .09, .41, .41, .76, 1, 1.18, 1.45, 1.75, 1.75, 2, 2.13, 2.38, 2.38, 2.64, 2.84, 2.97],
  tall: [0, 0, 0, .09, .41, .41, .76, 1, 1.18, 1.45, 1.45, 1.75, 2, 2.13, 2.38, 2.38, 2.64, 2.84, 2.97],
};
const zoomKeys = [[20, 1], [35, 1.03], [45, 1.1], [50, 1.17], [55, 1.26],
  [60, 1.42], [63, 1.59], [65, 1.67], [67, 1.89], [68, 2.05], [69, 2.24]] as const;

export function openingRibbon(ctx: Ctx2D, decoded: number, portrait: boolean) {
  const f = Math.floor(decoded);
  const step = (portrait ? strokes.tall : strokes.wide)[f] ?? 3;
  if (f < 0 || !step) return;
  const time = portrait ? f - 1 : f;
  let zoom = 1;
  for (let i = 1; i < zoomKeys.length; i++) {
    const [start, a] = zoomKeys[i - 1]!;
    const [end, b] = zoomKeys[i]!;
    if (time > start) zoom = a + (b - a) * clamp((time - start) / (end - start));
  }
  const scale = (portrait ? 656 : 246) / 246 * zoom;
  ctx.save();
  ctx.translate(portrait ? 540 : 640, portrait ? 960 : 360);
  ctx.scale(scale, scale);
  ctx.translate(32 * (zoom - 1) / zoom, 0);
  const strands = smooth((time - 49) / 20);
  const ribbon = (x: number, progress: number, fold: boolean) => {
    if (progress <= 0) return;
    ctx.save();
    if (fold) ctx.transform(1, 0, 88 / 246, 1, 44, 0);
    const top = fold ? -123 : 123 - 246 * progress;
    const height = 246 * progress;
    ctx.fillStyle = fold ? '#e50914' : '#810005';
    ctx.fillRect(x, top, 48, height);
    if (strands) {
      const lines = ctx.createLinearGradient(x, 0, x + 48, 0);
      const colors = ['#690000', '#df0611', '#8b0003', '#fa1908', '#ff8156', '#a30000', '#fe260e'];
      for (let i = 0; i <= 40; i++) lines.addColorStop(i / 40, colors[(i * i + 3 * i + 1) % colors.length]!);
      ctx.globalAlpha *= strands;
      ctx.fillStyle = lines;
      ctx.fillRect(x, top, 48, height);
    }
    ctx.restore();
  };
  ribbon(-68, clamp(step), false);
  ribbon(20, clamp(step - 2) * (1 - smooth((time - 59) / 5)), false);
  ribbon(-68, clamp(step - 1) * (1 - smooth((time - 64) / 5)), true);
  ctx.restore();
}
