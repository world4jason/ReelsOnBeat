#!/usr/bin/env node
/** Project-local MCP bridge. Only named files in studio/inbox can enter video workflows. */
import { execFile, spawn } from 'node:child_process';
import { lstat, mkdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { MAX_PHOTOS, TIMELINE_LIMIT, mediaLimit } from '../src/core/timeline.ts';
import { discover } from './catalog-data.mjs';
import { McpServer } from './mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/server/mcp.js';
import { StdioServerTransport } from './mcp/node_modules/@modelcontextprotocol/sdk/dist/esm/server/stdio.js';
import { z } from './mcp/node_modules/zod/index.js';
import { assertStudioIdentity, workspaceConfig } from './workspace/config.mjs';

const runFile = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const inbox = path.join(root, 'studio', 'inbox');
const slugSchema = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/).max(64);
const fileSchema = z.string().min(1).max(255);
const lengthSchema = z.enum(['original', '30', '45', '60', 'follow']);
const names = {
  cinema: '2026 RECAP NETFLIX', calling: '2027 is calling',
  nest: '相片堆疊', pairs: '雙人回憶', pile: '相片拼貼',
  rollover: '翻頁', sticker: '貼紙', portal: '穿越', mosaic: '馬賽克',
};
const reservedIds = new Set([...Object.keys(names), 'timeline', 'flash', 'polaroid', 'film', 'grid', 'months']);
const videoExtensions = new Set(['.mp4', '.mov', '.m4v', '.webm']);
const mediaExtensions = new Set([...videoExtensions, '.jpg', '.jpeg', '.png', '.webp', '.heic', '.heif']);

// Trust boundary: MCP arguments are untrusted. Scripts and private references are protected;
// only a real, regular file directly inside the project's inbox may be read as source media.
async function inboxFile(name, extensions = mediaExtensions) {
  const hasControl = [...name].some((character) => {
    const code = character.codePointAt(0);
    return code <= 31 || code === 127;
  });
  if (path.basename(name) !== name || name === '.' || name === '..' || name.includes('..') ||
      /[\\/]/u.test(name) || hasControl || Buffer.byteLength(name) > 255) {
    throw Error('Choose a filename directly inside studio/inbox.');
  }
  if (!extensions.has(path.extname(name).toLowerCase())) throw Error('Unsupported media extension.');
  const folder = await lstat(inbox);
  if (!folder.isDirectory() || folder.isSymbolicLink() || await realpath(inbox) !== inbox) {
    throw Error('studio/inbox must be a real project directory.');
  }
  const candidate = path.join(inbox, name);
  const file = await lstat(candidate);
  if (!file.isFile() || file.isSymbolicLink() || await realpath(candidate) !== candidate) {
    throw Error('Media must be a regular file directly inside studio/inbox.');
  }
  return candidate;
}

async function localCatalog() {
  const { legacy, templates } = discover(root);
  return { ...legacy, ...Object.fromEntries(templates.map(item => [item.id, item.name])) };
}

async function templateList() {
  const local = await localCatalog();
  return [...Object.entries(names).map(([slug, label]) => ({ slug, label, source: 'built-in' })),
    ...Object.entries(local).filter(([slug]) => slugSchema.safeParse(slug).success)
      .map(([slug, entry]) => ({ slug, label: typeof entry === 'string' ? entry : entry?.name ?? slug, source: 'local' }))];
}

