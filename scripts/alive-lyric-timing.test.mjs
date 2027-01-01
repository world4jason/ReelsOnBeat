import assert from 'node:assert/strict';
import { CAPACITY_BY_VARIANT, MOTHER_SLOTS_BY_VARIANT, PORTRAIT, WIDE, makeTemplate } from '../src/templates/local/alive-lyric-core.ts';

const sceneOf = count => ({
  templateId: 'alive-lyric', title: '', subtitle: '', seed: 1, strings: { outro: '', months: [] }, fontStack: 'Arial',
  photos: Array.from({ length: count }, (_, i) => ({ id: String(i + 1), aspect: 1, caption: '', cutout: false })),
});
/** Draws on a stub canvas. Returns the words, and fails on media that was not requested. */
function wordsAt(template, scene, frame) {
  const words = [];
  const ctx = new Proxy({}, {
    get: (target, key) => key === 'fillText' ? text => words.push(text)
      : key === 'measureText' ? text => ({ width: text.length * 10 })
      : key in target ? target[key] : () => undefined,
    set: (target, key, value) => { target[key] = value; return true; },
  });
  const requested = new Set(template.assetsAt(frame, scene).map(asset => asset.id));
  template.draw(ctx, frame, scene, id => {
    assert.ok(requested.has(id), `F${frame} draws unrequested media ${id}`);
    return { width: 100, height: 100 };
  });
  return words;
}

// The soundtrack sings the second chorus at beat 116 of 175 BPM.
const CHORUS = 1193;
const layouts = { condensed: WIDE, ghost: PORTRAIT, serif: WIDE, lyric: PORTRAIT };
for (const [variant, layout] of Object.entries(layouts)) {
  const template = makeTemplate('alive-lyric', layout, variant);
  const mother = MOTHER_SLOTS_BY_VARIANT[variant], capacity = CAPACITY_BY_VARIANT[variant];
  assert.equal(template.frames(capacity), 1800, `${variant} fills the minute`);
  const scene = sceneOf(capacity), used = new Set();
  for (let f = 0; f < 1800; f++) {
    wordsAt(template, scene, f);
    template.assetsAt(f, scene).forEach(asset => used.add(asset.id));
  }
  assert.equal(used.size, capacity, `${variant} uses every item`);
  assert.deepEqual(template.assetsAt(1799, scene).map(a => a.id), [String(capacity)], `${variant} ends on the last item`);
  for (const count of [1, mother, mother + 1]) {
    const short = sceneOf(count);
    for (let f = 0; f < template.frames(count); f++) wordsAt(template, short, f);
  }
  if (variant === 'ghost') continue;
  assert.ok(!wordsAt(template, scene, CHORUS - 1).includes('TAKE'), `${variant} waits for the chorus`);
  assert.ok(wordsAt(template, scene, CHORUS).includes('TAKE'), `${variant} starts the chorus on the vocal`);
  assert.ok(wordsAt(template, scene, 1799).includes('ALIVE'), `${variant} ends on ALIVE`);
}

// Serif lettering, frame by frame against the reference.
const serif = makeTemplate('alive-serif-wide', WIDE, 'serif');
const scene = sceneOf(MOTHER_SLOTS_BY_VARIANT.serif);
for (const [frame, expected] of [
  [30, ['TAKE']], [31, ['ME']], [53, ['ME']], [54, ['TO']], [126, ['THE']], [127, []], [128, ['MOON']],
  [164, ['MOON', 'Where', 'We']], [165, ['Where', 'We']], [200, ['Fall']], [201, ['Fall', 'In']],
  [230, ['Love']], [323, ['LOVE']], [324, ['Love']], [500, ['SO']], [502, []], [504, ['SO']], [514, []], [516, ['SO']],
  [529, ['SO']], [530, ['ALIVE']],
]) assert.deepEqual(wordsAt(serif, scene, frame), expected, `serif F${frame}`);
console.log('alive lyric timing passed');
