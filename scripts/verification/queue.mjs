import { execFileSync } from 'node:child_process';
import { mkdirSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
let admission;

// Tickets belong to the process running the browser. SQLite in Git's common
// directory orders submissions across worktrees, including concurrent starts.
export function enterQueue(task) {
  return admission ??= waitForTurn(task);
}

async function waitForTurn(task) {
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'],
    { cwd: root, encoding: 'utf8' }).trim();
  const dir = join(common, 'reelsonbeat');
  mkdirSync(dir, { recursive: true });
  const db = new DatabaseSync(join(dir, 'verification.sqlite'));
  db.exec(`PRAGMA busy_timeout=10000;
    CREATE TABLE IF NOT EXISTS tickets (
      id INTEGER PRIMARY KEY AUTOINCREMENT, pid INTEGER, task TEXT, root TEXT
    )`);
  const first = db.prepare('SELECT * FROM tickets ORDER BY id LIMIT 1');
  const remove = db.prepare('DELETE FROM tickets WHERE id = ?');
  const next = db.prepare('INSERT INTO tickets(pid, task, root) VALUES (?, ?, ?)');
  const inherited = Number(process.env.ROB_VERIFICATION_TICKET);
  if (inherited && first.get()?.id === inherited) {
    db.close();
    return;
  }
  const { lastInsertRowid: id } = next.run(process.pid, task, root);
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
    const current = first.get();
    if (current.id === id) break;
    try {
      process.kill(current.pid, 0);
    } catch (error) {
      if (error.code !== 'ESRCH') throw error;
      if (remove.run(current.id).changes) record('recovered', current.id);
      continue;
    }
    if (waiting !== current.id) {
      waiting = current.id;
      console.error('Waiting for', current.task, 'in', current.root, '(pid', current.pid + ')');
    }
    await sleep(500);
  }
  process.env.ROB_VERIFICATION_TICKET = String(id);
  record('running');
}
