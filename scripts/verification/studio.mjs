import { assertStudioIdentity, studioUrl } from '../workspace/config.mjs';
import { enterQueue } from './queue.mjs';

// An explicit URL still allows verification of a production preview. Otherwise
// refuse to run against a different checkout listening on the configured port.
export async function verificationUrl(exportTask) {
  if (exportTask) await enterQueue(exportTask, { kind: 'light' });
  if (process.argv[2]) return process.argv[2];
  await assertStudioIdentity();
  return studioUrl() + '/zh-tw';
}
