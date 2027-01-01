import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { mediaCapacity } from '../src/templates/media-capacity.ts';
import { minimumMedia } from '../src/templates/media-requirements.ts';
import { templates } from '../src/templates/registry.ts';

const base = templates['plane-window'];
const photo = (index, overrides = {}) => ({ id: String(index), aspect: 0.5625, caption: '', cutout: false, ...overrides });
const sceneOf = (photos, adjustment = {}) => ({
  templateId: 'plane-window', title: 'TRAVEL', subtitle: '', photos, seed: 1,
  strings: { outro: '', months: [] }, fontStack: 'sans-serif',
  adjustment: { speed: 100, amount: 100, option: 3, shuffle: 0, lengthMode: 'minute', ...adjustment },
});
const photosOf = count => Array.from({ length: count }, (_, index) => photo(index));
const idsAt = (template, scene, frame) => template.assetsAt(frame, scene).map(request => request.id);

// The whole opening is one photo seen through the plane and the title: no preview of later photos.
{
  const scene = sceneOf(photosOf(17));
  for (let frame = 0; frame < 259; frame++) assert.deepEqual(idsAt(base, scene, frame), ['0'], `opening frame ${frame}`);
  assert.deepEqual(idsAt(base, scene, 259), ['1', '0'], 'the light leak wipes between photos 1 and 2');
  assert.deepEqual(idsAt(base, scene, 264), ['1'], 'the wipe is over');
  const cuts = [259, 282, 300, 318, 336, 354, 372, 390, 409, 427, 445, 463, 481, 500, 518, 536];
  cuts.forEach((cut, index) => assert.equal(idsAt(base, scene, cut)[0], String(index + 1), `reference cut ${cut}`));
}

// The minute version keeps the reference cuts, then one photo a beat, each shown once.
{
  const count = mediaCapacity('plane-window');
  const scene = sceneOf(photosOf(count));
  const cut = editorTemplate(base, scene);
  assert.equal(count, 85);
  assert.equal(cut.frames(count), 1800);
  assert.equal(editorTemplate(base, sceneOf(photosOf(82))).frames(82), 1737, '82 photos end at 57.9 seconds');
  assert.equal(editorTemplate(base, sceneOf(photosOf(17), { lengthMode: 'original' })).frames(17), 553);
  const starts = [];
  const seen = [];
  for (let frame = 0; frame < 1800; frame++) {
    const id = idsAt(cut, scene, frame)[0];
    if (id !== seen.at(-1)) { seen.push(id); starts.push(frame); }
  }
  assert.deepEqual(seen, photosOf(count).map(item => item.id), 'every photo once, in order');
  assert.deepEqual(starts.slice(0, 5), [0, 259, 282, 300, 318]);
  const holds = starts.slice(2).map((start, index, list) => (list[index + 1] ?? 1800) - start);
  assert.ok(holds.every(hold => hold >= 17 && hold <= 27), `holds ${holds}`);
}

// A clip plays at its own speed and never runs backwards, in the opening and in the montage.
{
  const photos = photosOf(14).map((item, index) =>
    index === 0 ? { ...item, samples: 360, videoSeconds: 12 } : index === 3 ? { ...item, samples: 120, videoSeconds: 4 } : item);
  const scene = sceneOf(photos);
  const cut = editorTemplate(base, scene);
  for (const [id, length] of [['0', 264], ['3', 120]]) {
    const samples = [];
    for (let frame = 0; frame < cut.frames(14); frame++) {
      const request = cut.assetsAt(frame, scene).find(item => item.id === id);
      if (request) samples.push(request.sample);
    }
    assert.ok(samples.length >= length, `clip ${id} holds ${samples.length} frames`);
    samples.forEach((sample, index) => {
      if (index) assert.ok(sample - samples[index - 1] === 0 || sample - samples[index - 1] === 1, `clip ${id} step at ${index}`);
    });
  }
}

// The minimum is the 17 reference photos. A shorter draft stops after its last photo
// instead of cycling back to the first one, in every length mode.
{
  assert.equal(minimumMedia('plane-window'), 17);
  for (const lengthMode of ['original', 'minute']) {
    const cut = editorTemplate(base, sceneOf(photosOf(8), { lengthMode }));
    assert.equal(cut.frames(8), 390, `${lengthMode} 8 photos`);
    const seen = [];
    for (let frame = 0; frame < cut.frames(8); frame++) {
      const id = idsAt(cut, sceneOf(photosOf(8), { lengthMode }), frame)[0];
      if (id !== seen.at(-1)) seen.push(id);
    }
    assert.deepEqual(seen, ['0', '1', '2', '3', '4', '5', '6', '7'], `${lengthMode} no repeats`);
  }
  // Over capacity is reported as clipped, never silently dropped.
  const over = editorTemplate(base, sceneOf(photosOf(120)));
  assert.equal(over.frames(120), 1800);
  assert.deepEqual(over.paced, { used: 85, clipped: true });
  // Original length still shows every photo of an oversized set.
  const original = editorTemplate(base, sceneOf(photosOf(85), { lengthMode: 'original' }));
  const seen = new Set();
  for (let frame = 0; frame < original.frames(85); frame++) seen.add(idsAt(original, sceneOf(photosOf(85), { lengthMode: 'original' }), frame)[0]);
  assert.equal(seen.size, 85, 'original shows all 85');
}

// `draw` never asks for a picture or a clip frame that `assetsAt` did not announce.
{
  const gradient = { addColorStop() {} };
  const metrics = { width: 100, actualBoundingBoxLeft: 50, actualBoundingBoxRight: 50, actualBoundingBoxAscent: 100, actualBoundingBoxDescent: 0 };
  const ctx = new Proxy({}, {
    get: (_, key) => key === 'measureText' ? () => metrics : String(key).startsWith('create') ? () => gradient : () => undefined,
    set: () => true,
  });
  globalThis.OffscreenCanvas = class {
    constructor(width, height) { Object.assign(this, { width, height }); }
    getContext() { return ctx; }
  };
  for (const count of [1, 2, 12, 17, 30, 85, 187]) for (const lengthMode of ['original', '30', '45', 'auto', 'minute'])
    for (const clips of [[], [0], [1], [0, 1]]) {
      const photos = photosOf(count).map((item, index) => clips.includes(index) ? { ...item, samples: 90, videoSeconds: 3 } : item);
      const scene = sceneOf(photos, { lengthMode });
      const cut = editorTemplate(base, scene);
      for (let frame = 0; frame < cut.frames(count); frame += frame > 250 && frame < 275 ? 1 : 7) {
        const announced = new Set(cut.assetsAt(frame, scene).map(item => `${item.id}:${item.sample}`));
        cut.draw(ctx, frame, scene, (id, _tier, sample) => {
          assert.ok(announced.has(`${id}:${sample}`), `${count} ${lengthMode} [${clips}] frame ${frame} draws ${id}:${sample}`);
          return {};
        });
      }
    }
}
