import type { UsageEvent } from '../core/usage-events';
import type { TemplateId } from '../templates/contract';

const opened = new Set<TemplateId>();

/** Sends only the event and the template. Off unless the build sets NEXT_PUBLIC_USAGE_STATS=1. */
export function countUsage(event: UsageEvent, template: TemplateId) {
  if (process.env.NEXT_PUBLIC_USAGE_STATS !== '1') return;
  if (event === 'open') {
    // Switching back and forth counts once per page load.
    if (opened.has(template)) return;
    opened.add(template);
  }
  void fetch('/api/usage', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event, template }),
    keepalive: true,
  }).catch((error: unknown) => console.warn('Usage count not sent', error));
}
