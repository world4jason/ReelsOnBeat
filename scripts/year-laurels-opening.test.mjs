import assert from 'node:assert/strict';
import { openingHalfWidth, rollOffset } from '../src/templates/local/year-laurels-opening.ts';
import { template } from '../src/templates/local/year-laurels.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

const sample = sampleScene('year-laurels', 'zh-Hant');
const scene = {
  ...sample,
  photos: Array.from({ length: 42 }, (_, index) => ({ ...sample.photos[0], id: String(index + 1) })),
};
const at = (frame) => template.assetsAt(frame, scene).map(({ id }) => Number(id));

// The black title holds until 1.5 s, then the first photo opens and stays to the 3 s cut.
for (const [frame, expected] of [[0, []], [44, []], [45, [1]], [89, [1]], [90, [2]]]) {
  assert.deepEqual(at(frame), expected, `frame ${frame}`);
}
assert.equal(template.frames(42), 1098);
const used = new Set(Array.from({ length: 1098 }, (_, frame) => at(frame)).flat());
assert.equal(used.size, 42, 'every photo is still used');

// Half widths measured on the decoded reference, scaled from 1276 to 1280 px wide.
for (const [seconds, half] of [[1.5, 152], [1.5834, 384], [1.6667, 533], [1.75, 617]]) {
  assert.ok(Math.abs(openingHalfWidth(seconds * 30) - half) < 14, `${seconds} s: ${openingHalfWidth(seconds * 30)}`);
}
assert.equal(openingHalfWidth(44), 0);
assert.equal(openingHalfWidth(56), 640);

// Title and credits share one roll: 80 px a second from the opening until it rests at 26 s.
assert.equal(rollOffset(45), 0);
assert.equal(rollOffset(75), 80);
assert.equal(rollOffset(26 * 30), rollOffset(30 * 30));

// Drawing works for every frame, and leaves the canvas state balanced, with any title.
globalThis.Path2D = class {};
for (const title of ['2026', '', '東京 2026', '2025–2026 OUR LONG YEAR']) {
  let depth = 0;
  let fills = 0;
  const target = { globalAlpha: 1 };
  const ctx = new Proxy(target, {
    get: (object, key) => key === 'save' ? () => depth++
      : key === 'restore' ? () => depth--
        : key === 'measureText' ? () => ({ width: 10 })
          : key === 'createRadialGradient' ? () => ({ addColorStop() {} })
            : key === 'fill' || key === 'fillText' ? () => fills++
              : key in object ? object[key] : () => undefined,
  });
  for (let frame = 0; frame < 1098; frame += 3) {
    fills = 0;
    template.draw(ctx, frame, { ...scene, title }, () => ({}));
    assert.equal(depth, 0, `${title} ${frame}`);
    if (frame < 150) assert.ok(fills > 0, `${title}: the title is visible at ${frame}`);
  }
}
console.log('year-laurels opening ok');
