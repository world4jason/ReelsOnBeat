import { appendFileSync } from 'node:fs';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

function duration(value, fallback) {
  const ms = Number(value);
  return Number.isSafeInteger(ms) && ms > 0 ? ms : fallback;
}

// Only the process which acquired the ticket starts a worker. No PID from
// another checkout is ever signalled, even if its ticket looks stale.
export function watchRun(log, ticket) {
  const stall = duration(process.env.ROB_VERIFICATION_STALL_MS, 10 * 60_000);
  const timeout = duration(process.env.ROB_VERIFICATION_TIMEOUT_MS,
    ticket.task === 'sample' ? 20 * 60_000 : 3 * 60 * 60_000);
  const worker = new Worker(new URL(import.meta.url), {
    execArgv: [], workerData: { log, ticket, stall, timeout },
  });
  worker.unref();
  const pulse = setInterval(() => worker.postMessage('heartbeat'), Math.min(5000, Math.max(1, stall / 4)));
  pulse.unref();

  // The list reporter emits progress after each test. Other tasks can be
  // silent during encoding, so only check their event loop and hard limit.
  if (ticket.task === 'playwright') {
    for (const stream of [process.stdout, process.stderr]) {
      const write = stream.write;
      stream.write = function (...args) {
        worker.postMessage('output');
        return write.apply(this, args);
      };
    }
  }
}

if (!isMainThread && workerData?.ticket) {
  const { log, ticket, stall, timeout } = workerData;
  const started = performance.now();
  let heartbeat = started;
  let output = started;
  parentPort.on('message', type => {
    heartbeat = performance.now();
    if (type === 'output') output = heartbeat;
  });
  const timer = setInterval(() => {
    const now = performance.now();
    let reason;
    if (now - started >= timeout) reason = 'run timeout';
    else if (now - heartbeat >= stall) reason = 'blocked event loop';
    else if (ticket.task === 'playwright' && now - output >= stall) reason = 'no Playwright output';
    else return;
    clearInterval(timer);
    // Write directly so even a blocked main thread leaves a diagnosis.
    try {
      appendFileSync(log, JSON.stringify({ at: new Date().toISOString(), ...ticket, event: 'watchdog', reason }) + '\n');
    } finally {
      process.kill(process.pid, 'SIGTERM');
      setTimeout(() => process.kill(process.pid, 'SIGKILL'), 15_000);
    }
  }, Math.min(5000, stall, timeout));
}
