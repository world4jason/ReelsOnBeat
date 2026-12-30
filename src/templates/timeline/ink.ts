import { DETAIL_WIDTH as W, DETAIL_HEIGHT as H } from '../../core/photo-detail';
import type { Ctx2D, ScenePhoto } from '../contract';

type Point = [number, number];

// Follow a continuous high-contrast edge in the imported 9:16 detail map.
// A weak response is cheaper and cleaner to skip than to outline empty sky.
function trace(edges: Uint8Array, across: boolean) {
  const rows = across ? W : H, cols = across ? H : W;
  const previous = new Int16Array(rows * cols);
  let scores = new Float32Array(cols);
  let best = 0, end = 0, at = 0;
  for (let y = 1; y < rows - 1; y++) {
    const next = new Float32Array(cols);
    for (let x = 2; x < cols - 2; x++) {
      let parent = x;
      for (let dx = -2; dx <= 2; dx++) {
        if (scores[x + dx] - 9 * Math.abs(dx) > scores[parent] - 9 * Math.abs(parent - x)) parent = x + dx;
      }
      const edge = edges[across ? x * W + y : y * W + x];
      const value = Math.min(edge, 90) - 24 + scores[parent] - 9 * Math.abs(parent - x);
      if (value <= 0) continue;
      previous[y * cols + x] = parent;
      next[x] = value;
      if (value > best) {
        best = value;
        end = y;
        at = x;
      }
    }
    scores = next;
  }
  const points: Point[] = [];
  while (end && at && previous[end * cols + at]) {
    points.push(across ? [end, at] : [at, end]);
    at = previous[end * cols + at];
    end--;
  }
  return { points, score: points.length >= 10 ? best : 0 };
}

export function inkPath(photo: ScenePhoto, aspect: number) {
  if (!photo.detail || photo.samples) return;
  // A wide panel may only show the middle third of the detail map.
  // Exclude edges that will be cropped out, including the zoom margin.
  const scale = Math.max(W / photo.aspect, H);
  const margin = Math.max(0, Math.ceil((H - scale * Math.min(1, photo.aspect / aspect) / 1.06) / 2));
  const visible = photo.detail.slice();
  visible.fill(0, 0, margin * W);
  visible.fill(0, (H - margin) * W);
  const a = trace(visible, false), b = trace(visible, true);
  const { points, score } = a.score > b.score ? a : b;
  if (score < 180) return;
  // Undo the centre crop so the stroke stays attached through zooms and pans.
  return points.map(([x, y]): Point => [
    0.5 + (x - W / 2) / (scale * photo.aspect),
    0.5 + (y - H / 2) / scale,
  ]);
}

export function drawInk(c: Ctx2D, path: Point[], progress: number, w: number, h: number) {
  const count = Math.min(path.length, Math.ceil(path.length * progress));
  c.beginPath();
  c.moveTo(path[0][0] * w, path[0][1] * h);
  for (let i = 1; i < count; i++) {
    const [x, y] = path[i], [nx, ny] = path[Math.min(i + 1, count - 1)];
    c.quadraticCurveTo(x * w, y * h, (x + nx) * w / 2, (y + ny) * h / 2);
  }
  c.lineCap = 'round';
  c.lineJoin = 'round';
  c.strokeStyle = '#14121870';
  c.lineWidth = 6;
  c.stroke();
  c.strokeStyle = '#fff';
  c.lineWidth = 4;
  c.stroke();
}
