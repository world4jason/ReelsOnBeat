import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { template as yearDump } from '../src/templates/local/year-dump.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

const MAIN_START = 179;
let glyphs = [];
let compositeOperations = [];
const recorder = () => {
  let alpha = 1;
  return new Proxy({}, {
    get: (_, key) => key === 'fillText' ? () => glyphs.push(alpha)
      : key === 'measureText' ? () => ({ width: 10 })
        : key === 'globalAlpha' ? alpha
          : () => undefined,
    set: (_, key, value) => {
      if (key === 'globalAlpha') alpha = value;
      if (key === 'globalCompositeOperation') compositeOperations.push(value);
      return true;
    },
  });
};
globalThis.OffscreenCanvas = class { getContext() { return this.ctx ??= recorder(); } };

const base = sampleScene('year-dump', 'zh-Hant');
for (const [label, count, copy, clips] of [
  ['reference copy', 111, {}, []],
  ['20 photos', 20, {}, []],
  ['opening clips', 111, {}, [0, 1]],
  ['long copy', 111, { title: 'TWENTY TWENTY 26', subtitle: 'OUR YEAR IN REVIEW' }, []],
]) {
  const input = {
    ...base, ...copy,
    photos: Array.from({ length: count }, (_, i) => ({
      ...base.photos[i % base.photos.length], id: String(i),
      ...(clips.includes(i) ? { samples: 120, videoSeconds: 4 } : {}),
    })),
    adjustment: { ...initialState.adjustments['year-dump'] },
  };
  const scene = editorScene(input, input.adjustment);
  const template = editorTemplate(yearDump, scene);
  if (count === 111) {
    assert.equal(scene.photos.length, 111, `${label}: 111 distinct source photos fit the mother`);
    assert.equal(template.frames(111), 1911, `${label}: N photos retain the complete 63.7-second mother`);
    const sourceIds = new Set();
    for (let frame = 0; frame < 1911; frame++) {
      for (const asset of template.assetsAt(frame, scene)) sourceIds.add(asset.id);
    }
    assert.equal(sourceIds.size, 111, `${label}: every distinct source photo appears in the mother`);
  }
  const letters = Array.from(scene.title + scene.subtitle).length;
  const ctx = recorder();
  const end = Math.min(MAIN_START, template.frames(count));
  const shown = [];
  let complete;
  for (let frame = 0; frame < end; frame++) {
    shown.push(template.assetsAt(frame, scene)[0].id);
    if (complete !== undefined) continue;
    glyphs = [];
    template.draw(ctx, frame, scene, () => ({ width: 720, height: 1280 }));
    if (glyphs.length === letters && glyphs.every(alpha => alpha === 1)) complete = frame;
  }
  const change = shown.findIndex(id => id !== shown[0]);
  console.log(label, { complete, change, photos: new Set(shown).size });
  assert.ok(complete !== undefined, `${label}: the title finishes`);
  assert.ok(change >= complete, `${label}: the background holds until every letter is in`);
  assert.deepEqual([...new Set(shown)], Array.from({ length: Math.min(22, count) }, (_, i) => String(i)), `${label}: every opening photo appears in order`);
}

const input = {
  ...base,
  photos: Array.from({ length: 111 }, (_, i) => ({ ...base.photos[i % base.photos.length], id: String(i) })),
  adjustment: { ...initialState.adjustments['year-dump'] },
};
const scene = editorScene(input, input.adjustment);
const template = editorTemplate(yearDump, scene);
assert.equal(template.frames(111), 1911, '111 distinct photos keep the complete mother runtime');
const ctx = recorder();
for (const frame of [81, 90, 115, 124, 150, 168, 179, 184, 194]) {
  const active = template.assetsAt(frame, scene);
  compositeOperations = [];
  template.draw(ctx, frame, scene, (id, tier, sample) => {
    assert.ok(active.some(asset => asset.id === id && asset.sample === sample), 'draw uses the scheduled media');
    return { width: 720, height: 1280 };
  });
  assert.equal(compositeOperations.includes('source-in'), frame < 168, 'RECAP remains a photo window until the zoom completes');
}
