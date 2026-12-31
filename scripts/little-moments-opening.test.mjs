import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { templates } from '../src/templates/registry.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

const id = 'little-moments';
const sample = sampleScene(id, 'zh-Hant');
const starts = [3, 10, 17, 24, 32, 39, 46, 54];
for (const count of [26, 67]) {
  const photos = Array.from({ length: count }, (_, i) => ({ ...sample.photos[0], id: String(i + 1) }));
  const scene = editorScene({ ...sample, photos }, initialState.adjustments[id]);
  const template = editorTemplate(templates[id], scene);
  const at = frame => template.assetsAt(frame, scene).map(item => item.id);
  assert.equal(template.frames(count), count === 26 ? 593 : 1800);
  for (let frame = 0; frame < 119; frame++) {
    const visible = starts.filter(start => frame >= start);
    assert.deepEqual(at(frame), visible.map((_, i) => String(i + 1)), count + ' items, F' + frame);
  }
  assert.deepEqual(at(119), ['9']);
}
