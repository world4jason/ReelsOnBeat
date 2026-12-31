import { expect, test } from '@playwright/test';
import { makeMany, pickPhotos } from './fixtures/photos';
import { openMobileEditor, startExport } from './helpers/export';
import { waitForDraft } from './helpers/draft';

test('shows a finished video before history finishes and keeps a newer draft', async ({ page }) => {
  await page.addInitScript(() => {
    type TestWindow = Window & {
      __historyCommitHeld?: boolean;
      __historyCommitReleased?: boolean;
      __draftCheckedAfterHistory?: boolean;
      __draftCheckCompleted?: boolean;
      __draftDeleteAttempted?: boolean;
      __releaseHistoryCommit?: () => void;
    };
    const testWindow = window as TestWindow;
    const nativeTransaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: Parameters<typeof nativeTransaction>) {
      const transaction = nativeTransaction.apply(this, args);
      let hasVideoHistory = false;
      let checksCurrentDraft = false;
      const openStore = transaction.objectStore.bind(transaction);
      const held = new Proxy(transaction, {
        get(target, key) {
          if (key === 'objectStore') return (name: string) => {
            const store = openStore(name);
            return new Proxy(store, {
              get(object, method) {
                if (method === 'put' && name === 'projects') return (project: unknown, ...rest: unknown[]) => {
                  const value = project as { id?: string; draft?: boolean } | null;
                  if (value && value.id !== '__recap_studio_local_draft__' && value.draft !== true) hasVideoHistory = true;
                  return (object.put as (...args: unknown[]) => IDBRequest).apply(object, [project, ...rest]);
                };
                if (method === 'get' && name === 'projects') return (key: IDBValidKey, ...rest: unknown[]) => {
                  if (testWindow.__historyCommitReleased && key === '__recap_studio_local_draft__') {
                    checksCurrentDraft = true;
                    testWindow.__draftCheckedAfterHistory = true;
                  }
                  return (object.get as (...args: unknown[]) => IDBRequest).apply(object, [key, ...rest]);
                };
                if (method === 'delete' && name === 'projects') return (key: IDBValidKey, ...rest: unknown[]) => {
                  if (testWindow.__historyCommitReleased && key === '__recap_studio_local_draft__') testWindow.__draftDeleteAttempted = true;
                  return (object.delete as (...args: unknown[]) => IDBRequest).apply(object, [key, ...rest]);
                };
                const value = Reflect.get(object, method, object);
                return typeof value === 'function' ? value.bind(object) : value;
              },
            });
          };
          const value = Reflect.get(target, key, target);
          return typeof value === 'function' ? value.bind(target) : value;
        },
        set(target, key, value) {
          if (key === 'oncomplete' && hasVideoHistory) {
            target.oncomplete = (event) => {
              testWindow.__historyCommitHeld = true;
              testWindow.__releaseHistoryCommit = () => {
                testWindow.__historyCommitReleased = true;
                target.oncomplete = null;
                (value as ((this: IDBTransaction, event: Event) => void) | null)?.call(target, event);
              };
            };
            return true;
          }
          if (key === 'oncomplete' && checksCurrentDraft) {
            target.oncomplete = (event) => {
              (value as ((this: IDBTransaction, event: Event) => void) | null)?.call(target, event);
              testWindow.__draftCheckCompleted = true;
            };
            return true;
          }
          Reflect.set(target, key, value, target);
          return true;
        },
      });
      return held;
    } as typeof IDBDatabase.prototype.transaction;
  });

  await openMobileEditor(page);
  await startExport(page, 720);
  await expect(page.getByRole('heading', { name: '影片做好了' })).toBeVisible({ timeout: 90_000 });
  await expect.poll(() => page.evaluate(() => (window as Window & { __historyCommitHeld?: boolean }).__historyCommitHeld)).toBe(true);
  await expect(page.getByRole('button', { name: '取消', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: '做新的' }).click();
  await pickPhotos(page, await makeMany(page, 7));
  await waitForDraft(page, 7);
  await page.evaluate(() => (window as Window & { __releaseHistoryCommit?: () => void }).__releaseHistoryCommit?.());
  await expect.poll(() => page.evaluate(() => (window as Window & { __draftCheckedAfterHistory?: boolean }).__draftCheckedAfterHistory)).toBe(true);
  await expect.poll(() => page.evaluate(() => (window as Window & { __draftCheckCompleted?: boolean }).__draftCheckCompleted)).toBe(true);
  await page.waitForTimeout(50);
  await expect.poll(() => page.evaluate(() => (window as Window & { __draftDeleteAttempted?: boolean }).__draftDeleteAttempted ?? false)).toBe(false);

  await page.reload();
  await expect(page.getByTestId('photo-tile')).toHaveCount(7);
});
