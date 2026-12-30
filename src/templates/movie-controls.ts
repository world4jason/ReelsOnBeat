import type { Ctx2D } from './contract';
import { fitText } from './shared/draw';

/** Draw the familiar streaming controls row inside a supplied canvas rectangle. */
export function drawMovieControls(ctx: Ctx2D, x: number, y: number, width: number, height: number) {
  const scale = Math.max(0.55, Math.min(height / 62, width / 480));
  const icon = 30 * scale;
  const stroke = Math.max(1.8, 2.5 * scale);
  const labels = ['Episodes', 'Audio & Subtitles', 'Next Episode'] as const;
  const drawIcon = (index: number, cx: number, cy: number) => {
    ctx.save();
    ctx.strokeStyle = '#f8f8fa';
    ctx.lineWidth = stroke;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (index === 0) {
      ctx.strokeRect(cx - icon * 0.42, cy - icon * 0.27, icon * 0.62, icon * 0.62);
      ctx.strokeRect(cx - icon * 0.19, cy - icon * 0.43, icon * 0.62, icon * 0.62);
    } else if (index === 1) {
      ctx.beginPath();
      ctx.roundRect(cx - icon * 0.43, cy - icon * 0.35, icon * 0.84, icon * 0.62, 3 * scale);
      ctx.moveTo(cx - icon * 0.18, cy + icon * 0.27);
      ctx.lineTo(cx - icon * 0.27, cy + icon * 0.46);
      ctx.lineTo(cx - icon * 0.01, cy + icon * 0.27);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - icon * 0.22, cy - icon * 0.13);
      ctx.lineTo(cx + icon * 0.19, cy - icon * 0.13);
      ctx.moveTo(cx - icon * 0.22, cy + icon * 0.04);
      ctx.lineTo(cx + icon * 0.08, cy + icon * 0.04);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(cx - icon * 0.31, cy - icon * 0.33);
      ctx.lineTo(cx + icon * 0.07, cy);
      ctx.lineTo(cx - icon * 0.31, cy + icon * 0.33);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + icon * 0.18, cy - icon * 0.34);
      ctx.lineTo(cx + icon * 0.18, cy + icon * 0.34);
      ctx.stroke();
    }
    ctx.restore();
  };

  labels.forEach((label, index) => {
    const center = x + (width * (index + 0.5)) / labels.length;
    const fontSize = 18 * scale;
    ctx.save();
    ctx.font = `600 ${fontSize}px Arial, sans-serif`;
    const labelWidth = Math.min(ctx.measureText(label).width, width / 3 - icon - 18 * scale);
    ctx.restore();
    const total = icon + 11 * scale + labelWidth;
    const iconX = center - total / 2 + icon / 2;
    const cy = y + height / 2;
    drawIcon(index, iconX, cy);
    fitText(ctx, label, iconX + icon / 2 + 10 * scale, cy + 6 * scale, {
      size: fontSize,
      family: 'Arial, sans-serif',
      color: '#f8f8fa',
      maxWidth: labelWidth,
      weight: 600,
      align: 'left',
    });
  });
}
