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
    // Closing the settings sheet is animated. Arm the observer before
    // clicking: absence of the progress bar alone never means "finished".
    const watcher = await page.evaluateHandle(() => {
      const previousAlert = document.querySelector('[role="alertdialog"]');
      let started = false;
      let observer;
      const done = new Promise(resolve => {
        observer = new MutationObserver(() => {
          if (document.querySelector('[data-return="cancel-export"]')) {
            started = true;
            return;
          }
          // Unsupported quality can show an error without mounting progress.
          const alert = document.querySelector('[role="alertdialog"]');
          if (started || (alert && alert !== previousAlert) || document.querySelector('a[download][href^="blob:"]')) {
            observer.disconnect();
            resolve();
          }
        });
        observer.observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-return'] });
      });
      return { done, stop: () => observer.disconnect() };
    });
    try {
      await action();
    } catch (error) {
      await watcher.evaluate(state => state.stop()).catch(() => {});
      await watcher.dispose();
      throw error;
    }
    // Navigation rejects the promise when the document is destroyed.
    void watcher.evaluate(state => state.done).then(finish, finish).finally(() => watcher.dispose());
  } catch (error) {
    finish();
    throw error;
  }
}
