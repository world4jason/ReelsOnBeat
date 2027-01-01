import { test, type Page } from '@playwright/test';
import { runExport } from '../../scripts/verification/export-lease.mjs';

export async function withExport(page: Page, action: () => Promise<unknown>) {
  const info = test.info();
  return runExport(page, action, () => {
    const timeout = info.timeout;
    const started = performance.now();
    info.setTimeout(0);
    let resumed = false;
    return () => {
      if (resumed) return;
      resumed = true;
      if (timeout > 0) info.setTimeout(timeout + performance.now() - started);
    };
  });
}
