import assert from 'node:assert/strict';
import { calling, callingExtended, callingPhotoCapacity } from '../src/templates/calling.ts';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

const makeScene = count => ({
  templateId: 'calling',
  title: '2026',
  subtitle: 'IS CALLING...',
  photos: Array.from({ length: count }, (_, index) => ({
    id: String(index),
    aspect: 9 / 16,
    caption: '',
    cutout: false,
  })),
});
const count = callingPhotoCapacity();
const scene = makeScene(count);
const cut = callingExtended(scene);
const oneBelow = makeScene(count - 1);
const oneBelowCut = callingExtended(oneBelow);

assert.equal(count, 115);
assert.equal(oneBelowCut.frames(count - 1), 1778);
assert.deepEqual(oneBelowCut.assetsAt(1777, oneBelow).map(asset => asset.id), ['113']);
assert.equal(cut.frames(count), 1800);
assert.deepEqual(cut.assetsAt(1764, scene).map(asset => asset.id), ['112']);
assert.deepEqual(cut.assetsAt(1765, scene).map(asset => asset.id), ['113']);
assert.deepEqual(cut.assetsAt(1777, scene).map(asset => asset.id), ['113']);
assert.deepEqual(cut.assetsAt(1778, scene).map(asset => asset.id), ['114']);
assert.deepEqual(cut.assetsAt(1799, scene).map(asset => asset.id), ['114']);

const input = {
  ...sampleScene('calling', 'zh-Hant'),
  photos: Array.from({ length: count }, (_, index) => ({
    id: String(index), aspect: 9 / 16, caption: '', cutout: false,
  })),
  adjustment: { lengthMode: 'minute', option: 3, speed: 100 },
};
const editorCut = editorTemplate(calling, editorScene(input, input.adjustment));
let blackFullFrameOverlays = 0;
const ctx = new Proxy({ fillStyle: '', globalAlpha: 1, font: '', textAlign: 'center', textBaseline: 'middle' }, {
  get(target, key) {
    if (key === 'measureText') return () => ({ width: 100 });
    if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
    if (key === 'fillRect') return (x, y, width, height) => {
      if (target.fillStyle === 'rgba(0,0,0,1)' && x === 0 && y === 0 && width === 1080 && height === 1920) {
        blackFullFrameOverlays++;
      }
    };
    return key in target ? target[key] : () => undefined;
  },
});
assert.equal(editorCut.frames(count), 1800);
assert.deepEqual(editorCut.assetsAt(1799, editorScene(input, input.adjustment)).map(asset => asset.id), ['114']);
editorCut.draw(ctx, 1799, editorScene(input, input.adjustment), () => ({ width: 1080, height: 1920 }));
assert.equal(blackFullFrameOverlays, 0, 'the final frame must not be covered by the black fade');

console.log('calling final hold', { count, frames: editorCut.frames(count), finalPhoto: editorCut.assetsAt(1799, editorScene(input, input.adjustment))[0].id });
