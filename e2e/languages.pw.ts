import { expect, type Page, test } from '@playwright/test';
import { AGENT_GUIDE_URL, BRAND, BUGFIX_TEMPLATE_URL, DOMAIN, EDITING_GUIDES_URL, INSTAGRAM_URL, ISSUES_URL, YEAR } from '../src/config/brand';
import { dictionaries } from '../src/i18n';
import { cutShort } from './fixtures/errors';

let pageErrors: Error[];

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', (error) => {
    if (!cutShort(error)) pageErrors.push(error);
  });
});
test.afterEach(() => {
  expect(pageErrors).toEqual([]);
});

const SOURCE = 'https://github.com/world4jason/ReelsOnBeat';
const en = dictionaries.en;

/**
 * The flows are tested in Traditional Chinese only. Each other language has this one check, with no video export. The
 * words are written out here, so that a page that shows another language's words fails.
 */
const OTHERS = [
  {
    path: '/zh-cn', lang: 'zh-Hans', label: '简体中文', ogLocale: 'zh_CN', picture: '/og/zh-hans.jpg', manifest: '/zh-cn.webmanifest',
    heading: '选一个模板，把照片变成视频', pick: '选照片或视频开始', licences: '授权与隐私', source: '查看 GitHub 公开源代码',
  },
  {
    path: '/en', lang: 'en', label: 'English', ogLocale: 'en_US', picture: '/og/en.jpg', manifest: '/en.webmanifest',
    heading: 'Turn your photos into a video', pick: 'Choose photos or clips', licences: 'Licenses & privacy', source: 'View public GitHub source',
  },
  {
    path: '/ja', lang: 'ja', label: '日本語', ogLocale: 'ja_JP', picture: '/og/ja.jpg', manifest: '/ja.webmanifest',
    heading: '写真を動画にしよう', pick: '写真・動画を選んで開始', licences: 'ライセンスとプライバシー', source: 'GitHubで公開中のソースコード',
  },
] as const;

