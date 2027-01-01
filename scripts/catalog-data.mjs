import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

export const slugPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const choices = new Set(['original', '30', '45', '60']);
const styles = new Set(['quick', 'cinematic', 'collage']);
const themeTags = new Set(['travel', 'month', 'year', 'recap', 'today-vlog']);

export function readObject(file) {
  const value = JSON.parse(readFileSync(file, 'utf8'));
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error(`Invalid object: ${file}`);
  return value;
}

export function validateSlug(slug) {
  if (typeof slug !== 'string' || slug.length > 64 || !slugPattern.test(slug)) throw Error('Invalid template slug.');
  return slug;
}

export function validateName(name) {
  if (typeof name !== 'string' || !name.trim() || [...name.trim()].length > 40 || /[\p{Cc}\p{Cf}]/u.test(name)) throw Error('Invalid template name.');
  return name.trim();
}

function textFields(value, field) {
  if (!value || typeof value !== 'object' || Array.isArray(value) ||
      Object.keys(value).some(key => !['title', 'subtitle'].includes(key) || typeof value[key] !== 'string' ||
        /[\p{Cc}\p{Cf}]/u.test(value[key]) || [...value[key]].length > 180)) throw Error(`Invalid ${field}.`);
  return value;
}

export function discover(root) {
  const dir = path.join(root, 'src/templates/local');
  const legacy = readObject(path.join(dir, 'catalog.json'));
  const retired = readObject(path.join(dir, 'retired.json'));
  const idsSource = readFileSync(path.join(root, 'src/core/template-ids.ts'), 'utf8');
  const builtins = new Set([...idsSource.matchAll(/'([a-z][a-z0-9-]*)'/g)].map(match => match[1]));
  for (const [id, label] of Object.entries({ ...legacy, ...retired })) {
    validateSlug(id); validateName(label);
    if (Object.hasOwn(legacy, id) && Object.hasOwn(retired, id)) throw Error(`Duplicate template ID: ${id}`);
    if (builtins.has(id)) throw Error(`Reserved template ID: ${id}`);
    if (Object.hasOwn(legacy, id) && !existsSync(path.join(dir, `${id}.ts`))) throw Error(`Missing legacy template: ${id}`);
  }
  const result = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'generated') continue;
    const folder = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) throw Error(`Template folder is a symlink: ${entry.name}`);
    if (!entry.isDirectory()) continue;
    validateSlug(entry.name);
    const manifestFile = path.join(folder, 'manifest.json');
    const templateFile = path.join(folder, 'template.ts');
    if (!existsSync(manifestFile)) throw Error(`Missing manifest: ${entry.name}`);
    if (!existsSync(templateFile)) throw Error(`Missing template: ${entry.name}`);
    if (!lstatSync(manifestFile).isFile() || !lstatSync(templateFile).isFile()) throw Error(`Template files must be regular files: ${entry.name}`);
    const m = readObject(manifestFile);
    if (m.id !== entry.name || Object.hasOwn(legacy, m.id) || Object.hasOwn(retired, m.id) || builtins.has(m.id)) throw Error(`Duplicate or mismatched template ID: ${entry.name}`);
    validateName(m.name);
    if (!['portrait', 'landscape', 'square'].includes(m.orientation)) throw Error(`Invalid orientation: ${m.id}`);
    if (!Number.isSafeInteger(m.originalFrames) || m.originalFrames < 30) throw Error(`Invalid originalFrames: ${m.id}`);
    if (!Array.isArray(m.durations) || m.durations.length !== 4 || new Set(m.durations).size !== 4 || m.durations.some(v => !choices.has(v))) throw Error(`Invalid durations: ${m.id}`);
    if (m.music !== true && m.music !== false) throw Error(`Invalid music: ${m.id}`);
    if (!Number.isSafeInteger(m.sourceCount) || m.sourceCount < 6 || m.sourceCount > 187) throw Error(`Invalid sourceCount: ${m.id}`);
    if (!['none', 'partial', 'full'].includes(m.musicCoverage)) throw Error(`Invalid musicCoverage: ${m.id}`);
    if (!['fixed', 'extendable'].includes(m.durationPolicy)) throw Error(`Invalid durationPolicy: ${m.id}`);
    if (m.version !== 1) throw Error(`Invalid manifest version: ${m.id}`);
    if (m.style !== undefined && !styles.has(m.style)) throw Error(`Invalid style: ${m.id}`);
    if (m.themeTags !== undefined && (!Array.isArray(m.themeTags) ||
      m.themeTags.some(tag => !themeTags.has(tag)) || new Set(m.themeTags).size !== m.themeTags.length)) throw Error(`Invalid themeTags: ${m.id}`);
    if (m.fixedCount !== undefined && (!Number.isSafeInteger(m.fixedCount) || m.fixedCount < 6 || m.fixedCount > 187)) throw Error(`Invalid fixedCount: ${m.id}`);
    if (m.durationPolicy === 'fixed' && m.fixedCount !== m.sourceCount) throw Error(`Fixed duration requires fixedCount to equal sourceCount: ${m.id}`);
    if (m.durationPolicy === 'extendable' && (m.fixedCount !== undefined || m.musicCoverage !== 'full' || !m.music || m.originalFrames >= 60 * 30)) throw Error(`Extendable duration requires a short reference and a verified full soundtrack: ${m.id}`);
    textFields(m.copy ?? {}, 'copy'); textFields(m.editableCopy ?? {}, 'editableCopy');
    result.push(m);
  }
  return { legacy, retired, builtins, templates: result.sort((a, b) => a.id.localeCompare(b.id, 'en')) };
}
