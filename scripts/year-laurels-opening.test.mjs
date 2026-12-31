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

// The closing card follows the reference: in from 30.9 s, out by 34.58 s, then next year's card.
const { closingLevels, laurelLeaves } = await import('../src/templates/local/year-laurels-wreath.ts');
const level = (seconds) => closingLevels(Math.round(seconds * 30));
assert.deepEqual(level(30.8), { wreath: 0, thanks: 0, next: 0 });
assert.deepEqual(level(32), { wreath: 1, thanks: 1, next: 0 });
assert.ok(level(34.3).thanks > 0.3 && level(34.3).thanks < 0.7);
assert.equal(level(34.3).wreath, level(34.3).thanks);
assert.equal(level(34.6).wreath, 1);
assert.equal(level(34.6).thanks, 0);
assert.deepEqual(level(35), { wreath: 1, thanks: 0, next: 1 });

// Twelve pairs and a three-leaf tip on a branch that bows outward, as measured on the reference.
assert.equal(laurelLeaves.length, 27);
const tipsX = laurelLeaves.map(({ x, angle, length }) => x + Math.cos(angle) * length);
const tipsY = laurelLeaves.map(({ y, angle, length }) => y + Math.sin(angle) * length);
assert.ok(Math.abs(Math.max(...tipsX) - 263) < 6, `outer ${Math.max(...tipsX)}`);
assert.ok(Math.abs(Math.min(...tipsY) + 164) < 6, `top ${Math.min(...tipsY)}`);
console.log('year-laurels wreath ok');