for (const other of OTHERS) {
  test(`${other.path} opens in its own words, and the language switch reaches it`, async ({ page }) => {
    // Served in its language, before any script runs.
    for (const path of [other.path, `${other.path}/licenses`]) {
      const response = await page.request.get(path);
      expect(response.status(), path).toBe(200);
      expect(await response.text(), path).toContain(`<html lang="${other.lang}">`);
    }

    await page.goto('/zh-tw');
    const nav = page.getByRole('navigation');
    await nav.getByRole('button', { expanded: false }).tap();
    await nav.getByRole('button', { name: other.label, exact: true }).tap();
    await expect(page).toHaveURL(other.path);
    await expect(page.locator('html')).toHaveAttribute('lang', other.lang);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(other.heading);
    await expect(page.getByTestId('home-primary-cta')).toBeEnabled();
    await expect(page.getByRole('link', { name: other.licences })).toHaveAttribute('href', `${other.path}/licenses`);
    await expect(page.getByRole('link', { name: other.source, exact: true })).toHaveAttribute('href', SOURCE);
    // No string fell through: nothing undefined, and no unfilled `{n}`.
    expect(await page.locator('body').innerText()).not.toMatch(/undefined|\[object |\{\w+\}/);

    // The current choice is marked, and a tap outside closes the list.
    await nav.getByRole('button', { name: other.label, expanded: false }).tap();
    await expect(nav.locator('[aria-current="page"]')).toHaveText(other.label);
    await page.getByText('ReelsOnBeat', { exact: true }).first().tap();
    await expect(nav.getByRole('button', { expanded: false })).toBeVisible();

    await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute('content', other.ogLocale);
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', `https://${DOMAIN}${other.picture}`);
    expect((await page.request.get(other.picture)).headers()['content-type']).toBe('image/jpeg');
    await expect(page.locator('link[rel=manifest]')).toHaveAttribute('href', other.manifest);
    const manifest = await (await page.request.get(other.manifest)).json();
    expect(manifest).toMatchObject({ name: BRAND, lang: other.lang, start_url: other.path, display: 'standalone' });
    for (const { src } of manifest.icons) expect((await page.request.get(src)).headers()['content-type']).toBe('image/png');
  });
}

test('the language dropdown works with the keyboard and closes with Escape', async ({ page }) => {
  await page.goto('/en');
  const toggle = page.getByRole('button', { name: 'English', expanded: false });
  await toggle.press('ArrowDown');
  await expect(page.getByRole('button', { name: '繁體中文' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(toggle).toBeFocused();
  await toggle.press('ArrowUp');
  await expect(page.getByRole('button', { name: 'Use browser language' })).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(page.getByRole('button', { name: '日本語' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/ja');
});

for (const locale of ['ja-JP', 'en-GB', 'zh-TW', 'zh-HK', 'zh-MO', 'zh', 'zh-CN', 'zh-SG', 'zh-Hans-TW', 'zh-Hant-CN', 'fr-FR'] as const) {
  test.describe(locale, () => {
    test.use({ locale });
    test('the root uses the fixed Traditional Chinese fallback and keeps the query and fragment', async ({ page }) => {
      await page.goto('/?from=test#photos', { waitUntil: 'commit' });
      await expect(page).toHaveURL('/zh-tw?from=test#photos');
      await expect(page.getByRole('navigation', { name: '語言' })).toBeVisible();
    });
  });
}

test('a saved choice wins over the fixed fallback until reset', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(navigator, 'languages', { value: ['de', 'ja', 'en'] }));
  await page.goto('/?from=test#photos', { waitUntil: 'commit' });
  await expect(page).toHaveURL('/zh-tw?from=test#photos');
  const nav = page.getByRole('navigation');
  await nav.getByRole('button', { expanded: false }).click();
  await nav.getByRole('button', { name: 'English' }).click();
  await expect(page).toHaveURL('/en?from=test#photos');

  // A direct shared link still opens in the language named by that link.
  await page.goto('/zh-cn?shared=1#preview');
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans');
  await page.goto('/?from=test#photos', { waitUntil: 'commit' });
  await expect(page).toHaveURL('/en?from=test#photos');

  await nav.getByRole('button', { expanded: false }).click();
  await nav.getByRole('button', { name: 'Use browser language' }).click();
  await expect(page).toHaveURL('/zh-tw?from=test#photos');
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page).toHaveURL('/zh-tw');
});

test('blocked storage keeps the fixed fallback and allows manual language selection', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'languages', { value: ['ja'] });
    Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('Blocked', 'SecurityError'); } });
  });
  await page.goto('/', { waitUntil: 'commit' });
  await expect(page).toHaveURL('/zh-tw');
  const nav = page.getByRole('navigation');
  await nav.getByRole('button', { expanded: false }).click();
  await nav.getByRole('button', { name: 'English' }).click();
  await expect(page.getByTestId('home-primary-cta')).toBeEnabled();
});

const homes = [
  ['/ja', 'ja', '写真を動画にしよう', `${YEAR}年の振り返り動画を写真で無料作成`],
  ['/zh-tw', 'zh-Hant', '選一個模板，把照片變成影片', `${YEAR} 年度回顧影片製作・免費照片短片`],
  ['/zh-cn', 'zh-Hans', '选一个模板，把照片变成视频', `${YEAR} 年度回顾视频制作・免费照片短片`],
  ['/en', 'en', 'Turn your photos into a video', `Free ${YEAR} Recap Video Maker`],
] as const;

