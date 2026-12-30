/** Real stdio MCP regression: source media cannot escape the project inbox. */
import assert from 'node:assert/strict';
import { symlink, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const project = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const server = path.join(project, 'scripts/studio-mcp.mjs');
const client = new Client({ name: 'reelsonbeat-security-smoke', version: '1.0.0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [server], cwd: project }));
try {
  assert.equal(client.getServerVersion()?.name, 'reelsonbeat');
  const names = (await client.listTools()).tools.map((item) => item.name);
  assert(names.includes('analyze_reference'));
  assert(names.includes('render_template'));
  const listed = await client.callTool({ name: 'list_templates', arguments: {} });
  assert.equal(listed.isError, undefined);
  assert(JSON.parse(listed.content[0].text).some((item) => item.slug === 'cinema'));

  const traversal = await client.callTool({ name: 'analyze_reference', arguments: { file: '../package.json', slug: 'security-smoke' } });
  assert.equal(traversal.isError, true, 'relative traversal must be rejected');
  const absolute = await client.callTool({ name: 'analyze_reference', arguments: { file: path.join(project, 'package.json'), slug: 'security-smoke' } });
  assert.equal(absolute.isError, true, 'absolute paths must be rejected');

  const linkName = `security-smoke-${process.pid}.mp4`;
  const link = path.join(project, 'studio/inbox', linkName);
  await symlink(path.join(project, 'package.json'), link);
  try {
    const escaped = await client.callTool({ name: 'analyze_reference', arguments: { file: linkName, slug: 'security-smoke' } });
    assert.equal(escaped.isError, true, 'a symlink to a file outside inbox must be rejected');
  } finally {
    await unlink(link);
  }
  console.log('MCP initialize, tools/list, list_templates and inbox boundary: OK');
} finally {
  await client.close();
}
