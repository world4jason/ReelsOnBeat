import type { Ctx2D } from '../contract';

/** One burnt-film cut: light builds over the old picture, a hot edge wipes down, then the last flares fade. */
export const LEAK_LEAD = 0;
/** Frames after the cut on which the old picture is still partly visible. */
export const LEAK_WIPE = 5;
/** Frames after the cut on which any light remains. */
export const LEAK_TAIL = 9;

type Stop = readonly [at: number, color: string];

/** How far down the new picture has come, 0 to 1, by whole frames after the cut. */
const WIPE = [0, 0, 0.09, 0.47, 0.88] as const;
export const leakWipe = (step: number) => (step < 0 ? 0 : WIPE[Math.floor(step)] ?? 1);

function wash(ctx: Ctx2D, w: number, h: number, mode: GlobalCompositeOperation, stops: readonly Stop[]) {
  const gradient = ctx.createLinearGradient(0, 0, 0, h);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  ctx.globalCompositeOperation = mode;
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, w, h);
}

function hair(ctx: Ctx2D, w: number, h: number, points: readonly [number, number, number, number, number, number, number, number]) {
  const [x0, y0, x1, y1, x2, y2, x3, y3] = points;
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = 'rgba(255,255,255,.85)';
  ctx.lineWidth = w * 0.006;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0 * w, y0 * h);
  ctx.bezierCurveTo(x1 * w, y1 * h, x2 * w, y2 * h, x3 * w, y3 * h);
  ctx.stroke();
}

/** The hot line along the wipe. It leans a little on its first frame. */
function edge(ctx: Ctx2D, w: number, h: number, at: number) {
  const y = at * h;
  const glow = ctx.createLinearGradient(0, y - h * 0.012, 0, y + h * 0.012);
  glow.addColorStop(0, 'rgba(255,170,60,0)');
  glow.addColorStop(0.5, 'rgba(255,240,205,1)');
  glow.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = glow;
  ctx.fillRect(0, y - h * 0.012, w, h * 0.024);
}

/** Paints the light for one frame, `step` whole frames after the cut. Draws nothing outside the effect. */
export function drawLightLeak(ctx: Ctx2D, step: number, w: number, h: number) {
  const at = Math.floor(step);
  if (at < -LEAK_LEAD || at >= LEAK_TAIL) return;
  ctx.save();
  switch (at) {
    case 0:
      wash(ctx, w, h, 'multiply', [[0, '#fff0a0'], [0.3, '#ffb890'], [0.5, '#ffb040'], [0.6, '#ffffff'], [1, '#ffffff']]);
      wash(ctx, w, h, 'screen', [[0, '#fff3b0'], [0.28, '#c06a48'], [0.4, '#ffe890'], [0.52, '#d07010'], [0.62, 'rgba(120,150,170,.45)'], [1, 'rgba(110,130,170,.35)']]);
      hair(ctx, w, h, [0.36, 0.03, 0.38, 0.12, 0.38, 0.22, 0.46, 0.31]);
      break;
    case 1:
      wash(ctx, w, h, 'screen', [[0, 'rgba(120,90,220,.5)'], [0.4, 'rgba(70,60,190,.35)'], [1, 'rgba(50,40,230,.75)']]);
      hair(ctx, w, h, [0.6, 0.27, 0.78, 0.4, 1, 0.33, 0.86, 0.21]);
      break;
    case 2:
      wash(ctx, w, h, 'screen', [[0, '#ffc8dc'], [0.06, '#ffffff'], [0.15, '#ffffff'], [0.19, 'rgba(0,190,255,.95)'], [0.36, 'rgba(0,120,200,0)'], [1, 'rgba(0,120,200,0)']]);
      hair(ctx, w, h, [1, 0.34, 0.8, 0.36, 0.76, 0.48, 0.93, 0.51]);
      break;
    case 3:
    case 4:
    case 5:
      edge(ctx, w, h, leakWipe(at));
      break;
    case 6:
      wash(ctx, w, h, 'screen', [[0, 'rgba(255,190,200,.55)'], [0.12, 'rgba(0,140,255,.45)'], [0.28, '#ffffff'], [0.34, '#ffffff'], [0.38, 'rgba(0,255,255,.95)'], [0.6, 'rgba(0,200,240,.7)'], [0.72, 'rgba(0,120,200,.2)'], [1, 'rgba(110,90,200,.4)']]);
      break;
    case 7:
      wash(ctx, w, h, 'multiply', [[0, '#ff90c0'], [0.14, '#ff90c0'], [0.3, '#ffffff'], [0.62, '#ffffff'], [0.76, '#ff5058'], [1, '#ff5058']]);
      wash(ctx, w, h, 'screen', [[0, 'rgba(255,80,160,.95)'], [0.14, 'rgba(255,90,170,.6)'], [0.28, 'rgba(255,90,170,0)'], [0.62, 'rgba(255,40,60,0)'], [0.76, 'rgba(255,30,50,.85)'], [1, 'rgba(255,40,60,.95)']]);
      break;
    default:
      wash(ctx, w, h, 'multiply', [[0, '#ffffff'], [0.32, '#fff0a0'], [0.5, '#ffd050'], [0.75, '#ff9030'], [1, '#ff8040']]);
      wash(ctx, w, h, 'screen', [[0, '#ffffff'], [0.3, '#ffffff'], [0.34, '#fff0a0'], [0.55, '#e08000'], [0.75, '#ff6010'], [1, '#ff5020']]);
  }
  ctx.restore();
}
