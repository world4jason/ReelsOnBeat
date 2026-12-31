import { expect, type Page } from '@playwright/test';

export async function waitForDraft(page: Page, count: number) {
  await expect.poll(() => page.evaluate((count) => new Promise<boolean>((resolve, reject) => {
    const open = indexedDB.open('pw1');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const request = db.transaction('projects').objectStore('projects').getAll();
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result.some(project => project.draft && project.photos.length === count));
      db.close();
    };
  }), count), { timeout: 20_000 }).toBe(true);
}
