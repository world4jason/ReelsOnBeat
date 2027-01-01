import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { templates } from '../src/templates/registry.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

// Mouse-down and mouse-up transients in cinema-2026.m4a: 252.4 and 254.8 at 30 fps.
const DOWN = 252;
const UP = 255;
const FULL_SCREEN = 270;
const id = 'cinema-2026';
const sample = sampleScene(id, 'zh-Hant');
globalThis.Path2D ??= class { addPath() {} };

// The pointer is the last thing the page draws, so its transform is the last one recorded.
function pointerAt(template, scene, frame) {
  const pointer = {};
  const ctx = new Proxy({}, {
    get: (_, key) => key === 'translate' ? (x, y) => Object.assign(pointer, { x, y })
      : key === 'scale' ? (k) => Object.assign(pointer, { k })
        : key === 'measureText' ? () => ({ width: 10 })
          : String(key).startsWith('create') ? () => ({ addColorStop() {} })
            : () => undefined,
    set: () => true,
  });
  template.draw(ctx, frame, scene, () => ({ width: 1080, height: 1920 }));
  return pointer;
}

for (const count of [60, 94]) {
  const photos = Array.from({ length: count }, (_, i) => ({ ...sample.photos[0], id: String(i) }));
  const scene = editorScene({ ...sample, photos }, initialState.adjustments[id]);
  const template = editorTemplate(templates[id], scene);
  const before = pointerAt(template, scene, DOWN - 1);
  const pressed = pointerAt(template, scene, DOWN);
  assert.deepEqual([before.x, before.y], [pressed.x, pressed.y], 'the pointer rests on Play before the click');
  assert.ok(pressed.k < before.k, 'the pointer presses on the mouse-down sound');
  assert.ok(template.assetsAt(UP - 1, scene).length > 1, 'the page stays until the mouse is released');
  assert.equal(template.assetsAt(250, scene)[0]?.id, '3', 'the previous cover ends at F250');
  assert.equal(template.assetsAt(251, scene)[0]?.id, '4', 'the fifth cover starts at F251');
  assert.ok(template.assetsAt(UP, scene).length > 1, 'the cover stays after the mouse-up sound');
  assert.equal(template.assetsAt(FULL_SCREEN - 1, scene)[0]?.id, '4', 'the fifth cover stays through F269');
  assert.ok(template.assetsAt(FULL_SCREEN - 1, scene).length > 1, 'the cover stays through F269');
  assert.deepEqual(template.assetsAt(FULL_SCREEN, scene).map(r => r.id), ['0'], 'the first full-screen shot opens at F270');
  assert.equal(template.assetsAt(288, scene)[0].id, '1', 'later cuts keep their beats');
  console.log(id, count, 'click synced');
}
