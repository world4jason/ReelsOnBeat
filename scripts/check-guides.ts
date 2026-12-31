import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { zhHant } from '../src/i18n/zh-Hant';
import { effects, parseManifest } from '../src/projects/format';
import { minimumMedia } from '../src/templates/media-requirements';
import { mediaCapacity } from '../src/templates/media-capacity';
import { offered } from '../src/templates/registry';
import { initialState } from '../src/ui/editor-state';
import { templateName } from '../src/ui/template-names';

const read = (file: string) => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

const usage = read('docs/usage.zh-TW.md');
const documented = [...usage.matchAll(/^\| ([^|]+) \| (\d+) \|/gm)].map(([, name, count]) => `${name} ${count}`);
const actual = offered.map(({ id }) => `${templateName('zh-Hant', zhHant, id)} ${minimumMedia(id)}`);
assert.deepEqual(documented.sort(), actual.sort(), 'docs/usage.zh-TW.md must list every template and its minimum');

const agent = read('public/agent.md');
const zipRows = [...agent.matchAll(/^\| (\w+) \| (\d+) \| (\d+) \|/gm)].map(([, id, min, max]) => `${id} ${min} ${max}`);
const zipLimits = (Object.keys(effects) as (keyof typeof effects)[])
  .map(id => `${id} ${minimumMedia(id)} ${mediaCapacity(id, initialState.adjustments[id])}`);
assert.deepEqual(zipRows.sort(), zipLimits.sort(), 'public/agent.md must list the limits of every ZIP template');

const example = agent.match(/```json\n([\s\S]*?)\n```/)?.[1];
assert.ok(example, 'public/agent.md needs a project.json example');
const project = parseManifest(JSON.parse(example));
assert.ok(project.media.length >= minimumMedia(project.templateId), 'the example must have enough media to export');

for (const file of ['README.md', 'public/agent.md', 'public/llms.txt']) {
  assert.match(read(file), new RegExp(`\\b${offered.length} (?:款模板|templates)`), `${file} must state the template count`);
}
console.log(`Guides match ${offered.length} templates and ${zipLimits.length} ZIP templates.`);
