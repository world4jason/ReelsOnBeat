import { expect, test, type Page } from '@playwright/test';
import { makeMany, pickPhotos } from './fixtures/photos';
import { openMobileEditor, startExport } from './helpers/export';
import { waitForDraft } from './helpers/draft';

async function holdHistoryCommit(page: Page) {
  await page.addInitScript(() => {
    type TestWindow = Window & {
      __historyCommitHeld?: boolean;
      __releaseHistoryCommit?: () => void;
    };
    const testWindow = window as TestWindow;
    const nativeTransaction = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: Parameters<typeof nativeTransaction>) {
      const transaction = nativeTransaction.apply(this, args);
      let hasVideoHistory = false;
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
                target.oncomplete = null;
                (value as ((this: IDBTransaction, event: Event) => void) | null)?.call(target, event);
              };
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
}

async function localDraftPhotoCount(page: Page): Promise<number | null> {
  return page.evaluate(() => new Promise<number | null>((resolve, reject) => {
    const open = indexedDB.open('pw1');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = db.transaction('projects').objectStore('projects').get('__recap_studio_local_draft__');
      request.onerror = () => { db.close(); reject(request.error); };
      request.onsuccess = () => {
        const project = request.result as { draft?: boolean; photos?: unknown[] } | undefined;
        db.close();
        resolve(project?.draft ? project.photos?.length ?? 0 : null);
      };
    };
  }));
}

async function latestHistoryOutput(page: Page) {
  return page.evaluate(() => new Promise<{ quality?: number; seconds?: number; bytes?: number } | null>((resolve, reject) => {
    const open = indexedDB.open('pw1');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = db.transaction('projects').objectStore('projects').getAll();
      request.onerror = () => { db.close(); reject(request.error); };
      request.onsuccess = () => {
        const saved = (request.result as Array<{ draft?: boolean; updatedAt: number; exportQuality?: number; outputSeconds?: number; outputBytes?: number }>)
          .filter((project) => !project.draft)
          .sort((a, b) => b.updatedAt - a.updatedAt)[0];
        db.close();
        resolve(saved ? { quality: saved.exportQuality, seconds: saved.outputSeconds, bytes: saved.outputBytes } : null);
      };
    };
  }));
}

test('shows a finished video before history finishes and keeps a newer draft', async ({ page }) => {
  await holdHistoryCommit(page);

  await openMobileEditor(page);
  await expect(page.locator('article[data-photo-index]')).toHaveCount(15);
  await startExport(page, 720);
  await expect(page.getByRole('heading', { name: '影片做好了' })).toBeVisible({ timeout: 90_000 });
  await expect.poll(() => page.evaluate(() => (window as Window & { __historyCommitHeld?: boolean }).__historyCommitHeld)).toBe(true);
  await expect(page.getByRole('button', { name: '取消', exact: true })).toHaveCount(0);

  const safariHint = page.getByRole('dialog').filter({ hasText: '加到主畫面，紀錄不會不見' });
  await page.addLocatorHandler(safariHint, () => safariHint.getByRole('button', { name: '知道了' }).click());
  await page.getByRole('button', { name: '做新的' }).click();
  await page.getByRole('button', { name: '選取照片或影片' }).click();
  await pickPhotos(page, await makeMany(page, 7), '取代草稿');
  await waitForDraft(page, 7);
  await page.evaluate(() => (window as Window & { __releaseHistoryCommit?: () => void }).__releaseHistoryCommit?.());
  await page.waitForTimeout(100);
  await expect.poll(() => localDraftPhotoCount(page)).toBe(7);
  await expect.poll(() => latestHistoryOutput(page)).toMatchObject({ quality: 720 });
  const output = await latestHistoryOutput(page);
  expect(output?.seconds).toBeGreaterThan(0);
  expect(output?.bytes).toBeGreaterThan(0);

  await page.reload();
  await expect(page.locator('article[data-photo-index]')).toHaveCount(7);
});

test('returning to editing before history finishes keeps the exported draft', async ({ page }) => {
  await holdHistoryCommit(page);
  await openMobileEditor(page);
  await expect(page.locator('article[data-photo-index]')).toHaveCount(15);
  await startExport(page, 720);
  await expect(page.getByRole('heading', { name: '影片做好了' })).toBeVisible({ timeout: 90_000 });
  await expect.poll(() => page.evaluate(() => (window as Window & { __historyCommitHeld?: boolean }).__historyCommitHeld)).toBe(true);

  await page.getByRole('button', { name: '返回編輯', exact: true }).click();
  await expect(page.locator('article[data-photo-index]')).toHaveCount(15);
  await page.evaluate(() => (window as Window & { __releaseHistoryCommit?: () => void }).__releaseHistoryCommit?.());
  await page.waitForTimeout(150);
  await expect.poll(() => localDraftPhotoCount(page)).toBe(15);

  await page.reload();
  await expect(page.locator('article[data-photo-index]')).toHaveCount(15);
});

test('deleting the last media clears the old draft before reload', async ({ page }) => {
  await page.goto('/zh-tw');
  await pickPhotos(page, await makeMany(page, 6));
  await waitForDraft(page, 6);

  const sheet = page.getByRole('dialog', { name: '素材' });
  await page.getByRole('button', { name: '6 個素材', exact: true }).click();
  for (let remaining = 6; remaining > 0; remaining -= 1) {
    await sheet.getByRole('button', { name: '刪除第 1 個素材', exact: true }).click();
  }
  await expect(sheet.getByTestId('photo-tile')).toHaveCount(0);
  await sheet.getByRole('button', { name: '完成', exact: true }).click();
  await expect.poll(() => localDraftPhotoCount(page)).toBeNull();

  await page.reload();
  await expect(page.locator('article[data-photo-index]')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '選取照片或影片' })).toBeVisible();
});

test('low storage allows cancelling before import and continuing on retry', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(StorageManager.prototype, 'estimate', { value: async () => ({ usage: 999, quota: 1000 }) });
  });
  await page.goto('/zh-tw');
  const photos = await makeMany(page, 6);
  for (const proceed of [false, true]) {
    const prompt = page.waitForEvent('dialog').then(async dialog => {
      const message = dialog.message();
      if (proceed) await dialog.accept();
      else await dialog.dismiss();
      return message;
    });
    await pickPhotos(page, photos);
    expect(await prompt).toContain('空間');
    if (!proceed) {
      await expect(page.getByRole('button', { name: '選取照片或影片' })).toBeEnabled();
      expect(await localDraftPhotoCount(page)).toBeNull();
    }
  }
  await waitForDraft(page, 6);
  await expect(page.locator('[data-testid="draft-save-status"]:visible')).toContainText('已儲存');
});

test('a failed draft write is visible in the editor', async ({ page }) => {
  await page.addInitScript(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...args: Parameters<typeof put>) {
      if (this.name === 'projects') throw new DOMException('Quota', 'QuotaExceededError');
      return put.apply(this, args);
    };
  });
  await openMobileEditor(page);
  await expect(page.locator('[data-testid="draft-save-status"]:visible')).toContainText('儲存失敗', { timeout: 20_000 });
});
