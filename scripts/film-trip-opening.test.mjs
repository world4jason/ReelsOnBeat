import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { templates } from '../src/templates/registry.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

const id = 'film-trip';
const sample = sampleScene(id, 'zh-Hant');
const sceneWithCount = (count, lengthMode) => ({
  ...sample,
  photos: Array.from({ length: count }, (_, index) => ({ ...sample.photos[index % sample.photos.length], id: String(index + 1) })),
  adjustment: { speed: 100, option: 0, lengthMode },
});

const quickCuts = [[0, '1'], [4, '2'], [8, '3'], [12, '4'], [17, '5'], [21, '6'],
  [29, '7'], [33, '8'], [37, '9'], [41, '10'], [49, '11'], [53, '12'], [64, '13']];
for (const lengthMode of ['original', 'minute']) {
  const scene = sceneWithCount(35, lengthMode);
  const cut = editorTemplate(templates[id], scene);
  for (const [frame, expected] of quickCuts) {
    assert.equal(cut.assetsAt(frame, scene)[0]?.id, expected,
      `${lengthMode} frame ${frame} should show photo ${expected} at the authored flash cue`);
  }
  if (lengthMode === 'minute') {
    assert.equal(cut.assetsAt(162, scene)[0]?.id, '4',
      'the authored main sequence starts after the teaser with photo 4');
  }
}

function recordingContext() {
  const fills = [];
  const arcs = [];
  const ctx = {
    globalAlpha: 1,
    fillStyle: '#000',
    save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, drawImage() {},
    translate() {}, scale() {}, fillText() {}, stroke() {}, moveTo() {}, lineTo() {}, closePath() {},
    fill(rule) { fills.push({ rule, fillStyle: this.fillStyle, globalAlpha: this.globalAlpha }); },
    fillRect(x, y, width, height) { fills.push({ x, y, width, height, fillStyle: this.fillStyle, globalAlpha: this.globalAlpha }); },
    arc(x, y, radius) { arcs.push({ x, y, radius }); },
    measureText() { return { width: 1, actualBoundingBoxAscent: 1, actualBoundingBoxDescent: 0, actualBoundingBoxLeft: 0, actualBoundingBoxRight: 1 }; },
  };
  return { ctx, fills, arcs };
}

const stillScene = sceneWithCount(35, 'original');
const stillTemplate = templates[id];
const get = () => ({ width: 1, height: 1 });
const blackIntro = recordingContext();
stillTemplate.draw(blackIntro.ctx, 65, stillScene, get);
assert.ok(blackIntro.fills.some(fill => fill.fillStyle === '#000' && fill.globalAlpha === 1),
  'the opening black card should cover the selected photo');

for (const [frame, radius] of [[975, 450], [978, 270], [981, 90], [984, 0]]) {
  const closing = recordingContext();
  stillTemplate.draw(closing.ctx, frame, stillScene, get);
  assert.equal(closing.arcs.length, 1, `frame ${frame} should draw the closing iris`);
  assert.ok(Math.abs(closing.arcs[0].radius - radius) < 1, `frame ${frame} iris radius should be ${radius}`);
  assert.ok(closing.fills.some(fill => fill.rule === 'evenodd'), `frame ${frame} should mask the picture outside the iris`);
}

const minuteScene = sceneWithCount(35, 'minute');
const minuteCut = editorTemplate(templates[id], minuteScene);
for (const [frame, radius] of [[1785, 450], [1794, 450 * 5 / 14], [1799, 0]]) {
  const closing = recordingContext();
  minuteCut.draw(closing.ctx, frame, minuteScene, get);
  assert.equal(closing.arcs.length, 1, `minute output frame ${frame} should draw the closing iris`);
  assert.ok(Math.abs(closing.arcs[0].radius - radius) < 1,
    `minute output frame ${frame} iris radius should be ${radius}`);
  assert.ok(closing.fills.some(fill => fill.rule === 'evenodd'),
    `minute output frame ${frame} should mask the picture outside the iris`);
}

console.log('film-trip-opening ok', { quickCuts: quickCuts.length, originalIrisFrames: 4, minuteIrisFrames: 3 });
