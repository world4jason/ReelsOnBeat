import assert from 'node:assert/strict';
import { editorTemplate } from '../src/templates/editor-template.ts';
import { template as cameraRoll } from '../src/templates/local/camera-roll.ts';
import { editorScene } from '../src/ui/editor-scene.ts';
import { initialState } from '../src/ui/editor-state.ts';
import { sampleScene } from '../src/ui/sample-photos.ts';

// The reference holds one centred line over every shot, with no other overlay text or bar.
const CAPTION = 'pov: you open my camera roll';
const base = sampleScene('camera-roll', 'zh-Hant');
const clip = { samples: 60, videoSeconds: 2 };

function overlaysAt(template, scene, frame) {
  const texts = [];
  let bars = 0;
  const state = { globalAlpha: 1 };
  const saved = [];
  const ctx = new Proxy(state, {
    get: (target, key) => key === 'fillText'
      ? (text, x, y) => texts.push({ text, x, y, alpha: target.globalAlpha })
      : key === 'roundRect' ? () => { bars++; }
        : key === 'save' ? () => { saved.push(target.globalAlpha); }
          : key === 'restore' ? () => { target.globalAlpha = saved.pop(); }
            : key === 'measureText' ? () => ({ width: 10 })
              : key in target ? target[key] : () => undefined,
  });
  template.draw(ctx, frame, scene, () => ({ width: 1080, height: 1920 }));
  return { texts, bars };
}

for (const [label, count, clips, adjustment, copy = {}] of [
  ['15 photos, reference length', 15, [], { lengthMode: 'original' }],
  ['28 photos, matched minute', 28, [], { lengthMode: 'minute' }],
  ['20 items with clips, matched minute', 20, [0, 7], { lengthMode: 'minute' }],
  // Drafts saved before this change may still carry the old title.
  ['old draft title', 15, [], { lengthMode: 'original' }, { title: 'Camera Roll', subtitle: 'Old' }],
]) {
  const input = {
    ...base, ...copy,
    photos: Array.from({ length: count }, (_, i) => ({
      ...base.photos[i % base.photos.length], id: String(i), ...(clips.includes(i) ? clip : {}),
    })),
    adjustment: { ...initialState.adjustments['camera-roll'], ...adjustment },
  };
  const scene = editorScene(input, input.adjustment);
  const template = editorTemplate(cameraRoll, scene);
  const total = template.frames(count);
  assert.ok(total > 0, label);
  for (let frame = 0; frame < total; frame++) {
    const { texts, bars } = overlaysAt(template, scene, frame);
    assert.equal(bars, 0, `${label}: no bar at frame ${frame}`);
    assert.deepEqual(texts, [{ text: CAPTION, x: 540, y: 960, alpha: 1 }], `${label}: frame ${frame}`);
  }
  console.log('ok', label, total);
}
