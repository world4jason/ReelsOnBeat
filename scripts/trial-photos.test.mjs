import assert from 'node:assert/strict';
import { offered } from '../src/templates/registry.ts';
import { minimumMedia } from '../src/templates/media-requirements.ts';
import { trialPhotoIds } from '../src/ui/sample-photos.ts';

for (const { id } of offered) {
  const ids = trialPhotoIds(id);
  assert.equal(ids.length, minimumMedia(id), id);
  assert.equal(new Set(ids).size, ids.length, id);
}
console.log('Trial photos checked for', offered.length, 'templates');
