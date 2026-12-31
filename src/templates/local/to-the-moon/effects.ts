import { DETAIL_HEIGHT, DETAIL_WIDTH } from '../../../core/photo-detail';
import { rng } from '../../../core/rng';
import { STAGE, type Ctx2D, type ScenePhoto } from '../../contract';
import { coverCrop } from '../../shared/crop';

const { width: W, height: H } = STAGE;
type Point = readonly [x: number, y: number];
const BOX = 128;
const MAX_POINTS = 14;
const byDetail = new WeakMap<Uint8Array, readonly Point[]>();

/** The strongest edges of the photo, kept apart so the boxes spread over the subject. */
function salient(detail: Uint8Array): readonly Point[] {
  const cached = byDetail.get(detail);
  if (cached) return cached;
  const cells = Array.from(detail, (strength, i) => ({ strength, x: i % DETAIL_WIDTH, y: Math.floor(i / DETAIL_WIDTH) }))
    .filter(cell => cell.strength > 12)
    .sort((a, b) => b.strength - a.strength || a.y - b.y || a.x - b.x);
  const chosen: typeof cells = [];
  for (const cell of cells) {
    if (chosen.length === MAX_POINTS) break;
    if (chosen.every(other => Math.hypot(other.x - cell.x, other.y - cell.y) >= 5)) chosen.push(cell);
  }
  const points = chosen.map(({ x, y }): Point => [(x + 0.5) / DETAIL_WIDTH, (y + 0.5) / DETAIL_HEIGHT]);
  byDetail.set(detail, points);
  return points;
}

function pointsFor(photo: ScenePhoto, seed: number): readonly Point[] {
  const found = photo.detail?.length === DETAIL_WIDTH * DETAIL_HEIGHT ? salient(photo.detail) : [];
  if (found.length >= 4) return found;
  const random = rng(seed);
  return Array.from({ length: 9 }, (): Point => [0.1 + random() * 0.8, 0.15 + random() * 0.75]);
}

/** Thin motion-tracking boxes, numbered in sevenths, with a few lines that jump between them. */
export function drawTracker(ctx: Ctx2D, photo: ScenePhoto, elapsed: number, zoom: number, seed: number) {
  const points = pointsFor(photo, seed);
  const source = coverCrop(photo.aspect, W, H);
  const view = coverCrop(photo.aspect, W, H, zoom, photo.framing);
  const jitter = rng(seed + Math.floor(elapsed / 2) * 101);
  const placed = points.map(([u, v], i) => ({
    x: (source.x + u * source.width - view.x) / view.width * W + (jitter() - 0.5) * 14,
    y: (source.y + v * source.height - view.y) / view.height * H + (jitter() - 0.5) * 14,
    label: ((i + 1) / 7).toFixed(4),
    shown: jitter() > 0.12,
  })).filter(point => point.shown);
  if (!placed.length) return;
  ctx.save();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255,255,255,.62)';
  ctx.fillStyle = 'rgba(255,255,255,.9)';
  ctx.font = '400 15px Helvetica, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const { x, y, label } of placed) {
    ctx.strokeRect(x - BOX / 2, y - BOX / 2, BOX, BOX);
    ctx.fillText(label, x, y);
  }
  const link = rng(seed + Math.floor(elapsed / 3) * 977);
  ctx.beginPath();
  for (let i = 0; i < Math.min(5, placed.length - 1); i++) {
    const from = placed[Math.floor(link() * placed.length)]!;
    const to = placed[Math.floor(link() * placed.length)]!;
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(to.x, to.y);
  }
  ctx.stroke();
  ctx.restore();
}

/** Frames of burn over the outgoing shot. One more frame covers the start of the next shot. */
export const LEAK_BEFORE = 6;
const BURN = [0.12, 0.4, 1, 1, 1, 0.94] as const;

function streaks(ctx: Ctx2D, seed: number) {
  const random = rng(seed);
  ctx.strokeStyle = 'rgba(255,226,150,.85)';
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const x = random() * W, y = H * (0.68 + random() * 0.3);
    ctx.lineWidth = 12 + random() * 22;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + 130, y - 130 * random(), x + 270 + random() * 160, y + 110 * (random() - 0.3));
    ctx.stroke();
  }
}

/** A burnt film end. Shadows turn orange and highlights turn pink below a slanted edge. `step` 0 is the cut. */
export function drawBurn(ctx: Ctx2D, step: number, seed: number) {
  if (step < -LEAK_BEFORE || step > 0) return;
  ctx.save();
  const lean = step === 0 ? -0.05 : 0.012;
  const top = step === 0 ? 0.15 : 0.11 + Math.max(0, step + 3) * 0.03;
  ctx.beginPath();
  ctx.moveTo(0, top * H);
  ctx.lineTo(W, (top + lean) * H);
  ctx.lineTo(W, H);
  ctx.lineTo(0, H);
  ctx.closePath();
  ctx.clip();
  if (step === 0) {
    const flare = ctx.createLinearGradient(0, H, W, 0);
    flare.addColorStop(0, 'rgba(255,140,40,.9)');
    flare.addColorStop(0.6, 'rgba(255,170,10,.94)');
    flare.addColorStop(1, 'rgba(255,248,120,.96)');
    ctx.fillStyle = flare;
    ctx.fillRect(0, 0, W, H);
  } else {
    ctx.globalAlpha = BURN[step + LEAK_BEFORE] ?? BURN.at(-1)!;
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = '#e8aa1c';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = '#ffceee';
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
  }
  streaks(ctx, seed + step);
  ctx.restore();
}