async function assertNewSlug(slug) {
  if (reservedIds.has(slug) || Object.hasOwn(discover(root).retired, slug) || (await templateList()).some((item) => item.slug === slug)) {
    throw Error('Template slug already exists.');
  }
  try {
    await lstat(path.join(root, 'studio/references', slug));
    throw Error('Reference slug already exists.');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

async function runScript(script, args, timeout = 600_000) {
  const result = await runFile(process.execPath, [path.join(root, 'scripts', script), ...args], {
    cwd: root, timeout, maxBuffer: 2 * 1024 * 1024, windowsHide: true,
  });
  return (result.stdout + '\n' + result.stderr).trim().slice(-12_000);
}

async function ensureStudioServer() {
  const { studioPort } = workspaceConfig();
  try {
    await assertStudioIdentity(studioPort);
    return;
  } catch (error) {
    if (!['ECONNREFUSED', 'ECONNRESET'].includes(error.cause?.code)) throw error;
  }
  const child = spawn(process.execPath, [path.join(root, 'scripts/workspace/dev.mjs')], {
    cwd: root, env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
    stdio: 'ignore', detached: true,
  });
  child.unref();
  for (let attempt = 0; attempt < 60; attempt++) {
    await new Promise((resolve) => setTimeout(resolve, 1000));
    try { await assertStudioIdentity(studioPort); return; }
    catch (error) {
      if (error.message.includes('different workspace')) throw error;
    }
  }
  throw Error(`ReelsOnBeat did not start on 127.0.0.1:${studioPort}.`);
}

function tool(server, name, config, action) {
  server.registerTool(name, config, async (args) => {
    try {
      const value = await action(args);
      return { content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] };
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: error.message.slice(0, 2000) }] };
    }
  });
}

await mkdir(inbox, { recursive: true });
// Slug, length, the media array and its files, with room for the schema to report one file too many.
const server = new McpServer({ name: 'reelsonbeat', version: '1.0.0' }, { maxToolInputElements: MAX_PHOTOS + 10 });

tool(server, 'list_templates', { title: 'List ReelsOnBeat templates', description: 'Show selectable templates and labels.' },
  async () => await templateList());

tool(server, 'analyze_reference', {
  title: 'Analyze inbox reference video',
  description: 'Create a private scene analysis for a video already placed in studio/inbox. Does not add a template.',
  inputSchema: { file: fileSchema, slug: slugSchema },
}, async ({ file, slug }) => {
  const source = await inboxFile(file, videoExtensions);
  await assertNewSlug(slug);
  return await runScript('analyze.mjs', [source, slug]);
});

tool(server, 'add_template', {
  title: 'Add draft template from inbox video',
  description: 'Analyze a video in studio/inbox and register a new editable local draft template.',
  inputSchema: { file: fileSchema, slug: slugSchema, displayName: z.string().trim().min(1).max(40) },
}, async ({ file, slug, displayName }) => {
  const source = await inboxFile(file, videoExtensions);
  await assertNewSlug(slug);
  return await runScript('add.mjs', [source, slug, displayName], 900_000);
});

tool(server, 'render_template', {
  title: 'Render ReelsOnBeat template',
  description: `Export a template at original, 30, 45, 60, or photo-count-following length with built-in samples or 6–${TIMELINE_LIMIT} named studio/inbox media files (alive-ghost: up to ${MAX_PHOTOS}).`,
  inputSchema: { slug: slugSchema, length: lengthSchema, media: z.array(fileSchema).min(6).max(MAX_PHOTOS).optional() },
}, async ({ slug, length, media }) => {
  if (!(await templateList()).some((item) => item.slug === slug)) throw Error('Template is not selectable.');
  if (media && media.length > mediaLimit(slug)) throw Error(`${slug} takes 6 to ${mediaLimit(slug)} media files.`);
  const inputs = media ? await Promise.all(media.map((name) => inboxFile(name))) : [];
  await ensureStudioServer();
  return await runScript('sample.mjs', [slug, length, ...inputs], 360_000);
});

tool(server, 'package_for_edits', {
  title: 'Package built-in template for Edits',
  description: 'Create a local Edits handoff for one of the two video reference templates.',
  inputSchema: { slug: z.enum(['cinema', 'calling']) },
}, async ({ slug }) => await runScript('edits.mjs', [slug], 120_000));

await server.connect(new StdioServerTransport());
