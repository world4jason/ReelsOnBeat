import assert from 'node:assert/strict';
import { template } from '../src/templates/local/year-in-motion.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

const sample = sampleScene('year-in-motion', 'zh-Hant');
const starts = [
  13, 18, 24, 28, 32, 37,
  70, 75, 80, 84, 87, 92,
  124, 129, 135, 139, 142, 147,
  180, 185, 191, 194, 198, 200, 202,
];
const photos = Array.from({ length: 35 }, (_, i) => ({
  ...sample.photos[0], id: String(i + 1), videoSeconds: 10, samples: 300,
}));
for (const title of ['2026', '2027']) {
  const scene = { ...sample, title, photos };
  for (let f = 0; f < 235; f++) {
    const requests = template.assetsAt(f, scene);
    assert.deepEqual(requests.map(r => [r.id, r.sample]), starts.filter(start => f >= start)
      .map((start, i) => [String(i + 1), f - start]), title + ' F' + f);
  }
  assert.equal(template.assetsAt(235, scene)[0].id, '1');
  assert.equal(template.assetsAt(235, scene)[0].sample, 0);
  assert.equal(template.assetsAt(659, scene)[0].id, '35');
  assert.equal(template.frames(35), 660);
}
