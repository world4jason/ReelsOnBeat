import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { mediaUsage } from '../src/templates/media-usage.ts';
import { templates } from '../src/templates/registry.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';
import { renderedTimeline } from '../src/ui/screens/timeline-model.ts';
import { preset } from '../src/templates/adjustments.ts';

const count = 96;
const sample = sampleScene('sticker', 'zh-Hant');
const scene = {
  ...sample,
  adjustment: { ...preset('sticker'), music: 'carefree', lengthMode: 'minute', option: 3 },
  photos: Array.from({ length: count }, (_, index) => ({
    id: String(index + 1), aspect: 1, caption: '', cutout: false,
  })),
};
const template = editorTemplate(templates.sticker, scene);
const groundAt = (frame) => template.assetsAt(frame, scene).find(({ tier }) => tier === 'L')?.id;

const transitions = [];
let previous;
for (let frame = 0; frame < template.frames(count); frame++) {
  const ground = groundAt(frame);
  if (ground !== previous) transitions.push({ frame, ground });
  previous = ground;
}
assert.equal(transitions.length, 6, 'the six original background positions should each appear once');
assert.ok(transitions.at(-1).frame > template.frames(count) * 0.7,
  'the final background should enter in the later part of the extended cut');
const usage = mediaUsage(template, scene, renderedTimeline(template, scene));
assert.equal(usage.used, count, 'every numbered photo must appear');
assert.equal(usage.repeats, 0,
  'the extended background pattern must not repeat an uploaded photo');

const clipRects = [];
const ctx = new Proxy({}, {
  get(_, key) {
    if (key === 'globalAlpha') return 1;
    if (key === 'measureText') return () => ({ width: 100 });
    if (key === 'rect') return (...args) => clipRects.push(args);
    return () => {};
  },
  set() { return true; },
});
template.draw(ctx, template.frames(count) - 1, scene, (id, tier, sampleFrame) => ({ id, tier, sampleFrame }));
const [left, top, width, height] = clipRects[0] ?? [];
assert.ok(left <= 0 && top <= 0 && left + width >= 1080 && top + height >= 1920,
  'the extended background must cover the full stage at the last frame');

console.log('sticker background extension and edge coverage passed', { frames: template.frames(count), transitions });
