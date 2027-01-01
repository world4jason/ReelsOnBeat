import { expect, type Page } from '@playwright/test';
import type { TemplateId } from '../../src/templates/contract';

/**
 * Opens the newest video of the history as one saved with `templateId`. A template that is no longer offered, and the
 * captions Polaroid and Months draw, can only be reached through such a record. Every record is relabelled.
 */
export async function openSavedAs(page: Page, templateId: TemplateId) {
  await page.evaluate(
    (templateId) =>
      new Promise<void>((resolve) => {
        // On an iPhone this sheet would cover the list.
        localStorage.setItem('pw1.homeScreenSheetDismissed', '1');
        const open = indexedDB.open('pw1');
        open.onsuccess = () => {
          const tx = open.result.transaction('projects', 'readwrite');
          const projects = tx.objectStore('projects');
          const all = projects.getAll();
          all.onsuccess = () => {
            for (const record of all.result) projects.put({ ...record, templateId });
          };
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
    templateId,
  );
  await page.reload();
  const vaultTab = page.getByRole('tab', { name: /我的/ });
  if (await vaultTab.isVisible()) await vaultTab.click();
  const draftsSwitch = page.getByTestId('vault-tab-drafts');
  if (await draftsSwitch.isVisible()) await draftsSwitch.click();
  await page.getByTestId('history-row').first().getByRole('button').first().click();
  await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', templateId);
}
