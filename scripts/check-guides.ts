import { templateLimits } from '../src/ui/template-limits';
import { GET } from '../app/llms.txt/route';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { zhHant } from '../src/i18n/zh-Hant';
import { effects, parseManifest, ProjectError, zipTemplateIds } from '../src/projects/format';
import { minimumMedia } from '../src/templates/media-requirements';
import { mediaCapacity } from '../src/templates/media-capacity';
import { hiddenTemplateIds } from '../src/templates/release-status';
import { offered } from '../src/templates/registry';
import { initialState } from '../src/ui/editor-state';
import { templateName } from '../src/ui/template-names';

const read = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

const usage = read('docs/usage.zh-TW.md');
const documented = [...usage.matchAll(/^\| ([^|]+) \| (\d+) \| (\d+) \|/gm)].map(([, name, min, max]) => `${name} ${min} ${max}`);
const actual = templateLimits.map(({ id, min, max }) => `${templateName('zh-Hant', zhHant, id)} ${min} ${max}`);
assert.deepEqual(documented.sort(), actual.sort(), 'docs/usage.zh-TW.md must list every template and its limits');

const agent = read('public/agent.md');
const suggestions = agent.slice(agent.indexOf('| Mood |'), agent.indexOf('Adapt these ideas'));
assert.ok(suggestions.includes('| Mood |'), 'assistant guide should list template suggestions');
for (const id of hiddenTemplateIds) {
  assert.ok(!suggestions.includes(id), 'assistant guide recommends a hidden template: ' + id);
}
const zipRows = [...agent.matchAll(/^\| ([\w-]+) \| (\d+) \| (\d+) \|/gm)].map(([, id, min, max]) => `${id} ${min} ${max}`);
assert.deepEqual([...zipTemplateIds].sort(), offered.map(({ id }) => id).sort(), 'ZIP imports must cover the public gallery');
const zipLimits = offered.map(({ id }) => `${id} ${minimumMedia(id)} ${mediaCapacity(id, initialState.adjustments[id])}`);
assert.deepEqual(zipRows.sort(), zipLimits.sort(), 'public/agent.md must list the limits of every ZIP template');

// Every offered ID is valid. Unsupported controls on non-adjustable templates
// must fail before a project is accepted or its media is decoded.
const media = Array.from({ length: 6 }, (_, index) => `media/${index}.jpg`);
for (const id of zipTemplateIds) {
  const raw = { version: 1, template: id, media };
  assert.equal(parseManifest(raw).templateId, id);
  if (Object.hasOwn(effects, id)) continue;
  for (const invalid of [
    { effects: { photoSize: 90 } }, { preset: 'soft' }, { shuffle: true }, { speed: 125 },
  ]) assert.throws(() => parseManifest({ ...raw, ...invalid }), ProjectError);
}
for (const id of ['timeline', 'flash', 'not-a-template', ...hiddenTemplateIds]) {
  assert.throws(() => parseManifest({ version: 1, template: id, media }), ProjectError);
}

// The editor no longer exposes the old effect sliders. Keep checking the
// documented v1 controls as well as the IDs accepted by the import screen.
const controls = [
  ['portal', { effects: { drift: 'still', photoSize: 90 } }, 90, 1],
  ['rollover', { effects: { shade: 'off', yearSize: 130 } }, 130, 1],
  ['mosaic', { effects: { sweep: 'mirror' }, shuffle: true }, undefined, 2],
] as const;
for (const [template, settings, amount, option] of controls) {
  if (!zipTemplateIds.includes(template)) {
    assert.throws(() => parseManifest({ version: 1, template, media, ...settings }), ProjectError);
    continue;
  }
  const { adjustment } = parseManifest({ version: 1, template, media, ...settings });
  assert.equal(adjustment.option, option);
  if (amount !== undefined) assert.equal(adjustment.amount, amount);
}

const effectRows = [...agent.matchAll(/^\| ([\w-]+) \| (?:yes|no) \|/gm)].map(([, id]) => id);
assert.deepEqual(effectRows.sort(), zipTemplateIds.filter(id => Object.hasOwn(effects, id)).sort(),
  'The agent effects table must only list released templates');
const example = agent.match(/```json\n([\s\S]*?)\n```/)?.[1];
assert.ok(example, 'public/agent.md needs a project.json example');
const project = parseManifest(JSON.parse(example));
assert.ok(project.media.length >= minimumMedia(project.templateId), 'the example must have enough media to export');

for (const file of ['README.md', 'public/agent.md']) {
  assert.match(read(file), new RegExp(`\\b${offered.length} (?:款模板|templates)`), `${file} must state the template count`);
}
console.log(`Guides match ${offered.length} templates and ${zipLimits.length} ZIP templates.`);

const guide = await GET().text();
const rows = [...guide.matchAll(/^\| [^|]+ \| ([a-z0-9-]+) \| (?:固定 )?(\d+)(?:–(\d+))? \|$/gm)]
  .map(([, id, min, max]) => `${id} ${min} ${max ?? min}`);
assert.deepEqual(rows.sort(), zipLimits.sort(), 'llms.txt must match all editor limits');
