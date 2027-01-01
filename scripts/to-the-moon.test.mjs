import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { ALL_CAPTIONS } from '../src/templates/local/to-the-moon/captions.ts';
import { beatFrame, planFor, repriseFrame } from '../src/templates/local/to-the-moon/storyboard.ts';
import { mediaCapacity } from '../src/templates/media-capacity.ts';
import { minimumMedia } from '../src/templates/media-requirements.ts';
import { templates } from '../src/templates/registry.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

const id = 'to-the-moon';
const adjustment = initialState.adjustments[id];
function cut(count, videos = []) {
  const sample = sampleScene(id, 'zh-Hant');
  const scene = editorScene({
    ...sample,
    photos: Array.from({ length: count }, (_, i) => ({
      ...sample.photos[0], id: String(i + 1), ...(videos.includes(i + 1) ? { samples: 120, videoSeconds: 4 } : {}),
    })),
  }, adjustment);
  const template = editorTemplate(templates[id], scene);
  return { frames: template.frames(count), at: frame => template.assetsAt(frame, scene)[0], template };
}

// Cuts measured on the reference: first frame, then the clip shown there.
const reference = [
  [0, 1], [20, 2], [43, 3], [48, 4], [53, 5], [57, 6], [63, 7], [79, 8], [81, 9], [83, 10], [85, 7], [87, 11],
  [89, 1], [91, 12], [95, 13], [97, 14], [137, 15], [173, 10], [212, 7], [217, 16], [222, 9], [227, 17],
  [232, 18], [238, 19], [245, 20], [253, 21], [259, 22], [265, 23], [287, 4], [308, 11], [334, 8], [355, 13],
  [394, 24], [412, 14], [416, 22], [420, 25], [424, 14], [429, 26], [436, 18], [454, 27], [470, 28],
];
assert.equal(minimumMedia(id), 28);
const native = cut(28);
assert.equal(native.frames, 513);
reference.forEach(([frame, clip], i) => {
  assert.equal(native.at(frame).id, String(clip), `reference frame ${frame}`);
  assert.equal(native.at((reference[i + 1]?.[0] ?? 513) - 1).id, String(clip), `end of the shot from ${frame}`);
});

const partial = cut(10);
assert.equal(partial.frames, 87, 'ten photos stop before the eleventh clip');

const capacity = mediaCapacity(id, adjustment);
assert.equal(cut(capacity).frames, 1800, 'a full cut lasts exactly one minute');
assert.equal(cut(capacity + 20).frames, 1800);

let previous = native.frames;
for (let count = 29; count <= capacity; count++) {
  const { frames } = cut(count);
  const { shots } = planFor(count);
  assert.ok(frames > previous && frames <= 1800, `${count} photos must lengthen the cut, got ${frames}`);
  previous = frames;
  let end = 0, highest = -1;
  shots.forEach((shot, i) => {
    assert.equal(shot.start, end, `${count} photos: no gap before ${shot.start}`);
    assert.ok(shot.end > shot.start);
    assert.ok(shot.photo <= highest + 1, `${count} photos: photo order at ${shot.start}`);
    if (i) assert.notEqual(shot.photo, shots[i - 1].photo, `${count} photos: ${shot.start} repeats the last shot`);
    highest = Math.max(highest, shot.photo);
    end = shot.end;
  });
  assert.equal(end, frames);
  assert.equal(highest, count - 1, 'every photo is used');
  if (count > 29) assert.deepEqual(shots.slice(0, planFor(count - 1).shots.length - 1),
    planFor(count - 1).shots.slice(0, -1), `${count} photos leave earlier cuts alone`);
}

// After the reference, cuts sit on half beats of the song until the hook returns with the reference's own cuts.
const full = planFor(capacity).shots;
const halfBeats = new Set(Array.from({ length: 400 }, (_, i) => beatFrame(i / 2)));
const bridge = full.filter(shot => shot.start > 470 && shot.start < 1270);
assert.ok(bridge.length > 40);
for (const shot of bridge) assert.ok(halfBeats.has(shot.start), `${shot.start} is off the beat`);
for (const [frame] of reference.filter(([frame]) => frame < 436))
  assert.ok(full.some(shot => shot.start === repriseFrame(frame)), `the returning hook misses the cut at ${frame}`);

// Clips run at their own speed, and start over each time they return, as in every template.
const clip = cut(28, [7]);
assert.equal(clip.at(63).sample, 0);
assert.equal(clip.at(78).sample, 15);
assert.equal(clip.at(85).sample, 0);
assert.equal(clip.at(212).sample, 0);

// The sung verse between the reference and the returning hook has words too, with no caption cut short by the next.
const verse = ALL_CAPTIONS.filter(caption => caption.from >= 470 && caption.from < 1270);
assert.equal(verse[0].text, 'Alive');
assert.equal(verse.at(-1).to, 1270);
verse.forEach((caption, i) => {
  assert.ok(caption.to - caption.from >= 9, `${caption.text} at ${caption.from} is too short to read`);
  if (i) assert.ok(caption.from >= verse[i - 1].to && caption.from - verse[i - 1].to <= 32, `gap or overlap before ${caption.text} at ${caption.from}`);
});
// The returning hook reuses the original typography and movement up to the closing card.
const hook = ALL_CAPTIONS.filter(caption => caption.from < 470);
const faces = new Set(hook.map(caption => caption.face));
assert.equal(verse.length, 40, 'the complete bridge includes all lyric cues');
for (const cue of verse) assert.ok(faces.has(cue.face), `unexpected lyric style at ${cue.from}`);
const cardStart = full.at(-1).start;
const reprise = hook.map(cue => ({
  ...cue, from: repriseFrame(cue.from), to: repriseFrame(cue.to - 1) + 1,
})).filter(cue => cue.from < cardStart);
assert.deepEqual(ALL_CAPTIONS.filter(cue => cue.from >= 1270 && cue.from < cardStart), reprise);
for (const original of full.filter(shot => shot.start < 436)) {
  const repeated = full.find(shot => shot.start === repriseFrame(original.start));
  for (const key of ['motion', 'track', 'leak']) {
    assert.equal(repeated[key], original[key], `returning hook ${key} at ${repeated.start}`);
  }
}
console.log(`to-the-moon: 28–${capacity} photos, 17.1–60 s, cuts on the beat.`);
