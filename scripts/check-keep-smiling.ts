import assert from 'node:assert/strict';
import { editorTemplate, photoCapacity } from '../src/templates/editor-template';
import { template } from '../src/templates/local/keep-smiling';
import { requiredMedia } from '../src/templates/media-requirements';
import { sampleScene } from '../src/ui/sample-photos';
import { initialState } from '../src/ui/editor-state';

const base = sampleScene('keep-smiling', 'zh-Hant');
for (const count of [7,8,9,12,18,23,24,25,30]) {
  const scene = { ...base, photos: Array.from({ length: count }, (_, i) => ({ ...base.photos[i % 12]!, id: String(i) })),
    adjustment: initialState.adjustments['keep-smiling']! };
  const tpl = editorTemplate(template, scene);
  assert.equal(requiredMedia(scene), 8);
  assert.equal(photoCapacity(template, scene), 24);
  assert.equal(tpl.frames(count), Math.min(1800, 661 + Math.round(Math.max(0, count - 8) * 9000 / 126)));
  const ids = new Set<string>();
  for (let f=0; f<tpl.frames(count); f++) for (const item of tpl.assetsAt(f,scene)) ids.add(item.id);
  assert.equal(ids.size, Math.min(count,24));
  assert.equal(ids.size, tpl.paced?.used);
  if (count === 8) {
    for (const [i, frame] of [0,171,242,311,381,450,519,591].entries())
      assert.equal(tpl.assetsAt(frame, scene)[0]?.id, String(i));
  }
}
