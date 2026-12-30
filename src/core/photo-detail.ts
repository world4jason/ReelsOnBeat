/** One byte per cell of the 9:16 centre crop, in row order. */
export const DETAIL_WIDTH = 36;
export const DETAIL_HEIGHT = 64;

/** Strong local changes in brightness mark edges. Ignore the left and top boundaries. */
export function photoDetail(rgba: Uint8ClampedArray) {
  const light = new Uint8Array(DETAIL_WIDTH * DETAIL_HEIGHT);
  const edges = new Uint8Array(light.length);
  for (let i = 0; i < light.length; i++) {
    const p = 4 * i;
    light[i] = (3 * rgba[p]! + 6 * rgba[p + 1]! + rgba[p + 2]!) / 10;
    const dx = i % DETAIL_WIDTH ? Math.abs(light[i]! - light[i - 1]!) : 0;
    const dy = i >= DETAIL_WIDTH ? Math.abs(light[i]! - light[i - DETAIL_WIDTH]!) : 0;
    edges[i] = Math.max(dx, dy);
  }
  return edges;
}

/** Average edge strength within a proposed inset, including a small margin around its edges. */
export function detailAt(edges: Uint8Array | undefined, x: number, y: number, size: number) {
  if (!edges || edges.length !== DETAIL_WIDTH * DETAIL_HEIGHT) return 0;
  const radius = size / 2 + 0.02;
  const left = Math.max(0, Math.floor((x - radius) * DETAIL_WIDTH));
  const top = Math.max(0, Math.floor((y - radius) * DETAIL_HEIGHT));
  const right = Math.min(DETAIL_WIDTH, Math.ceil((x + radius) * DETAIL_WIDTH));
  const bottom = Math.min(DETAIL_HEIGHT, Math.ceil((y + radius) * DETAIL_HEIGHT));
  let sum = 0;
  for (let row = top; row < bottom; row++) {
    for (let col = left; col < right; col++) sum += edges[row * DETAIL_WIDTH + col]!;
  }
  return sum / ((right - left) * (bottom - top));
}
