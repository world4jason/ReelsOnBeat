import assert from 'node:assert/strict';
import { initialState, reducer } from '../src/ui/editor-state.ts';

const sample = { id: 'sample-photo', small: new Blob(), original: new Blob(), thumb: 'sample-thumb', caption: '' };
const own = { id: 'own-photo', small: new Blob(), original: new Blob(), thumb: 'own-thumb', caption: '' };
const trial = {
  ...initialState,
  phase: 'edit',
  templateId: 'cinema',
  title: 'My title',
  subtitle: 'My subtitle',
  samplePreview: true,
  photos: [sample],
};

let state = reducer(trial, { type: 'ingestStarted', total: 1, seed: 22, locale: 'en', trialReplacement: true });
state = reducer(state, { type: 'photosRead', done: 1, photos: [own] });
state = reducer(state, { type: 'ingestFinished', failed: 0, truncated: 0, duplicates: 0 });
assert.deepEqual(state.photos.map(photo => photo.id), ['own-photo'], 'real media replaces the built-in trial set');
assert.equal(state.samplePreview, false, 'the editor exits sample mode after real media is read');
assert.equal(state.templateId, 'cinema', 'the selected template remains selected');
assert.equal(state.title, 'My title', 'the edited title remains in place');
assert.equal(state.subtitle, 'My subtitle', 'the edited subtitle remains in place');

state = reducer(trial, { type: 'ingestStarted', total: 1, seed: 23, locale: 'en', trialReplacement: true });
state = reducer(state, { type: 'photosRead', done: 1, photos: [own] });
state = reducer(state, { type: 'ingestCancelled' });
assert.deepEqual(state.photos.map(photo => photo.id), ['sample-photo'], 'cancelled replacement keeps the trial media');
assert.equal(state.samplePreview, true, 'cancelled replacement stays in sample mode');
assert.equal(state.templateId, 'cinema', 'cancelled replacement keeps the selected template');
assert.equal(state.title, 'My title', 'cancelled replacement keeps the edited title');

state = reducer(trial, { type: 'ingestStarted', total: 1, seed: 24, locale: 'en' });
state = reducer(state, { type: 'photosRead', done: 1, photos: [own] });
state = reducer(state, { type: 'ingestFinished', failed: 0, truncated: 0, duplicates: 0 });
assert.deepEqual(state.photos.map(photo => photo.id), ['sample-photo', 'own-photo'], 'regular add keeps its appended user media');
assert.equal(state.samplePreview, false, 'manual imports remain eligible for draft storage');
assert.equal(state.templateId, 'cinema', 'regular add preserves the chosen template');
assert.equal(state.title, 'My title', 'regular add preserves the edited title');

console.log('trial media transition passed');