test('each home page has a localized search listing, language links and a shared-link card', async ({ page }) => {
  for (const [path, locale, headline, title] of homes) {
    await page.goto(path);
    const t = dictionaries[locale];
    await expect(page).toHaveTitle(`${title} | ${BRAND}`);
    await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', t.homeDescription);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(headline);
    await expect(page.locator('link[rel="canonical"]')).toHaveJSProperty('href', `https://${DOMAIN}${path}`);
    await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', BRAND);
    await expect(page.locator('meta[property="og:description"]')).toHaveAttribute('content', t.tagline);
    for (const [language, href] of [
      ['zh-Hant', 'https://recap-studio-private.world4jason.workers.dev/zh-tw'],
      ['ja', 'https://recap-studio-private.world4jason.workers.dev/ja'],
      ['zh-Hans', 'https://recap-studio-private.world4jason.workers.dev/zh-cn'],
      ['en', 'https://recap-studio-private.world4jason.workers.dev/en'],
      ['x-default', 'https://recap-studio-private.world4jason.workers.dev'],
    ]) {
      await expect(page.locator(`link[rel="alternate"][hreflang="${language}"]`)).toHaveAttribute('href', href!);
    }
  }
});

test('the XML sitemap lists the canonical home pages', async ({ page }) => {
  const response = await page.request.get('/sitemap.xml');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('xml');
  const urls = await page.evaluate((xml) => {
    const doc = new DOMParser().parseFromString(xml, 'application/xml');
    return Array.from(doc.querySelectorAll('urlset > url > loc'), (loc) => loc.textContent);
  }, await response.text());
  expect(urls.sort()).toEqual(homes.map(([path]) => `https://${DOMAIN}${path}`).sort());
});

test('llms.txt leads agents to the assistant guide and support links', async ({ page }) => {
  const response = await page.request.get('/llms.txt');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('text/plain');
  const text = await response.text();
  expect(text).toMatch(/^# ReelsOnBeat\s+>/);
  expect(text).toContain('使用者自行附素材給 AI 時，改由該 AI 服務依其政策處理。');
  expect(text).not.toContain('project-v1.schema.json');
  expect(text).not.toContain('#import');
  expect(text).toContain('以純照片計算，可套用的模板數量如下：');
  expect(text).toMatch(/- 6 張照片：可選 \d+ 款模板。/);
  expect(text).toMatch(/- 12 張照片：可選 \d+ 款模板。/);
  expect(text).toMatch(/- 30 張照片：符合 \d+ 款模板的最低需求，其中 \d+ 款能排入全部 30 張。/);
  const links = Array.from(text.matchAll(/\[[^\]]+\]\(([^)]+)\)/g), match => match[1]);
  const site = `https://${DOMAIN}`;
  expect(links).toEqual(expect.arrayContaining([
    `${site}/agent.md`, `${site}/en/licenses`, SOURCE,
    AGENT_GUIDE_URL, EDITING_GUIDES_URL, BUGFIX_TEMPLATE_URL, INSTAGRAM_URL, ISSUES_URL,
  ]));

  const guide = await page.request.get('/agent.md');
  expect(guide.status()).toBe(200);
  const guideText = await guide.text();
  for (const part of ['Discuss the edit before you build', 'Operate the website', EDITING_GUIDES_URL, ISSUES_URL, INSTAGRAM_URL, BUGFIX_TEMPLATE_URL]) {
    expect(guideText).toContain(part);
  }
  // Follow the same path an assistant does: index, general guide, then one per listed template.
  const index = await page.request.get('/guides/index.md');
  expect(index.status()).toBe(200);
  const files = Array.from((await index.text()).matchAll(/\]\(((?:templates\/)?[\w-]+\.md)\)/g), match => match[1]);
  expect(files).toContain('editing.md');
  expect(files).toContain('templates/to-the-moon.md');
  for (const file of files) expect((await page.request.get('/guides/' + file)).status(), file).toBe(200);
  for (const path of ['/llms.txt', '/agent.md', '/guides/index.md', ...files.map(file => '/guides/' + file)]) {
    expect((await page.request.get(path)).headers()['content-type'], path).toMatch(/charset=utf-8/i);
  }
  expect(guideText).not.toContain('project.json');
  expect(guideText).not.toContain('project-v1.schema.json');
});

