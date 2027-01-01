import assert from 'node:assert/strict';
import { MAX_PHOTOS, TIMELINE_LIMIT, mediaLimit } from '../src/core/timeline.ts';
import { editorTemplate, videoEditInfo } from '../src/templates/editor-template.ts';
import { minimumMedia } from '../src/templates/media-requirements.ts';
import { templates } from '../src/templates/registry.ts';
import { CAPACITY_BY_VARIANT, MOTHER_FRAMES_BY_VARIANT, MOTHER_SLOTS_BY_VARIANT } from '../src/templates/local/alive-lyric-core.ts';
import { mediaCapacity } from '../src/templates/media-capacity.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

const DESIGNS = {
  'alive-condensed-wide': 'condensed', 'alive-ghost': 'ghost', 'alive-serif-wide': 'serif', 'alive-lyric': 'lyric',
};
const LIMITS = { condensed: [10, 39], ghost: [60, 206], serif: [37, 92], lyric: [28, 75] };

function cutOf(id, count, edit = () => ({})) {
  const sample = sampleScene(id, 'zh-Hant');
  const photos = Array.from({ length: count }, (_, i) => ({ ...sample.photos[0], id: String(i + 1), ...edit(i + 1) }));
  const scene = editorScene({ ...sample, photos }, initialState.adjustments[id]);
  return { scene, template: editorTemplate(templates[id], scene) };
}
/** Everything a frame draws: the media it reads and every canvas call. */
function drawn({ scene, template }, frame, calls) {
  const media = [];
  const ctx = new Proxy({}, {
    get: (target, key) => key === 'measureText' ? text => ({ width: text.length * 10 })
      : key in target ? target[key] : (...args) => { calls?.push([key, ...args]); },
    set: (target, key, value) => { calls?.push(['set', key, value]); target[key] = value; return true; },
  });
  template.draw(ctx, frame, scene, (id, tier, sample) => {
    media.push([id, sample]);
    return { width: 1080, height: 1920, id };
  });
  return media;
}
const unique = media => [...new Map(media.map(([id, sample]) => [id, sample]))].sort();

for (const [id, variant] of Object.entries(DESIGNS)) {
  const [min, max] = LIMITS[variant];
  assert.deepEqual([MOTHER_SLOTS_BY_VARIANT[variant], CAPACITY_BY_VARIANT[variant]], [min, max], `${id} limits`);
  assert.equal(minimumMedia(id), min, `${id} minimum`);
  assert.equal(mediaCapacity(id), max, `${id} limit offered in the editor`);

  // Every count: what a frame requests is what it draws, and the items show
  // up in order with none skipped.
  let previous = 0;
  for (let count = min; count <= max; count++) {
    const cut = cutOf(id, count);
    const total = cut.template.frames(count);
    assert.ok(total >= previous && total <= 1800, `${id} ${count} length`);
    previous = total;
    const order = [];
    for (let f = 0; f < total; f++) {
      const media = unique(drawn(cut, f));
      const requested = unique(cut.template.assetsAt(f, cut.scene).map(asset => [asset.id, asset.sample]));
      assert.deepEqual(requested, media, `${id} ${count} F${f} requests what it draws`);
      for (const [key] of drawn(cut, f)) if (!order.includes(key)) order.push(key);
    }
    assert.deepEqual([...order].sort((a, b) => a - b), Array.from({ length: count }, (_, i) => String(i + 1)), `${id} ${count} shows every item`);
    assert.deepEqual(order, [...order].sort((a, b) => a - b), `${id} ${count} keeps the order`);
  }
  assert.equal(previous, 1800, `${id} fills the minute`);

  // The longest cut starts with the whole reference, drawn the same way.
  if (variant !== 'lyric') {
    const original = cutOf(id, min);
    const end = MOTHER_FRAMES_BY_VARIANT[variant];
    assert.equal(original.template.frames(min), end);
    for (const count of [min + 1, max]) {
      const long = cutOf(id, count);
      for (let f = 0; f < end; f++) {
        const [a, b] = [[], []];
        drawn(original, f, a);
        drawn(long, f, b);
        assert.deepEqual(b, a, `${id} ${count} F${f} matches the reference length`);
      }
      assert.notDeepEqual(unique(drawn(long, end + 20)), unique(drawn(long, end - 20)), `${id} ${count} goes on after the reference`);
    }
  }
}

