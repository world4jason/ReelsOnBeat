import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { mediaCapacity } from '../src/templates/media-capacity.ts';
import { minimumMedia } from '../src/templates/media-requirements.ts';
import { templates } from '../src/templates/registry.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

const id = 'here-with-me';
assert.equal(minimumMedia(id), 8);
assert.equal(mediaCapacity(id, initialState.adjustments[id]), 16);

function makeScene(count) {
  const sample = sampleScene(id, 'zh-Hant');
  return editorScene({
    ...sample,
    photos: Array.from({ length: count }, (_, i) => ({
      ...sample.photos[0],
      id: String(i + 1),
    })),
  }, initialState.adjustments[id]);
}

function drawnTexts(cut, scene, frame) {
  const texts = [];
  const ctx = new Proxy({}, {
    get: (_, key) => {
      if (key === 'measureText') return text => ({ width: String(text).length * 24 });
      if (key === 'fillText') return text => texts.push(String(text));
      if (key === 'createRadialGradient') return () => ({ addColorStop() {} });
      return () => undefined;
    },
    set: () => true,
  });
  cut.draw(ctx, frame, scene, () => ({}));
  return texts;
}

const orig8 = makeScene(8);
const cut8 = editorTemplate(templates[id], orig8);
assert.equal(cut8.frames(8), 973);
assert.deepEqual(drawnTexts(cut8, orig8, 15), []);
assert.deepEqual(drawnTexts(cut8, orig8, 45), ['I']);
assert.deepEqual(drawnTexts(cut8, orig8, 75), ['I', "DON'T"]);
assert.deepEqual(drawnTexts(cut8, orig8, 105), ['I', "DON'T", 'CARE']);
assert.deepEqual(drawnTexts(cut8, orig8, 222), []);
assert.deepEqual(drawnTexts(cut8, orig8, 300), ['AS LONG', ' AS', "I'M", ' WITH', 'YOU']);
assert.deepEqual(drawnTexts(cut8, orig8, 905), ['HERE', 'WITH']);

const ext16 = makeScene(16);
const cut16 = editorTemplate(templates[id], ext16);
assert.equal(cut16.frames(16), 1800);
assert.equal(cut16.paced?.used, 16);
assert.deepEqual(drawnTexts(cut16, ext16, 905), ['HERE', 'WITH']);
for (const frame of [960, 1100, 1250, 1400, 1550, 1700, 1780]) {
  assert.deepEqual(drawnTexts(cut16, ext16, frame), [], `expected no repeated lyrics at frame ${frame}`);
}

console.log('here-with-me-lyrics ok', { origFrames: cut8.frames(8), extFrames: cut16.frames(16) });