test('the 404 page links to all four languages', async ({ page }) => {
  await page.goto('/nope');
  await expect(page.getByText('Page not found')).toBeVisible();
  expect(await page.getByRole('link').evaluateAll((links) => links.map((link) => link.getAttribute('href')))).toEqual([
    '/zh-tw',
    '/zh-cn',
    '/en',
    '/ja',
  ]);
  await page.getByRole('link', { name: 'Back to ReelsOnBeat' }).click();
  await expect(page).toHaveURL('/en');
});

test('the home page links to the source code, in a new tab', async ({ page }) => {
  // The tab it opens stays off the network.
  await page.context().route(`${SOURCE}**`, (route) => route.fulfill({ contentType: 'text/html', body: 'source' }));
  await page.goto('/zh-tw');
  const source = page.getByRole('link', { name: '查看 GitHub 公開原始碼', exact: true });
  await expect(source).toBeVisible();
  await expect(source).toHaveCSS('font-size', '12px');
  await expect(source).toHaveCSS('color', 'rgb(160, 163, 170)');
  await expect(source).toHaveAttribute('href', SOURCE);
  await expect(source).toHaveAttribute('target', '_blank');
  await expect(source).toHaveAttribute('rel', 'noopener');
  const opened = page.waitForEvent('popup');
  await source.click();
  await expect(await opened).toHaveURL(SOURCE);
  await expect(page).toHaveURL('/zh-tw');
});

test('the licences page says where the code is and how it may be used, above the other licences', async ({ page }) => {
  await page.goto('/zh-tw/licenses');
  const section = page.locator('section', { has: page.getByRole('heading', { name: '原始碼', exact: true }) });
  await expect(section.getByRole('link', { name: SOURCE })).toHaveAttribute('href', SOURCE);
  await expect(section.getByRole('link', { name: 'PolyForm Noncommercial License 1.0.0' })).toHaveAttribute(
    'href',
    'https://polyformproject.org/licenses/noncommercial/1.0.0/',
  );
  await expect(section).toContainText(/非商業用途.*PolyForm Noncommercial License 1\.0\.0.*修改和分享/);
  const above = (await section.boundingBox())!.y;
  expect(above).toBeLessThan((await page.getByRole('heading', { name: /^Mediabunny/ }).boundingBox())!.y);
});

test.describe('the hand face on the English pages', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'only Chromium says which font drew a node');

  /** Draws `text` in the hand face and says whether a font of the device drew any of it. */
  async function fallsBack(page: Page, text: string) {
    await page.evaluate(async (text) => {
      document.getElementById('glyphs')?.remove();
      const probe = document.createElement('p');
      probe.id = 'glyphs';
      probe.style.cssText = "font: 500 16px 'Wr Hand TC'";
      probe.textContent = text;
      document.body.append(probe);
      await document.fonts.load("500 16px 'Wr Hand TC'", text);
      await document.fonts.ready;
    }, text);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('DOM.enable');
    await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#glyphs' });
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId });
    await cdp.detach();
    return fonts.some((font) => !font.isCustomFont);
  }

  test('holds every character of the English dictionary', async ({ page }) => {
    await page.goto('/en');
    // The check can see a missing character: this rare one is in no dictionary.
    expect(await fallsBack(page, '龘')).toBe(true);
    const characters = [...new Set(Object.values(en).join('').replace(/\s/g, ''))];
    // The marks English adds to printable ASCII are really among them.
    expect(characters).toEqual(expect.arrayContaining(['’', '“', '”', '–', '·']));
    const missing = [];
    if (await fallsBack(page, characters.join(''))) {
      for (const character of characters) if (await fallsBack(page, character)) missing.push(character);
    }
    expect(missing, 'run `bun run fonts`').toEqual([]);
  });
});
