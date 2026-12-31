import assert from 'node:assert/strict';
import { template } from '../src/templates/local/retro-play.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

const scene = sampleScene('retro-play', 'zh-Hant');
assert.equal(template.frames(scene.photos.length), 1337);

// The opening red N is assembled without project media. The first four items
// enter only when the profile picker appears at frame 120.
for (const frame of [0, 1, 9, 10, 35, 69, 70, 119]) {
  assert.deepEqual(template.assetsAt(frame, scene), [], `unexpected media request at frame ${frame}`);
}
assert.deepEqual(template.assetsAt(120, scene).map(({ id }) => id), scene.photos.slice(0, 4).map(({ id }) => id));

console.log('Retro Play N opening and profile media requests passed.');
