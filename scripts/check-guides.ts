import { templateLimits } from '../src/ui/template-limits';
import { GET } from '../app/llms.txt/route';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { zhHant } from '../src/i18n/zh-Hant';
import { minimumMedia } from '../src/templates/media-requirements';
import { mediaCapacity } from '../src/templates/media-capacity';
import { hiddenTemplateIds } from '../src/templates/release-status';
import { offered } from '../src/templates/registry';
import { initialState } from '../src/ui/editor-state';
import { FEWEST_ITEMS } from '../src/core/timeline';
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
const agentRows = [...agent.matchAll(/^\| ([\w-]+) \| (\d+) \| (\d+) \|/gm)].map(([, id, min, max]) => `${id} ${min} ${max}`);
const editorLimits = offered.map(({ id }) => `${id} ${minimumMedia(id)} ${mediaCapacity(id, initialState.adjustments[id])}`);
assert.deepEqual(agentRows.sort(), editorLimits.sort(), 'public/agent.md must list the limits of every released template');

for (const file of ['README.md', 'public/agent.md']) {
  assert.match(read(file), new RegExp(`\\b${offered.length} (?:款模板|templates)`), `${file} must state the template count`);
}
assert.equal(Math.min(...templateLimits.map(({ min }) => min)), FEWEST_ITEMS, 'FEWEST_ITEMS must match the smallest template');
console.log(`Guides match ${offered.length} templates.`);

const guide = await GET().text();
const rows = [...guide.matchAll(/^\| [^|]+ \| ([a-z0-9-]+) \| (?:固定 )?(\d+)(?:–(\d+))? \|$/gm)]
  .map(([, id, min, max]) => `${id} ${min} ${max ?? min}`);
assert.deepEqual(rows.sort(), editorLimits.sort(), 'llms.txt must match all editor limits');

// Assistants find editing guides through the index, so every file must be listed and every link must open.
const guides = new URL('../public/guides/', import.meta.url);
const written = readdirSync(new URL('templates/', guides)).map(file => file.replace(/\.md$/, '')).sort();
const index = read('public/guides/index.md');
const listed = [...index.matchAll(/^\| ([\w-]+) \| \[[^\]]+\]\(templates\/([\w-]+)\.md\) \|/gm)].map(([, id, file]) => {
  assert.equal(id, file, 'guide file name must match the template ID');
  return id;
});
assert.deepEqual(listed.sort(), written, 'public/guides/index.md must list every template guide');
const releasedIds: string[] = offered.map(({ id }) => id);
for (const id of written) assert.ok(releasedIds.includes(id), 'editing guide for an unavailable template: ' + id);
for (const file of ['index.md', 'editing.md', ...written.map(id => `templates/${id}.md`)]) {
  const base = new URL(file, guides);
  for (const [, link] of readFileSync(base, 'utf8').matchAll(/\]\((?!https?:)([^)#]+)\)/g)) {
    assert.ok(existsSync(new URL(link!, base)), `${file} links to a missing file: ${link}`);
  }
}
