import { expect, test } from '@playwright/test';
import { hiddenTemplateIds } from '../src/templates/release-status';
import { makeMany, pickPhotos } from './fixtures/photos';

test('new projects, the gallery and ZIP schema use the same released templates', async ({ page, request }) => {
  const schema = await (await request.get('/project-v1.schema.json')).json();
  const released: string[] = schema.properties.template.enum;
  const llms = await (await request.get('/llms.txt')).text();
  const agent = await (await request.get('/agent.md')).text();
  await page.goto('/zh-tw');
  const cards = page.getByTestId('template-card');
  await expect(cards).toHaveCount(released.length);
  const ids = await cards.evaluateAll(nodes => nodes.map(n => n.getAttribute('data-id')));
  expect(ids.sort()).toEqual([...released].sort());
  for (const id of hiddenTemplateIds) {
    expect(JSON.stringify(schema)).not.toContain(`"${id}"`);
    expect(agent).not.toContain(`| ${id} |`);
    expect(llms).not.toContain(`| ${id} |`);
  }
  await pickPhotos(page, await makeMany(page, 6));
  await expect(page.locator('main')).toHaveAttribute('data-import-state', 'completed');
  const canvas = page.getByTestId('preview-canvas');
  await expect(canvas).toBeVisible();
  await expect(canvas).toHaveAttribute('data-template', /.+/);
  expect(released).toContain(await canvas.getAttribute('data-template'));
});