// Words follow the song: every longer cut shows, at each frame, the words the
// full minute shows there, and ends on a cut of that minute.
// The free design also signs its shortest cut with the project title.
const words = (cut, frame) => {
  const calls = [];
  drawn(cut, frame, calls);
  return calls.filter(([name]) => name === 'fillText' || name === 'strokeText').map(([, text]) => text)
    .filter(text => text !== cut.scene.title.trim().toUpperCase());
};
for (const [id, variant] of Object.entries(DESIGNS)) {
  const [min, max] = LIMITS[variant];
  const full = cutOf(id, max);
  const fullWords = Array.from({ length: 1800 }, (_, f) => words(full, f));
  for (let count = min; count < max; count++) {
    const cut = cutOf(id, count);
    const total = cut.template.frames(count);
    for (let f = 0; f < total; f++) assert.deepEqual(words(cut, f), fullWords[f], `${id} ${count} F${f} words`);
    if (count > min && total < 1800) assert.notEqual(full.template.assetsAt(total, full.scene)[0]?.id, full.template.assetsAt(total - 1, full.scene)[0]?.id, `${id} ${count} ends on a cut`);
  }
}

// Ghost: ALIVE and the black after it show no photo and take no number.
{
  const cut = cutOf('alive-ghost', 206);
  for (let f = 505; f < 565; f++) assert.deepEqual(cut.template.assetsAt(f, cut.scene), [], `ghost F${f} is black`);
  assert.deepEqual([504, 565].map(f => cut.template.assetsAt(f, cut.scene)[0].id), ['60', '61']);
}

// A clip starts at its chosen in point on the frame its tile enters, plays at
// its own speed, holds its last frame, and starts over in its later shot.
const COLLAGES = { 'alive-condensed-wide': [42, 771, 1235], 'alive-serif-wide': [31, 782, 1224], 'alive-lyric': [42, 730, 1235] };
const CLIPS = [
  [{ samples: 120, videoSeconds: 4 }, 0, 120],
  [{ samples: 120, videoSeconds: 4, videoEdit: { startSeconds: 1, endSeconds: 3 } }, 30, 90],
  [{ samples: 120, videoSeconds: 4, videoEdit: { startSeconds: 1, endSeconds: 1.2 } }, 30, 36],
  [{ samples: 900, videoSeconds: 30, videoEdit: { startSeconds: 10, endSeconds: 30 } }, 300, 900],
];
for (const [id, starts] of Object.entries(COLLAGES)) {
  const count = CAPACITY_BY_VARIANT[DESIGNS[id]];
  const still = cutOf(id, count);
  for (const at of starts) {
    const main = drawn(still, at + 1)[0][0];
    const tiles = Array.from({ length: 8 }, (_, i) => String(Number(main) + i + 1)).filter(key => Number(key) <= count);
    assert.ok(tiles.length >= 6, `${id} F${at} has its tiles`);
    for (const key of tiles) {
      for (const [clip, first, last] of CLIPS) {
        const cut = cutOf(id, count, item => (String(item) === key ? clip : {}));
        const shown = [];
        for (let f = at; f < 1800; f++) {
          const found = drawn(cut, f).find(([media]) => media === key);
          if (found) shown.push([f, found[1]]);
          else if (shown.length) break;
        }
        const from = shown[0][0];
        for (const [f, sample] of shown) assert.equal(sample, Math.min(last - 1, first + f - from), `${id} #${key} F${f}`);
      }
      const info = cutOf(id, count, item => (String(item) === key ? CLIPS[0][0] : {}));
      let longest = 0, run = 0;
      for (let f = 0; f < 1800; f++) {
        run = drawn(info, f).some(([media]) => media === key) ? run + 1 : 0;
        longest = Math.max(longest, run);
      }
      assert.equal(Math.round(videoEditInfo(info.scene, key).slotSeconds * 30), longest, `${id} #${key} time shown in the editor`);
    }
  }
}

// Short of eight more items, a collage still shows eight different ones, each
// from its own in point.
for (const [id, starts] of Object.entries(COLLAGES)) {
  for (let count = LIMITS[DESIGNS[id]][0]; count <= LIMITS[DESIGNS[id]][1]; count++) {
    const edited = cutOf(id, count, () => CLIPS[1][0]);
    const total = edited.template.frames(count);
    for (const at of starts) {
      const first = new Map();
      for (let f = at; f < Math.min(total, at + 55); f++) {
        const media = drawn(edited, f);
        if (f === at && media.length === 1 && !drawn(edited, Math.min(total - 1, at + 30))[1]) break;
        assert.equal(new Set(media.map(([key]) => key)).size, media.length, `${id} ${count} F${f} repeats no item`);
        for (const [key, sample] of media.slice(1)) if (!first.has(key)) first.set(key, [f, sample]);
      }
      for (const [key, [f, sample]] of first) assert.equal(sample, 30, `${id} ${count} #${key} starts at its in point, F${f}`);
    }
  }
}

assert.equal(MAX_PHOTOS, Math.max(...Object.values(CAPACITY_BY_VARIANT)), 'the site limit is the largest template');
for (const id of Object.keys(templates)) {
  if (id !== 'alive-ghost') assert.ok(mediaCapacity(id) <= TIMELINE_LIMIT, `${id} keeps its own limit`);
  assert.equal(mediaLimit(id), id === 'alive-ghost' ? MAX_PHOTOS : TIMELINE_LIMIT, `${id} import limit`);
}
console.log('alive lyric media passed');
