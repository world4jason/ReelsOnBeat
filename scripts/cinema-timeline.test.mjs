import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { cinema } from '../src/templates/cinema.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

// The red playhead is the only 16×16 rounded box drawn at this height.
const LEFT = 86;
const RIGHT = 1194;
const PLAYER = 322;
const gradient = { addColorStop() {} };

function playheadAt(template, scene, frame) {
  let x;
  const ctx = new Proxy({}, {
    get: (_, key) => key === 'roundRect'
      ? (left, top, width, height) => { if (top === 638 && width === 16 && height === 16) x = left + 8; }
      : key === 'measureText' ? () => ({ width: 10 })
        : String(key).startsWith('create') ? () => gradient
          : () => undefined,
    set: () => true,
  });
  template.draw(ctx, frame, scene, () => ({ width: 1280, height: 720 }));
  return x;
}

globalThis.Path2D ??= class { addPath() {} };
const base = sampleScene('cinema', 'zh-Hant');
const clip = { samples: 120, videoSeconds: 4 };

function check(label, count, clips) {
  const input = {
    ...base,
    photos: Array.from({ length: count }, (_, i) => ({
      ...base.photos[i % base.photos.length], id: String(i), ...(clips.includes(i) ? clip : {}),
    })),
    adjustment: { ...initialState.adjustments.cinema },
  };
  const scene = editorScene(input, input.adjustment);
  const template = editorTemplate(cinema, scene);
  const total = template.frames(count);
  const positions = [];
  for (let frame = PLAYER; frame < total; frame++) positions.push(playheadAt(template, scene, frame));
  const steps = positions.slice(1).map((x, i) => x - positions[i]);
  const even = (RIGHT - LEFT) / (total - 1 - PLAYER);
  console.log(label, { total, back: steps.filter(d => d < 0).length, maxStep: Math.max(...steps), even, end: positions.at(-1) });
  return { positions, steps, even };
}

for (const [label, count, clips] of [
  ['36 photos, reference length', 36, []],
  ['37 photos', 37, []],
  ['97 photos, 60 s', 97, []],
  ['40 items with late clips', 40, [36, 38]],
  ['36 items with clips', 36, [2, 20]],
]) {
  const { positions, steps, even } = check(label, count, clips);
  if (process.argv.includes('--report')) continue;
  assert.ok(Math.abs(positions[0] - LEFT) < 1e-6, `${label}: starts at the left edge`);
  assert.ok(Math.abs(positions.at(-1) - RIGHT) < 1e-6, `${label}: ends at the right edge`);
  // A sub-beat tail may hold the finished bar; every other step is even.
  assert.ok(steps.every(d => d >= 0 && d < even * 1.05), `${label}: moves evenly and never back`);
}
