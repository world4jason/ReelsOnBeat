import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { templates } from '../src/templates/registry.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

// Both video tracks start 46–47 ms after audio. Round to one frame at 30 fps.
for (const [id, counts, first] of [['cinema', [36, 97], 135], ['cinema-2026', [60, 94], 167]]) {
  const sample = sampleScene(id, 'zh-Hant');
  for (const count of counts) {
    const photos = Array.from({ length: count }, (_, i) => ({ ...sample.photos[0], id: String(i + 1) }));
    const scene = editorScene({ ...sample, photos }, initialState.adjustments[id]);
    const template = editorTemplate(templates[id], scene);
    const at = frame => template.assetsAt(frame, scene);
    for (let frame = 0; frame < first; frame++)
      assert.deepEqual(at(frame), [], id + ' early media at F' + frame);
    assert.equal(at(first)[0]?.id, '1');
    console.log(id, count, template.frames(count), first);
  }
}
