import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { acquireExport } from './export-slot.mjs';

// Only exercise an isolated database. The parent tickets stay alive throughout.
const directory = mkdtempSync(join(tmpdir(), 'verification-slots-'));
const file = join(directory, 'verification.sqlite');
process.env.ROB_VERIFICATION_DB = file;
const db = new DatabaseSync(file);
db.exec(`CREATE TABLE tickets(id INTEGER PRIMARY KEY, pid INTEGER, task TEXT, root TEXT,
  kind TEXT, started INTEGER, background INTEGER, rotation INTEGER);
  CREATE TABLE export_turns(root TEXT PRIMARY KEY, turn INTEGER);`);
const insert = db.prepare('INSERT INTO tickets VALUES (?, ?, ?, ?, ?, 1, 0, 2)');
const kind = id => db.prepare('SELECT kind FROM tickets WHERE id=?').get(id).kind;
function request(id, controller = new AbortController()) {
  process.env.ROB_VERIFICATION_TICKET = String(id);
  return acquireExport(controller.signal);
}
const deadline = setTimeout(() => { throw Error('Export slot deadlock'); }, 12000);
try {
  for (const id of [1, 2, 3]) insert.run(id, process.pid, 'playwright', '/workspace/' + id, 'light');
  const first = await request(1);
  assert.equal(kind(1), 'export');
  const second = request(2);
  await sleep(100);
  assert.equal(kind(2), 'light');
  first();
  first();
  const done = await second;
  assert.equal(kind(1), 'light');
  assert.equal(kind(2), 'export');
  const controller = new AbortController();
  const pending = request(3, controller);
  controller.abort();
  await assert.rejects(pending);
  done();
  const again = await request(1);
  again();
  assert.deepEqual([1, 2, 3].map(kind), ['light', 'light', 'light']);
  // A pre-update process owns its export until it exits.
  db.exec("UPDATE tickets SET kind='export' WHERE id=3");
  const deferred = request(1);
  await sleep(100);
  assert.equal(kind(1), 'light');
  db.exec('DELETE FROM tickets WHERE id=3');
  (await deferred)();
  assert.equal(kind(1), 'light');
  // Parallel workers inherit the same parent id. A second worker cannot
  // mistake a peer's active reservation for its own, or release it early.
  const primary = await request(1);
  let entered = false;
  const sibling = request(1).then(release => { entered = true; return release; });
  await sleep(100);
  assert.equal(entered, false);
  primary();
  const releaseSibling = await sibling;
  primary();
  assert.equal(kind(1), 'export');
  releaseSibling();
  // The wrapper can survive a crashed worker. Reclaim only its request.
  db.exec("UPDATE tickets SET kind='export' WHERE id=1");
  db.exec('INSERT INTO export_requests(ticket,worker,active) VALUES(1,2147483647,1)');
  (await request(2))();
  assert.equal(kind(1), 'light');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM export_requests').get().n, 0);
  console.log('export slot lifecycle ok');
} finally {
  clearTimeout(deadline);
  db.close();
  rmSync(directory, { recursive: true, force: true });
}
