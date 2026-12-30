import type { Ctx2D } from '../contract';
import { fitText } from '../shared/draw';

type ScrollOptions = {
  x: number;
  width: number;
  top: number;
  height: number;
  size: number;
  leading: number;
  color?: string;
  start: number;
  align?: CanvasTextAlign;
  maxLines?: number;
};

/** Wrap and scroll editable copy while preserving intentional blank lines. */
export function drawScroll(ctx: Ctx2D, copy: string, frame: number, total: number, options: ScrollOptions) {
  const { x, width, top, height, size, leading, start, align = 'center', maxLines = 220 } = options;
  const text = copy.replace(/\r\n?/g, '\n').split('\n');
  ctx.save();
  ctx.font = '500 ' + size + 'px Arial, sans-serif';
  const rows: string[] = [];
  for (const paragraph of text) {
    if (!paragraph) { rows.push(''); continue; }
    let line = '';
    for (const word of paragraph.split(/\s+/u)) {
      if (!word) continue;
      if (ctx.measureText(word).width > width) {
        for (const part of Array.from(word)) {
          const nextPart = line + part;
          if (line && ctx.measureText(nextPart).width > width) {
            rows.push(line);
            line = part;
          } else line = nextPart;
        }
        continue;
      }
      const next = line ? line + ' ' + word : word;
      if (line && ctx.measureText(next).width > width) {
        rows.push(line);
        line = word;
      } else line = next;
    }
    if (line) rows.push(line);
  }
  while (rows.length > maxLines) rows.pop();
  const step = rows.length > 32 ? leading * 0.82 : leading;
  const span = Math.max(step, height + Math.max(step, rows.length * step) - step * 3);
  const progress = Math.max(0, Math.min(1, (frame - start) / Math.max(1, total - start - 1)));
  const offset = top + height - progress * span;
  ctx.beginPath();
  ctx.rect(x, top, width, height);
  ctx.clip();
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0,0,0,.8)';
  ctx.shadowBlur = 4;
  rows.forEach((line, index) => {
    const y = offset + index * step;
    if (!line || y < top - step || y > top + height + step) return;
    const drawX = align === 'right' ? x + width : align === 'left' ? x : x + width / 2;
    fitText(ctx, line, drawX, y, {
      size, family: 'Arial, sans-serif', color: options.color ?? '#fff', maxWidth: width, weight: 500, align,
    });
  });
  ctx.restore();
}
