import assert from 'node:assert/strict';
import { buildScene, initialState, reducer, toProject } from '../src/ui/editor-state.ts';
import { readVideoEdit } from '../src/templates/contract.ts';

const videoEdit = { startSeconds: 64.25, endSeconds: 72, extend: true };
assert.deepEqual(readVideoEdit(videoEdit), videoEdit);
assert.equal(readVideoEdit({ startSeconds: -1, endSeconds: 2, extend: false }), undefined);
assert.equal(readVideoEdit({ startSeconds: 2, endSeconds: 2, extend: false }), undefined);
assert.equal(readVideoEdit({ startSeconds: 0, endSeconds: 2, extend: 'yes' }), undefined);
assert.equal(readVideoEdit({ startSeconds: 0, endSeconds: 73, extend: false }, 72), undefined);

const asset = (id, extra = {}) => ({
  id,
  name: `${id}.mp4`,
  width: 1920,
  height: 1080,
  caption: id,
  thumb: `blob:${id}`,
  large: new Blob(['poster']),
  small: new Blob(['poster']),
  videoOriginal: new Blob(['source']),
  videoSamples: 2160,
  videoSeconds: 72,
  ...extra,
});
const video = asset('video');
const still = { ...asset('still'), videoOriginal: undefined, videoSamples: undefined, videoSeconds: undefined };
let state = { ...initialState, phase: 'edit', photos: [video, still] };
state = reducer(state, { type: 'videoEditSet', id: 'video', videoEdit });
assert.deepEqual(state.photos[0].videoEdit, videoEdit);
state = reducer(state, { type: 'reordered', from: 'video', to: 'still' });
assert.deepEqual(state.photos[1].videoEdit, videoEdit, 'the setting follows its asset id when reordered');

const scene = buildScene(state, 'zh-Hant');
assert.deepEqual(scene.photos[1].videoEdit, videoEdit);
const project = toProject(state, 'project', 'zh-Hant', 1);
assert.deepEqual(project.photos[1].videoEdit, videoEdit, 'local drafts and saved history include the setting');
const restored = reducer(initialState, { type: 'restored', project, photos: [...state.photos] });
assert.deepEqual(restored.photos[1].videoEdit, videoEdit, 'restoring a draft restores the source interval');

const legacyProject = { ...project, id: 'legacy', photos: project.photos.map(({ videoEdit: _edit, ...photo }) => photo) };
const legacy = reducer(initialState, { type: 'restored', project: legacyProject, photos: [video, still] });
assert.equal(legacy.photos[0].videoEdit, undefined, 'older drafts keep the default behavior');

const replacement = asset('replacement');
const replaced = reducer(state, {
  type: 'ingestFinished',
  failed: 0,
  truncated: 0,
  duplicates: 0,
  updates: new Map([[0, replacement]]),
});
assert.equal(replaced.photos[0].videoEdit, undefined, 'replacing a file clears its source interval');
console.log('Video edit state, ordering, replacement, scene and project persistence passed');
