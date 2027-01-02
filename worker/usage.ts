import { TEMPLATE_IDS } from '../src/core/template-ids';
import { USAGE_EVENTS } from '../src/core/usage-events';

const MAX_BYTES = 1024;
const events: ReadonlySet<unknown> = new Set(USAGE_EVENTS);
const templates: ReadonlySet<unknown> = new Set(TEMPLATE_IDS);

async function readUsage(request: Request): Promise<{ event: string; template: string } | undefined> {
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BYTES) return undefined;
  const text = await request.text();
  if (text.length > MAX_BYTES) return undefined;
  let value: unknown;
  try { value = JSON.parse(text); }
  catch { return undefined; }
  if (!value || typeof value !== 'object') return undefined;
  const { event, template } = value as Record<string, unknown>;
  return events.has(event) && templates.has(template) ? { event, template } as { event: string; template: string } : undefined;
}

/** Counts one template action and returns the response status. Stores nothing about the visitor. */
export async function recordUsage(request: Request, dataset?: AnalyticsEngineDataset): Promise<number> {
  if (request.headers.get('Origin') !== new URL(request.url).origin) return 403;
  if (request.headers.get('Content-Type')?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') return 415;
  const usage = await readUsage(request);
  if (!usage) return 400;
  dataset?.writeDataPoint({ indexes: [usage.template], blobs: [usage.event, usage.template], doubles: [1] });
  return 204;
}
