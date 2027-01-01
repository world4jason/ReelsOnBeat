import { watchRun } from './watchdog.mjs';
import { execFileSync } from 'node:child_process';
import { mkdirSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { startable } from './admission.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url));
let admission;

// Tickets belong to the process running the browser. SQLite in Git's common
// directory orders submissions across worktrees, including concurrent starts.
// `kind` is 'export' (one at a time), 'light' (shares the machine) or 'solo' (measures speed, so runs alone).
export function enterQueue(task, { kind = 'export', background = false } = {}) {
  return admission ??= waitForTurn(task, kind, background);
}

async function waitForTurn(task, kind, background) {
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    { cwd: root, encoding: 'utf8' }).trim();
  const dir = join(common, 'reelsonbeat');
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, 'verification.sqlite'));
  db.exec(`PRAGMA busy_timeout=10000;
    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT, pid INTEGER, task TEXT, root TEXT
    )`);
  // Older checkouts share this table and ignore the added columns.
  for (const column of ['kind TEXT', 'started INTEGER DEFAULT 0', 'background INTEGER DEFAULT 0', 'rotation INTEGER']) {
    try {
      db.exec(`ALTER TABLE tickets ADD COLUMN ${column}`);
    } catch (error) {
      if (!/duplicate column/.test(error.message)) throw error;
    }
  }
  db.exec('CREATE TABLE IF NOT EXISTS export_turns (root TEXT PRIMARY KEY, turn INTEGER)');
  const served = db.prepare(`INSERT OR REPLACE INTO export_turns(root, turn)
    SELECT ?, COALESCE(MAX(turn), 0) + 1 FROM export_turns`);
  const all = db.prepare(`SELECT tickets.*, COALESCE(turn, 0) AS served
    FROM tickets LEFT JOIN export_turns USING(root) ORDER BY id`);
  const start = db.prepare('UPDATE tickets SET started = 1 WHERE id = ?');
  const remove = db.prepare('DELETE FROM tickets WHERE id = ?');
  const next = db.prepare('INSERT INTO tickets(pid, task, root, kind, background, rotation) VALUES (?, ?, ?, ?, ?, ?)');
  const inherited = Number(process.env.ROB_VERIFICATION_TICKET);
  if (inherited && all.all().some(ticket => ticket.id === inherited && ticket.started)) {
    db.close();
    return;
  }
  // Version 2 marks tickets that understand concurrent 1080p samples.
  // Version 1 clients still see a normal export and a truthy rotation flag.
  const { lastInsertRowid: id } = next.run(process.pid, task, root, kind, Number(background), 2);
  const record = (event, code) => appendFileSync(join(dir, 'verification.jsonl'),
    JSON.stringify({ at: new Date().toISOString(), id, task, root, pid: process.pid, event, code }) + '\n');
  process.once('exit', code => {
    remove.run(id);
    db.close();
    record('exit', code);
  });
  record('queued');
  let waiting;
  for (;;) {
    for (const ticket of all.all()) {
      if (!alive(ticket.pid) && remove.run(ticket.id).changes) record('recovered', ticket.id);
    }
    // Choosing and claiming in one transaction keeps two waiting runs from taking the same slot.
    const parallelSamples = task === 'sample' && normalMemoryPressure();
    db.exec('BEGIN IMMEDIATE');
    const tickets = all.all();
    const mine = startable(tickets, { parallelSamples }).includes(Number(id));
    if (mine) {
      start.run(id);
      if (kind === 'export') served.run(root);
    }
    db.exec('COMMIT');
    if (mine) break;
    const running = tickets.filter((ticket, index) => ticket.started || (!ticket.kind && index === 0));
    const names = running.map(ticket => `${ticket.task} in ${ticket.root} (pid ${ticket.pid})`).join(', ');
    if (waiting !== names) {
      waiting = names;
      console.error('Waiting for', names || 'an earlier run');
    }
    await sleep(500);
  }
  process.env.ROB_VERIFICATION_TICKET = String(id);
  if (kind === 'light') process.env.ROB_VERIFICATION_DB = join(dir, 'verification.sqlite');
  record('running');
  watchRun(join(dir, 'verification.jsonl'), { id, task, root, pid: process.pid });
}

export function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
    return false;
  }
}

export function normalMemoryPressure() {
  if (process.platform !== 'darwin') return false;
  try {
    return execFileSync('/usr/sbin/sysctl', ['-n', 'kern.memorystatus_vm_pressure_level'], {
      encoding: 'utf8', timeout: 1000, stdio: ['ignore', 'pipe', 'ignore'],
    }).trim() === '1';
  } catch {
    return false;
  }
}
