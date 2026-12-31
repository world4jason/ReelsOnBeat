import { expect, test } from '@playwright/test';
import { EIGHT, makeMany } from './fixtures/photos';

const FACES = [
  '400 40px "EB Garamond"', '800 40px "Source Serif 4"', '900 40px "Fira Sans Extra Condensed"', '300 40px Figtree',
  '500 40px Figtree', '900 40px Figtree', '700 40px Rubik', 'italic 700 40px Rubik', '400 40px "Protest Revolution"',
  '400 40px "Kaushan Script"', '400 40px "Square Peg"', '400 40px "Ms Madi"', '400 40px "Racing Sans One"', '400 40px "Mr Dafoe"',
];

// White ink of each line on its finished title card: left, top, right and bottom as shares of the frame.
const CARDS = [
  { id: 'party-recap', count: 35, frame: 60, lines: [[0.24, 0.415, 0.775, 0.5], [0.24, 0.526, 0.765, 0.57]], hidden: 20 },
  { id: 'recap-2025', count: 48, frame: 108, lines: [[0.4, 0.454, 0.6, 0.49], [0.385, 0.507, 0.615, 0.54]], hidden: 76 },
  // From frame 8 the digit on the test photo shows where the title will be.
  { id: 'travel-2025', count: 12, frame: 100, lines: [[0.16, 0.446, 0.84, 0.529], [0.35, 0.636, 0.64, 0.655]], hidden: 6 },
] as const;

for (const card of CARDS) {
  test(`${card.id} sets its title in the bundled faces, where the reference has it`, async ({ page }) => {
    await page.goto('/zh-tw');
    const files = await makeMany(page, card.count, EIGHT);
    await page.locator(`[data-testid="template-card"][data-id="${card.id}"]`).getByRole('button').first().click();
    if (card.id === 'party-recap') {
      // At F20 the first photo fills the screen. Its white fixture digit would
      // otherwise be counted as title ink in the middle of the frame.
      const jpeg = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 540;
        canvas.height = 960;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#b03a2e';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        return canvas.toDataURL('image/jpeg').split(',')[1]!;
      });
      files[0] = { ...files[0]!, buffer: Buffer.from(jpeg, 'base64') };
    }
    const chooser = page.waitForEvent('filechooser');
    await page.getByRole('dialog').getByRole('button', { name: /模板選素材|選取照片或影片/ }).click();
    await (await chooser).setFiles(files);
    await page.locator('main[data-import-state="completed"]').waitFor({ state: 'attached', timeout: 30_000 });
    const canvas = page.getByTestId('preview-canvas');
    await expect(canvas).toHaveAttribute('data-template', card.id);
    // `check` is also true for a face nobody declared, so ask for the loaded faces themselves.
    const loaded = await page.evaluate(faces => Promise.all(faces.map(async face =>
      (await document.fonts.load(face)).some(item => item.status === 'loaded'))), FACES);
    expect(loaded).toEqual(FACES.map(() => true));

    await page.getByRole('button', { name: /^(?:素材|素材網格|照片網格)$/ }).and(page.locator('button[aria-pressed]')).click();
    const timeline = page.getByRole('button', { name: '時間軸', exact: true });
    if (await timeline.isVisible()) await timeline.click();
    const white = async (frame: number, box: readonly number[]) => {
      await page.getByRole('slider', { name: '時間軸定位', exact: true }).fill(String(frame));
      await expect(canvas).toHaveAttribute('data-frame', String(frame));
      return canvas.evaluate((element, [left, top, right, bottom]) => {
        const c = element as HTMLCanvasElement;
        const x = Math.round(c.width * left!), y = Math.round(c.height * top!);
        const w = Math.round(c.width * right!) - x, h = Math.round(c.height * bottom!) - y;
        const { data } = c.getContext('2d')!.getImageData(x, y, w, h);
        const columns = new Set<number>();
        for (let i = 0; i < data.length; i += 4)
          if (Math.min(data[i]!, data[i + 1]!, data[i + 2]!) > 205) columns.add((i / 4) % w);
        return columns.size ? (Math.max(...columns) - Math.min(...columns)) / w : 0;
      }, [...box]);
    };
    for (const line of card.lines) {
      expect(await white(card.frame, line)).toBeGreaterThan(0.9);
      expect(await white(card.hidden, line)).toBeLessThan(0.1);
    }
  });
}
