import { appendFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as sleep } from 'node:timers/promises';
import { startable } from './admission.mjs';
import { alive, normalMemoryPressure } from './queue.mjs';

// Workers inherit the wrapper's browser ticket. Upgrade it in place instead
// of asking for a fourth browser when three running tests all need to export.
export async function acquireExport(signal) {
  const file = process.env.ROB_VERIFICATION_DB;
  const id = Number(process.env.ROB_VERIFICATION_TICKET);
  signal.throwIfAborted();
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA busy_timeout=10000;
    CREATE TABLE IF NOT EXISTS export_requests (
      seq INTEGER PRIMARY KEY AUTOINCREMENT, ticket INTEGER, worker INTEGER, active INTEGER DEFAULT 0
    )`);
  const owner = db.prepare('SELECT * FROM tickets WHERE id=? AND started=1').get(id);
  if (!owner || owner.kind === 'solo') {
    db.close();
    throw Error('Missing verification browser ticket');
  }
  const seq = db.prepare('INSERT INTO export_requests(ticket,worker) VALUES (?,?)').run(id, process.pid).lastInsertRowid;
  const log = event => appendFileSync(join(dirname(file), 'verification.jsonl'), JSON.stringify({
    at: new Date().toISOString(), id, task: owner.task, root: owner.root, pid: process.pid, seq, event,
  }) + '\n');
  function transaction(fn) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
  const remove = db.prepare('DELETE FROM export_requests WHERE seq=? RETURNING ticket,active');
  const downgrade = db.prepare("UPDATE tickets SET kind='light' WHERE id=? AND kind='export'");
  function drop(request) {
    const row = remove.get(request);
    if (row?.active) downgrade.run(row.ticket);
    return row?.active;
  }
  let closed = false;
  function release() {
    if (closed) return;
    closed = true;
    process.off('exit', release);
    try {
      const active = transaction(() => drop(seq));
      log(active ? 'export-end' : 'export-cancel');
    } finally {
      db.close();
    }
  }
  process.once('exit', release);
  try {
    log('export-wait');
    let nextNotice = Date.now() + 30_000;
    for (;;) {
      signal.throwIfAborted();
      const parallelSamples = owner.task === 'sample' && normalMemoryPressure();
      const acquired = transaction(() => {
        // A Playwright worker can die while its parent continues the suite.
        // Only requests created here can downgrade a ticket. Legacy runs
        // without a request retain their whole-run reservation.
        const requests = db.prepare(`SELECT r.*, t.pid FROM export_requests r
          LEFT JOIN tickets t ON t.id=r.ticket ORDER BY r.seq`).all();
        for (const r of requests) {
          if (!r.pid || !alive(r.worker) || !alive(r.pid)) drop(r.seq);
        }
        const running = db.prepare(`SELECT t.*, COALESCE(e.turn,0) AS served
          FROM tickets t LEFT JOIN export_turns e USING(root) WHERE t.started=1`).all().filter(t => alive(t.pid));
        if (!running.some(t => t.id === id && t.pid === owner.pid)) {
          throw Error('Verification browser ticket ended while waiting for export');
        }
        // One pending request per browser, even with multiple test workers.
        // Already-admitted browsers must drain before any queued solo run.
        const waiting = db.prepare('SELECT ticket, MIN(seq) AS first FROM export_requests WHERE active=0 GROUP BY ticket').all();
        const first = new Map(waiting.map(r => [r.ticket, r.first]));
        if (first.get(id) !== seq) return false;
        const offset = Math.max(...running.map(t => t.id));
        const candidates = running.filter(t => t.kind !== 'light' || first.has(t.id))
          .map(t => t.kind !== 'light' ? t : { ...t, kind: 'export', started: 0, id: first.get(t.id) + offset });
        if (!startable(candidates, { parallelSamples }).includes(seq + offset)) return false;
        db.prepare("UPDATE tickets SET kind='export' WHERE id=?").run(id);
        db.prepare('UPDATE export_requests SET active=1 WHERE seq=?').run(seq);
        db.prepare(`INSERT OR REPLACE INTO export_turns(root,turn)
          SELECT ?, COALESCE(MAX(turn),0)+1 FROM export_turns`).run(owner.root);
        return true;
      });
      if (acquired) {
        log('export-start');
        return release;
      }
      if (Date.now() >= nextNotice) {
        console.error('Waiting for video export slot in', owner.root);
        nextNotice = Date.now() + 30_000;
      }
      await sleep(250, undefined, { signal });
    }
  } catch (error) {
    release();
    throw error;
  }
}
