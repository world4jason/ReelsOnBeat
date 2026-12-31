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
