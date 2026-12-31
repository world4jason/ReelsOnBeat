import assert from 'node:assert/strict';
import { GET as getProjectSchema } from '../app/project-v1.schema.json/route.ts';
import { parseManifest, ProjectError, zipTemplateIds } from '../src/projects/format.ts';
import { offered, templates } from '../src/templates/registry.ts';
import { hiddenTemplateIds, isTemplateReleased } from '../src/templates/release-status.ts';
import { initialState, reducer } from '../src/ui/editor-state.ts';

const releasedIds = offered.map(({ id }) => id);
assert.deepEqual(zipTemplateIds, releasedIds);
assert.ok(isTemplateReleased(initialState.templateId), 'a new project starts with a released template');
const schemaText = JSON.stringify(await getProjectSchema().json());
for (const id of hiddenTemplateIds) {
  assert.ok(templates[id], `${id} stays registered for saved work`);
  assert.ok(initialState.adjustments[id], `${id} keeps its template defaults for saved work`);
  assert.equal(isTemplateReleased(id), false);
  assert.equal(releasedIds.includes(id), false);
  assert.equal(zipTemplateIds.includes(id), false);
  assert.equal(schemaText.includes(`"${id}"`), false, `${id} is absent from the new-project ZIP schema`);
  assert.throws(() => parseManifest({
    version: 1,
    template: id,
    media: Array.from({ length: 6 }, (_, index) => `media/${index}.jpg`),
  }), ProjectError);

  const project = {
    v: 1,
    id: `saved-${id}`,
    updatedAt: 1,
    locale: 'zh-Hant',
    templateId: id,
    title: null,
    subtitle: null,
    seed: 1,
    photos: [],
  };
  const restored = reducer(initialState, { type: 'restored', project, photos: [] });
  assert.equal(restored.templateId, id, `${id} saved work reopens`);
  assert.equal(templates[restored.templateId].id, id);
  assert.equal(reducer(restored, { type: 'templateSet', templateId: id }), restored,
    `${id} cannot be selected for new work`);

  const newImport = reducer({ ...initialState, templateId: id }, {
    type: 'ingestStarted', total: 30, seed: 2, progressive: true, templateId: id,
  });
  assert.ok(isTemplateReleased(newImport.templateId), `${id} is not chosen for a new import`);
}
console.log(`Hidden templates stay available to saved projects: ${hiddenTemplateIds.join(', ')}`);
