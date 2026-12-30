import { type Ctx2D, STAGE } from '../templates/contract';
import { measure } from '../templates/shared/draw';

export function drawWatermark(ctx: Ctx2D, text: string): void {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.shadowColor = 'transparent';
  ctx.font = '600 28px system-ui, sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  const right = STAGE.width - 38;
  const baseline = STAGE.height - 32;
  const width = measure(ctx, text).width;
  // A dark pill keeps the white letters readable on the light templates.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath();
  ctx.roundRect(right - width - 14, baseline - 31, width + 28, 43, 21.5);
  ctx.fill();
  ctx.globalAlpha = 0.9;
  ctx.fillStyle = '#fff';
  ctx.fillText(text, right, baseline);
  ctx.restore();
}
