import { acquireExport } from './export-slot.mjs';

// ExportBar is mounted for the encoding phase only, including internal retries.
// The test must keep control while it is visible (cancel, reload, progress checks).
// A pre-update launcher still holds its original ticket for the whole run.
export async function runExport(page, action, onWait = () => () => {}) {
  if (!process.env.ROB_VERIFICATION_DB) return action();
  const controller = new AbortController();
  let release;
  const finish = () => {
    controller.abort();
    page.off('close', finish);
    page.off('crash', finish);
    release?.();
  };
  page.once('close', finish);
  page.once('crash', finish);
  try {
    const resume = onWait();
    try {
      if (page.isClosed()) controller.abort();
      release = await acquireExport(controller.signal);
    } finally {
      resume();
    }
    controller.signal.throwIfAborted();
    await action();
    // React commits the control in the confirmation click. An immediate
    // rejection (e.g. unsupported resolution) has no active control left.
    // Observe the document itself so cancellation releases immediately, even
    // if the next action is a retry. A reload destroys this execution context.
    void page.evaluate(() => new Promise(resolve => {
      const exporting = () => document.querySelector('[data-return="cancel-export"]');
      if (!exporting()) return resolve();
      const observer = new MutationObserver(() => {
        if (exporting()) return;
        observer.disconnect();
        resolve();
      });
      observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-return"] });
    })).then(finish, finish);
  } catch (error) {
    finish();
    throw error;
  }
}
