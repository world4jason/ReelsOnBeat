// Refresh public tables after a release change. Retain only editorial notes
// for hidden templates so restoring a template never restores stale limits.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { templateLimits } from '../src/ui/template-limits';
import { templates } from '../src/templates/registry';
import { templateName } from '../src/ui/template-names';
import { zhHant } from '../src/i18n/zh-Hant';
import type { TemplateId } from '../src/templates/contract';

const read = (file: string) => readFileSync(file, 'utf8');
const usage = read('docs/usage.zh-TW.md');
const agent = read('public/agent.md');
const notesPath = 'docs/unreleased-notes.json';
type Notes = { zh: string; en: string; controls?: string };
const notes: Record<string, Notes> = existsSync(notesPath) ? JSON.parse(read(notesPath)) : {};
const name = (id: TemplateId) => templateName('zh-Hant', zhHant, id);
const timing = /^\| ([^|]+) \| \d+ \| \d+ \| (.+) \|$/gm;
const controls = /^\| ([\w-]+) \| (?:yes|no) \| .+ \|$/gm;
const zh = new Map([...usage.matchAll(timing)].map(m => [m[1], m[2]]));
const effects = new Map([...agent.matchAll(controls)].map(m => [m[1], m[0]]));
for (const [, id, en] of agent.matchAll(timing)) {
  if (!id || !en || !Object.hasOwn(templates, id)) continue;
  notes[id] = { en, zh: zh.get(name(id as TemplateId)) ?? '依格位，建議 5–10 秒', controls: effects.get(id) };
}
const count = templateLimits.length;
if (!count) throw Error('Keep at least one template available.');
const rows = (locale: 'en' | 'zh') => {
  const limits = [...templateLimits];
  if (locale === 'zh') limits.sort((a,b) => a.min - b.min || a.max - b.max);
  return limits.map(({ id, min, max }) => {
    const fallback = locale === 'zh' ? '請看編輯器提示' : 'Check timing in the editor';
    return `| ${locale === 'zh' ? name(id) : id} | ${min} | ${max} | ${notes[id]?.[locale] ?? fallback} |`;
  }).join('\n');
};
function table(text: string, pattern: RegExp, replacement: string) {
  if (pattern === controls && text.includes('<!-- no released template has controls -->')) {
    return text.replace('<!-- no released template has controls -->', replacement);
  }
  const matches = [...text.matchAll(pattern)];
  const first = matches[0], last = matches.at(-1);
  if (!first || !last) throw Error('Missing guide table');
  return text.slice(0, first.index) + replacement + text.slice(last.index + last[0].length);
}
const options = templateLimits.map(({ id }) => notes[id]?.controls).filter(Boolean).join('\n')
  || '<!-- no released template has controls -->';
const zip = table(agent, timing, rows('en')).replace(/All \d+ templates/g, `All ${count} templates`);
const released = new Set<string>(templateLimits.map(({ id }) => id));
const hidden = Object.fromEntries(Object.entries(notes).filter(([id]) => !released.has(id)));
const example = zip.match(/[`]{3}json\n([\s\S]*?)\n[`]{3}/)?.[1];
let instructions = table(zip, controls, options);
if (example && !released.has(JSON.parse(example).template)) {
  const first = [...templateLimits].sort((a,b) => a.min - b.min)[0]!;
  const media = Array.from({ length: first.min }, (_, i) => `media/${String(i + 1).padStart(2, '0')}.jpg`);
  instructions = instructions.replace(example, JSON.stringify({ version: 1, template: first.id, media }, null, 2));
}
writeFileSync(notesPath, JSON.stringify(hidden, null, 2) + '\n');
writeFileSync('docs/usage.zh-TW.md', table(usage, timing, rows('zh')));
writeFileSync('public/agent.md', instructions);
writeFileSync('README.md', read('README.md').replace(/選擇 \d+ 款模板/, `選擇 ${count} 款模板`));
