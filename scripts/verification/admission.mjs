// Two exports at once time out, so one runs at a time. Runs that only look at the editor share the machine with it.
const SLOTS = 3;

// Tickets from checkouts made before `kind` existed carry none. They start only at the head of the queue.
const legacy = ticket => !ticket.kind;

/** The ids of the live tickets that may start now, oldest first. */
export function startable(tickets) {
  const byId = tickets.toSorted((a, b) => a.id - b.id);
  const running = ticket => ticket.started || (legacy(ticket) && ticket === byId[0]);
  const active = byId.filter(running);
  if (active.some(ticket => ticket.kind === 'solo')) return [];
  // An old checkout waits for every lower id, so moving one back behind it would leave both waiting.
  const waiting = byId.filter(ticket => !running(ticket));
  const order = byId.some(legacy) ? waiting : waiting.toSorted((a, b) => a.background - b.background || a.id - b.id);
  // Old clients independently claim in FIFO order. Use their order until
  // all clients understand rotation. Never move work across a solo barrier.
  if (byId.every(ticket => ticket.rotation)) {
    const barrier = order.findIndex(ticket => ticket.kind === 'solo');
    const front = order.slice(0, barrier < 0 ? order.length : barrier);
    const exports = front.filter(ticket => ticket.kind === 'export')
      .sort((a, b) => a.background - b.background || a.served - b.served || a.id - b.id);
    let index = 0;
    for (const [i, ticket] of front.entries()) {
      if (ticket.kind === 'export') order[i] = exports[index++];
    }
  }
  const ready = byId[0] && legacy(byId[0]) ? [byId[0].id] : [];
  // One checkout has one test port and one local Workers database.
  const place = ticket => `${ticket.root}\n${ticket.task}`;
  const busy = new Set(active.map(place));
  let used = active.length;
  let exporting = active.some(ticket => ticket.kind !== 'light');
  for (const ticket of order) {
    if (ticket.kind === 'solo') {
      if (!used) ready.push(ticket.id);
      break;
    }
    if (used >= SLOTS) break;
    const light = ticket.kind === 'light';
    if ((!light && exporting) || busy.has(place(ticket))) continue;
    ready.push(ticket.id);
    busy.add(place(ticket));
    used += 1;
    exporting ||= !light;
  }
  return ready;
}
