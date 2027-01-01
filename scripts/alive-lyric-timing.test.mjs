import assert from 'node:assert/strict';
import { CAPACITY_BY_VARIANT, MOTHER_SLOTS_BY_VARIANT, PORTRAIT, WIDE, makeTemplate } from '../src/templates/local/alive-lyric-core.ts';

const sceneOf = count => ({
  templateId: 'alive-lyric', title: '', subtitle: '', seed: 1, strings: { outro: '', months: [] }, fontStack: 'Arial',
  photos: Array.from({ length: count }, (_, i) => ({ id: String(i + 1), aspect: 1, caption: '', cutout: false })),
});
/** Draws on a stub canvas. Returns the words, and fails on media that was not requested. */
function wordsAt(template, scene, frame, fonts = []) {
  const words = [];
  const ctx = new Proxy({}, {
    get: (target, key) => key === 'fillText' ? text => { words.push(text); fonts.push([text, target.font]); }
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
  if (variant === 'ghost') {
    // Only TAKE ME is sung after the first chorus; the rest is instrumental.
    for (let f = 565; f < 1800; f++) {
      const sung = f >= 1290 && f < 1308 ? ['TAKE'] : f >= 1308 && f < 1328 ? ['ME'] : [];
      assert.deepEqual(wordsAt(template, scene, f), sung, `ghost F${f}`);
    }
    continue;
  }
  // The serif song runs 11 frames (one beat) behind the other two.
  const sung = variant === 'serif' ? 1203 : CHORUS;
  assert.ok(!wordsAt(template, scene, sung - 1).includes('TAKE'), `${variant} waits for the chorus`);
  assert.ok(wordsAt(template, scene, sung).includes('TAKE'), `${variant} starts the chorus on the vocal`);
  assert.ok(wordsAt(template, scene, 1799).includes('ALIVE'), `${variant} ends on ALIVE`);
}

// Serif lettering, frame by frame against the reference.
const serif = makeTemplate('alive-serif-wide', WIDE, 'serif');
const scene = sceneOf(MOTHER_SLOTS_BY_VARIANT.serif);
for (const [frame, expected] of [
  [30, ['TAKE']], [31, ['ME']], [53, ['ME']], [54, ['TO']], [126, ['THE']], [127, []], [128, ['MOON']],
  [164, ['MOON', 'Where', 'We']], [165, ['Where', 'We']], [200, ['Fall']], [201, ['Fall', 'In']],
  [230, ['Love']], [323, ['LOVE']], [324, ['Love']], [500, ['SO']], [502, []], [504, ['SO']], [514, []], [516, ['SO']],
  [156, ['MOON', 'Where']], [157, ['MOON', 'Where', 'We']], [528, ['SO']], [529, ['ALIVE']],
]) assert.deepEqual(wordsAt(serif, scene, frame), expected, `serif F${frame}`);

// The free design shares the v1 soundtrack, so each word follows that voice in both choruses.
const lyric = makeTemplate('alive-lyric', PORTRAIT, 'lyric');
const full = sceneOf(CAPACITY_BY_VARIANT.lyric);
for (const [frame, word] of [[0, 'TAKE'], [20, 'ME'], [42, 'TO'], [105, 'THE'], [115, 'MOON'], [157, 'BOTH'], [177, 'FELL'],
  [190, 'IN'], [199, 'LOVE'], [331, 'MY'], [338, "MIND'S"], [354, 'AWAKE'], [385, 'I'], [403, 'FEEL'], [444, 'SO'], [516, 'ALIVE']]) {
  for (const start of [0, CHORUS]) {
    const at = [-2, 2].map(offset => start + frame + offset);
    if (at[0] >= 0) assert.ok(!wordsAt(lyric, full, at[0]).includes(word), `lyric ${word} is not early`);
    assert.ok(wordsAt(lyric, full, at[1]).includes(word), `lyric ${word} is on time`);
  }
}
// Every verse word keeps its own lettering: none falls back to a blank frame.
for (const [beat, word] of [[57, 'ALIVE'], [60.5, 'CHASING'], [64, 'HIGHS'], [67, 'UNDER'], [68, 'an'], [68.5, 'influence'], [71, 'influence'], [76.5, 'influence'], [76.75, "I'M OUT"], [77.75, 'DAMN'],
  [83.25, 'RAVE'], [86.5, 'TONGUE'], [91.75, 'YOU TOOK'], [93, 'BREATH'], [95.25, 'AWAY'], [99.5, 'FELL'], [100.25, 'IN'], [100.75, 'LOVE'],
  [102.5, 'WHILE'], [104, 'HIGH'], [107.75, 'I LOST'], [109, 'MY SIGHT'], [111.75, 'FLASHING'], [114.25, 'LIGHTS']]) {
  assert.ok(wordsAt(lyric, full, Math.round(beat * 72 / 7) + 1).includes(word), `lyric verse shows ${word}`);
}

// The reproductions sing these lines later, after their reference has ended.
for (const [id, variant, shift, highs] of [['alive-condensed-wide', 'condensed', 0, 'HIGHS'], ['alive-serif-wide', 'serif', 1, 'Highs']]) {
  const template = makeTemplate(id, WIDE, variant), media = sceneOf(CAPACITY_BY_VARIANT[variant]);
  for (const [beat, word] of [[67, 'CHASING'], [68, highs], [71, 'UNDER'], [72, 'AN'], [72.5, 'INFLUENCE'], [75, 'INFLUENCE'], [80.75, "I'M OUT"], [81.75, 'DAMN'], [84.5, 'RAVE'], [86.5, 'TONGUE-TIED'], [104, 'HIGH']]) {
    const words = wordsAt(template, media, Math.round((beat + shift) * 72 / 7) + 1).map(text => text.toUpperCase());
    assert.ok(words.includes(word.toUpperCase()), `${variant} verse shows ${word}, not ${words}`);
  }
}

// The second serif chorus spells the sung words; the reference keeps its own.
{
  const long = sceneOf(CAPACITY_BY_VARIANT.serif);
  assert.ok(wordsAt(serif, long, 200).includes('Fall') && wordsAt(serif, long, 1385).includes('Fell'), 'serif Fall / Fell');
  assert.ok(wordsAt(serif, long, 1550).includes("Mind's"), "serif Mind's");
}

// Over LOVE, red and white take turns: each half beat changes exactly one of them.
for (const start of [199, CHORUS + 199]) {
  const looks = Array.from({ length: 24 }, (_, beat) => {
    const fonts = [];
    wordsAt(lyric, full, start + Math.round((beat + 0.5) * 36 / 7), fonts);
    // Drawn first means behind: red always stays under white.
    assert.deepEqual(fonts.map(([text]) => text), beat ? ['LOVE', 'love'] : ['LOVE']);
    return ['LOVE', 'love'].map(word => fonts.find(([text]) => text === word)?.[1].replace(/^.*px /, ''));
  });
  assert.ok(looks[0][0] && !looks[0][1], 'red LOVE appears alone');
  for (let beat = 1; beat < looks.length; beat++) {
    const changed = looks[beat].map((face, i) => face !== looks[beat - 1][i]);
    assert.deepEqual(changed, beat % 2 ? [false, true] : [true, false], `LOVE beat ${beat}`);
  }
}

// The small handwriting over TO and LOVE changes face every 4 frames.
for (const [id, layout, variant] of [['alive-lyric', PORTRAIT, 'lyric'], ['alive-condensed-wide', WIDE, 'condensed']]) {
  const template = makeTemplate(id, layout, variant);
  const faceAt = frame => {
    const fonts = [];
    wordsAt(template, sceneOf(CAPACITY_BY_VARIANT[variant]), frame, fonts);
    return fonts.find(([text]) => text === 'to')?.[1].replace(/^.*px /, '');
  };
  const faces = Array.from({ length: 8 }, (_, i) => faceAt(42 + i * 4));
  assert.ok(faces.every(Boolean), `${variant} shows the small to`);
  assert.equal(new Set(faces).size, 8, `${variant} rotates 8 handwriting faces`);
}
console.log('alive lyric timing passed');
