import { readFile } from 'node:fs/promises';
import { type Browser, expect, type Page } from '@playwright/test';
import { DOMAIN } from '../src/config/brand';
import { zhHant } from '../src/i18n/zh-Hant';
import { cutShort } from './fixtures/errors';
import { makePhotos, PHOTOS, pickPhotos, SMALL } from './fixtures/photos';
import { libraryChunk } from './helpers/library';
import { framePictures, probeMp4, sampleInChromium, test } from './helpers/mp4';
import { openMobileEditor, startExport } from './helpers/export';
import { openSavedAs } from './helpers/stored';

/** The fewest photos a template accepts. */
const SEVEN = [...SMALL, SMALL[0]!];

/** Making the video, getting it out of the browser, and the videos made before. */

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

type Faults = {
  /** `encode` throws from this frame on, in the first export encoder that gets there. */
  throwAtFrame?: number;
  /** This many export encoders swallow frames from frame 20 and never answer, as WebKit's stall does. */
  stall?: number;
  /** This many export encoders take every frame and never finish the file. */
  hangFlush?: number;
};

/**
 * Faults put into the browser's own `VideoEncoder`. An export encoder is one that reaches frame 20: the
 * three-frame colour check never does.
 */
async function injectFaults(page: Page, faults: Faults) {
  await page.addInitScript((faults) => {
    const fired = { stalled: 0, hung: 0 };
    Object.assign(window, { __fired: fired });
    const exporting = new WeakSet<VideoEncoder>();
    const stalled = new WeakSet<VideoEncoder>();
    const hanging = new WeakSet<VideoEncoder>();
    let threw = false;
    const { encode, flush } = VideoEncoder.prototype;
    const queueSize = Object.getOwnPropertyDescriptor(VideoEncoder.prototype, 'encodeQueueSize')!;

    VideoEncoder.prototype.encode = function (frame, options) {
      const number = Math.round((frame.timestamp * 30) / 1e6);
      if (number >= 20 && !exporting.has(this)) {
        exporting.add(this);
        if (fired.stalled < (faults.stall ?? 0)) {
          stalled.add(this);
          fired.stalled++;
        } else if (fired.hung < (faults.hangFlush ?? 0)) {
          hanging.add(this);
          fired.hung++;
        }
      }
      if (faults.throwAtFrame !== undefined && !threw && number >= faults.throwAtFrame) {
        threw = true;
        throw new DOMException('injected', 'EncodingError');
      }
      // Swallowed: the queue stays full, so no `dequeue` event ever comes.
      if (stalled.has(this)) return;
      encode.call(this, frame, options);
    };
    VideoEncoder.prototype.flush = function () {
      return hanging.has(this) ? new Promise<void>(() => {}) : flush.call(this);
    };
    Object.defineProperty(VideoEncoder.prototype, 'encodeQueueSize', {
      configurable: true,
      get() {
        return stalled.has(this as VideoEncoder) ? 100 : queueSize.get!.call(this);
      },
    });
  }, faults);
}

/**
 * The app's waits for a stalled encoder, 15 and 30 seconds (`STALL_MS` in `src/media/exporter.ts`), cut to a tenth
 * for a test that sits through them. Only timers of exactly those lengths change, so the export's own still run.
 */
const shortenStallWaits = (page: Page) =>
  page.addInitScript(() => {
    const later = window.setTimeout;
    window.setTimeout = ((handler: TimerHandler, ms?: number, ...rest: unknown[]) =>
      later(handler, ms === 15_000 || ms === 30_000 ? ms / 10 : ms, ...rest)) as typeof setTimeout;
  });

/** How many encoders a stall was put into: proof that the fault happened. */
const stalls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __fired: { stalled: number } }).__fired.stalled);

/**
 * The browser's wake lock, replaced by one that counts. Returns how often the screen was asked to stay on and
 * let go again.
 */
async function stubWakeLock(page: Page) {
  await page.addInitScript(() => {
    const log = { requested: 0, released: 0 };
    Object.assign(window, { __lock: log });
    Object.defineProperty(navigator, 'wakeLock', {
      configurable: true,
      value: {
        request: async () => {
          log.requested++;
          return { release: async () => void log.released++ };
        },
      },
    });
  });
  return () => page.evaluate(() => (window as unknown as { __lock: { requested: number; released: number } }).__lock);
}

const make = (page: Page) => page.getByRole('button', { name: '製作影片' });
const percent = (page: Page) => page.getByTestId('percent');
const done = (page: Page) => page.getByRole('heading', { name: '影片做好了' });
const downloadLink = (page: Page) => page.getByRole('link', { name: '下載影片檔' });
const alert = (page: Page) => page.getByRole('alertdialog');
const save = (page: Page) => page.getByRole('button', { name: '儲存到相簿' });
/** What opens the share sheet for the video where it is not for saving: everywhere but an iPhone or iPad. */
const send = (page: Page) => page.getByRole('button', { name: '傳給朋友', exact: true });
/** The ways to get the video out, in the order they are offered. */
const ways = (page: Page) => save(page).or(send(page)).or(downloadLink(page));
const sendLink = (page: Page) => page.getByRole('button', { name: zhHant.shareSite });
/** The public home page, which is what a friend is sent. */
const HOME_URL = `https://${DOMAIN}/zh-tw`;
const banner = (page: Page) => page.getByTestId('in-app-banner');
const sheet = (page: Page) => page.getByRole('dialog', { name: '加到主畫面，紀錄不會不見' });
const pickButton = (page: Page) => page.getByRole('button', { name: '選取照片或影片' });
const rows = (page: Page) => page.getByTestId('history-row');
const notice = (page: Page) => page.getByTestId('history-notice');
const openRow = (page: Page, index = 0) => rows(page).nth(index).getByRole('button').first().click();
const startNew = (page: Page) => page.getByRole('button', { name: '做新的' }).click();
const backToEdit = (page: Page) => page.getByRole('button', { name: zhHant.returnToEdit }).click();
const closePhotos = (page: Page) => page.getByRole('dialog', { name: '照片' }).getByRole('button', { name: '完成' }).click();
const titleField = (page: Page) => page.getByRole('textbox', { name: '標題', exact: true });
const subtitleField = (page: Page) => page.getByRole('textbox', { name: '副標' });
/** The answer to the question a delete asks. */
const answer = (page: Page, choice: '取消' | '刪除') =>
  page.getByRole('alertdialog').getByRole('button', { name: choice }).click();

async function cancelVideo(page: Page) {
  await page.getByRole('button', { name: '取消', exact: true }).click();
  const confirmation = page.getByRole('alertdialog');
  await expect(confirmation).toContainText('要取消影片製作嗎？');
  await confirmation.getByRole('button', { name: zhHant.cancelExport }).click();
}

async function openEditor(page: Page) {
  await page.goto('/zh-tw');
  await pickPhotos(page, await makePhotos(page, SEVEN));
  await expect(make(page)).toBeEnabled();
}

/** The photos in the sheet: `[id, caption]` of each, in order. */
const tiles = (page: Page) =>
  page
    .getByTestId('photo-tile')
    .evaluateAll((items) =>
      items.map((item) => [item.getAttribute('data-photo-id'), item.getAttribute('data-caption')]),
    );
const openPhotos = (page: Page) => page.getByRole('button', { name: /^\d+ 個素材$/ }).click();
const handle = (page: Page, number: number) => page.getByRole('button', { name: `第 ${number} 個素材`, exact: true });

async function makeVideo(page: Page) {
  await startExport(page, 1080);
  await expect(done(page)).toBeVisible({ timeout: 90_000 });
}

async function pickSix(page: Page) {
  await pickPhotos(page, await makePhotos(page, SEVEN));
  await expect(make(page)).toBeEnabled();
}

/** Space, right arrow, Space on the first photo. */
async function moveFirstRight(page: Page) {
  await handle(page, 1).focus();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('lifted')).toBeVisible();
  // The sensor starts listening for the arrows one tick after the pick-up.
  await page.waitForTimeout(100);
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('status').filter({ hasText: '移到第 2 個位置' })).toHaveCount(1);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('lifted')).toHaveCount(0);
}

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const SAFARI = `${IPHONE} Version/18.6 Mobile/15E148 Safari/604.1`;
const WEBVIEW = `${IPHONE} Mobile/15E148`;
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15';

const IN_APPS = [
  ['Threads', `${WEBVIEW} Barcelona 390.0.0.28.85 (iPhone15,2; iOS 18_6)`, 'Threads'],
  ['Instagram', `${WEBVIEW} Instagram 390.0.0.28.85 (iPhone15,2; iOS 18_6)`, 'Instagram'],
  ['Facebook FBAN', `${WEBVIEW} [FBAN/FBIOS;FBDV/iPhone15,2]`, 'Facebook'],
  ['Facebook FBAV', `${WEBVIEW} [FB_IAB/FB4A;FBAV/520.0.0.38.101]`, 'Facebook'],
  ['LINE', `${SAFARI} Line/15.10.0`, 'LINE'],
  ['WeChat', `${WEBVIEW} MicroMessenger/8.0.61(0x18003d28) NetType/WIFI Language/zh_TW`, '微信'],
  ['Xiaohongshu', `${WEBVIEW} discover/8.90 (iPhone; iOS 18.6) XiaoHongShu`, '小紅書'],
  ['TikTok', `${WEBVIEW} musical_ly_41.0.0 JsSdk/2.0 BytedanceWebview/d8a21c6`, 'TikTok'],
] as const;

// Making the video.

test('shows rising progress, keeps the screen awake, and ends on the done sheet', async ({
  page,
}) => {
  const lock = await stubWakeLock(page);
  await page.addInitScript(() => {
    const percents: number[] = [];
    Object.assign(window, { __percents: percents });
    // Every value the percentage ever shows.
    new MutationObserver(() => {
      const text = document.querySelector('[data-testid=percent]')?.textContent;
      if (text) percents.push(parseInt(text, 10));
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await openEditor(page);
  await startExport(page, 1080);

  await expect(page.getByRole('progressbar')).toBeVisible();
  await expect(done(page)).toBeVisible({ timeout: 90_000 });
  await expect(page.getByText('1080p · 10 秒')).toBeVisible();
  await expect(page.getByText(/檔名 .+ · 模板 澀谷之夜/)).toBeVisible();
  await expect(sendLink(page)).toHaveText(zhHant.shareSite);
  const percents = await page.evaluate(() => (window as unknown as { __percents: number[] }).__percents);
  expect(percents).toEqual([...percents].sort((a, b) => a - b));
  expect(new Set(percents).size).toBeGreaterThan(10);
  expect(await lock()).toEqual({ requested: 1, released: 1 });

  // Back keeps the photos; starting over drops them.
  await page.getByRole('button', { name: zhHant.returnToEdit }).click();
  await expect(page.getByRole('button', { name: '7 個素材', exact: true })).toBeVisible();
  await startExport(page, 1080);
  await expect(done(page)).toBeVisible({ timeout: 90_000 });
  await page.getByRole('button', { name: '做新的' }).click();
  await expect(page.getByRole('button', { name: '選取照片或影片' })).toBeVisible();
});

test('starts one job for a double tap', async ({ page }) => {
  await openMobileEditor(page);
  await make(page).click();
  const settings = page.getByRole('dialog', { name: '匯出設定', exact: true });
  await expect(settings).toBeVisible();
  await settings.getByRole('combobox', { name: '匯出解析度', exact: true }).selectOption('1080');
  // Two taps on the final confirmation before anything can re-render.
  await withExport(page, () => settings.getByRole('button', { name: '開始匯出', exact: true }).evaluate((button: HTMLButtonElement) => {
    button.click();
    button.click();
  }));
  await expect(done(page)).toBeVisible({ timeout: 90_000 });
  // Time for a second job to finish, had there been one.
  await page.waitForTimeout(1000);
  await startNew(page);
  await expect(rows(page)).toHaveCount(1);
  await page.reload();
  await expect(rows(page)).toHaveCount(1);
});

test('cancel in the middle of an export leaves no video behind', async ({ page }) => {
  const lock = await stubWakeLock(page);
  await openEditor(page);
  await startExport(page, 1080);
  await expect
    .poll(async () => parseInt((await percent(page).textContent())!, 10), { intervals: [50], timeout: 15_000 })
    .toBeGreaterThan(8);
  await expect(page.getByText(/依目前速度，預估還要約 \d+ 分鐘/)).toBeVisible();
  await page.getByRole('button', { name: '取消' }).click();
  const confirmation = alert(page);
  await expect(confirmation).toContainText('要取消影片製作嗎？');
  await confirmation.getByRole('button', { name: zhHant.continueExport }).click();
  await expect(percent(page)).toBeVisible();
  await cancelVideo(page);

  await expect(make(page)).toBeEnabled({ timeout: 2000 });
  await expect(page.getByRole('button', { name: '7 個素材', exact: true })).toBeVisible();
  // At once, not when a job that went on would have ended.
  await expect.poll(lock, { timeout: 1000 }).toEqual({ requested: 1, released: 1 });
  const drawn = () => page.getByTestId('preview-canvas').getAttribute('data-frame');
  const frame = await drawn();
  await expect.poll(drawn).not.toBe(frame);
  // Longer than the whole video takes to make, had the job gone on.
  await page.waitForTimeout(10_000);
  await expect(done(page)).toHaveCount(0);
  await expect(alert(page)).toHaveCount(0);

  // Home and back again: the next video is the only one there is.
  await page.getByRole('button', { name: '回上一頁' }).click();
  await alert(page).getByRole('button', { name: '捨棄' }).click();
  await expect(page.getByTestId('mobile-create-btn')).toBeEnabled();
  await page.reload();
  await pickSix(page);
  await makeVideo(page);
  await startNew(page);
  await page.getByRole('tab', { name: /草稿夾/ }).click();
  await expect(rows(page)).toHaveCount(1);
});

test('cancel goes back to the editor with no video, even while the encoder hangs', async ({ page }) => {
  await injectFaults(page, { stall: 1 });
  let downloads = 0;
  page.on('download', () => downloads++);
  await openEditor(page);
  await startExport(page, 1080);
  // Stuck: the number has stopped moving.
  await expect.poll(() => stalls(page)).toBe(1);
  await page.waitForTimeout(500);
  const stuckAt = await percent(page).textContent();
  await page.waitForTimeout(500);
  await expect(percent(page)).toHaveText(stuckAt!);

  await cancelVideo(page);
  await expect(make(page)).toBeEnabled({ timeout: 2000 });
  await expect(alert(page)).toHaveCount(0);
  await expect(downloadLink(page)).toHaveCount(0);

  // The next job works.
  await startExport(page, 1080);
  await expect(done(page)).toBeVisible({ timeout: 90_000 });
  expect(downloads).toBe(0);
  // Only the finished job is kept.
  await startNew(page);
  await expect(rows(page)).toHaveCount(1);
});

test('retries a stalled encoder once with a fresh one', async ({ page }) => {
  await shortenStallWaits(page);
  await injectFaults(page, { stall: 1 });
  await openEditor(page);
  await startExport(page, 1080);
  await expect(done(page)).toBeVisible({ timeout: 60_000 });
  expect(await stalls(page)).toBe(1);
  await expect(alert(page)).toHaveCount(0);
});

test('says it tried again when the encoder stalls twice', async ({ page }) => {
  await shortenStallWaits(page);
  await injectFaults(page, { stall: 2 });
  await openEditor(page);
  await startExport(page, 1080);
  await expect(alert(page)).toContainText('我們也自動重試過一次', { timeout: 60_000 });
  expect(await stalls(page)).toBe(2);
});

test('says it tried again when the file is never finished, keeps the photos, and can try again', async ({
  page,
  browserName,
}) => {
  // Encoders stall on WebKit.
  test.skip(browserName !== 'webkit', 'one engine is enough');
  await shortenStallWaits(page);
  await injectFaults(page, { hangFlush: 2 });
  await openEditor(page);
  await startExport(page, 1080);

  await expect(alert(page)).toContainText('我們也自動重試過一次', { timeout: 100_000 });
  await expect(done(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: '7 個素材', exact: true })).toBeVisible();

  await withExport(page, () => page.getByRole('button', { name: '再試一次' }).click());
  await expect(done(page)).toBeVisible({ timeout: 90_000 });
  // Nothing was kept from the failed tries.
  await startNew(page);
  await expect(rows(page)).toHaveCount(1);
});

test('asks to stay on the page when the stall follows a switch away', async ({ page }) => {
  await shortenStallWaits(page);
  await injectFaults(page, { stall: 2 });
  await openEditor(page);
  await startExport(page, 1080);
  await expect(page.getByRole('progressbar')).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(alert(page)).toContainText('剛才切到別的畫面', { timeout: 60_000 });
  expect(await stalls(page)).toBe(2);
});

test('keeps the photos when the encoder throws, and can try again', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text: string) => void Object.assign(window, { __copied: text }) },
    });
  });
  await injectFaults(page, { throwAtFrame: 40 });
  await openEditor(page);
  await startExport(page, 1080);

  await expect(alert(page)).toContainText('這次沒做成功');
  // A thrown error is not retried by itself, so the text does not say it was.
  await expect(alert(page)).not.toContainText('自動重試');
  await page.getByRole('button', { name: '複製網址' }).click();
  await expect(page.getByRole('button', { name: '已複製' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __copied: string }).__copied)).toBe(page.url());
  await page.getByRole('button', { name: '關閉' }).click();
  await expect(page.getByRole('button', { name: '7 個素材', exact: true })).toBeVisible();

  await startExport(page, 1080);
  await expect(done(page)).toBeVisible({ timeout: 90_000 });
  // The failed try left nothing in the history.
  await startNew(page);
  await expect(rows(page)).toHaveCount(1);
});

test('"try again" in the alert starts a new export', async ({ page }) => {
  await injectFaults(page, { throwAtFrame: 40 });
  await openEditor(page);
  await startExport(page, 1080);
  await withExport(page, () => page.getByRole('button', { name: '再試一次' }).click());
  await expect(done(page)).toBeVisible({ timeout: 90_000 });
});

// The colours of the file.

// WebKit's encoder labels its video full range although the data is limited range, so a check before the export
// puts the label right. A player that believes a wrong label shows the video washed out.

/** A neutral dark grey opens the video: the plainest sign of a wrong range. */
const GREY_FIRST = [{ ...SEVEN[0]!, color: '#111111' }, ...SEVEN.slice(1)];

async function pickGreyFirst(page: Page) {
  await pickPhotos(page, await makePhotos(page, GREY_FIRST));
  await expect(make(page)).toBeEnabled();
}

/** Downloads the video: labelled limited range, and a player that obeys the label shows the grey as it is. */
async function expectRightColours(page: Page, player: Browser, baseURL: string) {
  const downloading = page.waitForEvent('download');
  await downloadLink(page).click();
  const file = test.info().outputPath('video.mp4');
  await (await downloading).saveAs(file);
  const bytes = await readFile(file);
  expect((await probeMp4(bytes)).fullRange).toBe(false);
  const [first] = await sampleInChromium(player, baseURL, bytes, [0.1], { stage: { x: 20, y: 1238, width: 240, height: 28 } });
  for (const value of first!.stage!.rgb) expect(Math.abs(value - 17)).toBeLessThanOrEqual(6);
}

/** Ends a fault that a test put into the page. */
const mend = (page: Page) => page.evaluate(() => void Object.assign(window, { __mended: true }));

test('has the right colours when the check failed as the page loaded', async ({ page, baseURL, player }) => {
  await page.addInitScript(() => {
    // The app decodes video for the check alone.
    const { decode } = VideoDecoder.prototype;
    VideoDecoder.prototype.decode = function (chunk) {
      if (!(window as { __mended?: boolean }).__mended) throw new DOMException('injected', 'EncodingError');
      decode.call(this, chunk);
    };
  });
  // Only to know that the check has run, and failed, before the fault ends.
  const failed = page.waitForEvent('console', (message) => message.text().startsWith('colour range not detected'));
  await page.goto('/zh-tw');
  await failed;
  await mend(page);
  await pickGreyFirst(page);
  await makeVideo(page);
  await expectRightColours(page, player, baseURL!);
});

test('has the right colours from an encoder that labels its video BT.601 full range', async ({ page, baseURL, player }) => {
  await page.addInitScript(() => {
    const Native = window.VideoEncoder;
    window.VideoEncoder = class extends Native {
      constructor(init: VideoEncoderInit) {
        super({
          error: init.error,
          output: (chunk, meta) => {
            if (meta?.decoderConfig) {
              const bt601 = 'smpte170m';
              meta.decoderConfig.colorSpace = { primaries: bt601, transfer: bt601, matrix: bt601, fullRange: true };
            }
            init.output(chunk, meta);
          },
        });
      }
    };
  });
  await page.goto('/zh-tw');
  await pickGreyFirst(page);
  await makeVideo(page);
  await expectRightColours(page, player, baseURL!);
});

test('cancels at once while the colour check hangs, and the next video has the right colours', async ({
  page,
  baseURL,
  player,
}) => {
  await page.addInitScript(() => {
    const stalled = new WeakSet<VideoEncoder>();
    const { encode } = VideoEncoder.prototype;
    const queueSize = Object.getOwnPropertyDescriptor(VideoEncoder.prototype, 'encodeQueueSize')!;
    VideoEncoder.prototype.encode = function (frame, options) {
      if (!(window as { __mended?: boolean }).__mended) stalled.add(this);
      if (!stalled.has(this)) encode.call(this, frame, options);
    };
    Object.defineProperty(VideoEncoder.prototype, 'encodeQueueSize', {
      configurable: true,
      get() {
        return stalled.has(this as VideoEncoder) ? 100 : queueSize.get!.call(this);
      },
    });
  });
  await page.goto('/zh-tw');
  await pickGreyFirst(page);
  await startExport(page, 1080);
  await expect(percent(page)).toHaveText('0%');

  await cancelVideo(page);
  await expect(make(page)).toBeEnabled({ timeout: 2000 });
  await expect(alert(page)).toHaveCount(0);

  await mend(page);
  await makeVideo(page);
  await expectRightColours(page, player, baseURL!);
});

// Getting it out of the browser.

type ShareAnswer = 'ok' | 'AbortError' | 'NotAllowedError';

/**
 * `navigator.share` replaced by a stub that records what it was given, a file or a link, and answers as `__answer`
 * says at the time of the tap. A video is then made.
 */
async function stubShare(page: Page, canShare: boolean) {
  await page.addInitScript((canShare) => {
    const shares: { name: string; type: string; size: number; tapped: boolean }[] = [];
    const links: { text?: string; url?: string; tapped: boolean }[] = [];
    Object.assign(window, { __shares: shares, __links: links, __answer: 'ok' });
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: canShare ? () => true : undefined });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async ({ files, text, url }: ShareData) => {
        const tapped = navigator.userActivation?.isActive ?? true;
        if (files) {
          const { name, type, size } = files[0]!;
          shares.push({ name, type, size, tapped });
        } else links.push({ text, url, tapped });
        const answer = (window as unknown as { __answer: string }).__answer;
        if (answer !== 'ok') throw new DOMException('stub', answer);
      },
    });
  }, canShare);
  await openMobileEditor(page);
  await startExport(page, 1080);
  await expect(done(page)).toBeVisible({ timeout: 90_000 });
}

const shares = (page: Page) =>
  page.evaluate(() => (window as unknown as { __shares: { size: number }[] }).__shares);
const links = (page: Page) => page.evaluate(() => (window as unknown as { __links: unknown[] }).__links);
const answerShare = (page: Page, answer: ShareAnswer) =>
  page.evaluate((answer) => void Object.assign(window, { __answer: answer }), answer);

/**
 * On an iPhone the share sheet saves the video, so it is the main action. Elsewhere it sends the video, and the
 * download is the main action. `filled` is whether the download is the main one before anything fails.
 */
for (const { engine, device, tap, order, filled } of [
  { engine: 'webkit', device: 'an iPhone', tap: save, order: ['儲存到相簿', '下載影片檔'], filled: 'false' },
  { engine: 'chromium', device: 'an Android phone', tap: send, order: ['下載影片檔', '傳給朋友'], filled: 'true' },
]) {
  test.describe(`the share sheet of ${device}`, () => {
    test.skip(({ browserName }) => browserName !== engine, `the ${device} project`);

    // The three answers of the share sheet, tapped one after another on the same video, then the link.
    test('shares the MP4 straight from the tap, and says what became of it', async ({ page }) => {
      await stubShare(page, true);
      await expect(ways(page)).toHaveText(order);
      await expect(downloadLink(page)).toHaveAttribute('data-primary', filled);
      expect(await shares(page)).toEqual([]);

      await test.step('stays quiet when the share sheet is closed', async () => {
        await answerShare(page, 'AbortError');
        await tap(page).click();
        await expect.poll(async () => (await shares(page)).length).toBe(1);
        await expect(page.getByRole('status').filter({ hasText: /分享/ })).toHaveCount(0);
        await expect(downloadLink(page)).toHaveAttribute('data-primary', filled);
        await expect(tap(page)).toBeEnabled();
      });

      await test.step('says it was shared', async () => {
        await answerShare(page, 'ok');
        await tap(page).click();
        await expect(page.getByText('已分享')).toBeVisible();
        await expect(downloadLink(page)).toHaveAttribute('data-primary', filled);
        const [, shared, ...rest] = await shares(page);
        expect(rest).toEqual([]);
        expect(shared).toMatchObject({ name: 'reelsonbeat-2026.mp4', type: 'video/mp4', tapped: true });
        expect(shared!.size).toBeGreaterThan(10_000);
      });

      await test.step('points to the download when sharing is not allowed', async () => {
        await answerShare(page, 'NotAllowedError');
        await tap(page).click();
        await expect(page.getByText('分享沒有成功')).toBeVisible();
        await expect(downloadLink(page)).toHaveAttribute('data-primary', 'true');
        // The buttons stay where they were.
        await expect(ways(page)).toHaveText(order);
      });

      await test.step('sends a friend the address of the site, and no file', async () => {
        await answerShare(page, 'ok');
        const before = (await shares(page)).length;
        await sendLink(page).click();
        await expect.poll(() => links(page)).toEqual([{ text: zhHant.inviteText, url: HOME_URL, tapped: true }]);
        expect((await shares(page)).length).toBe(before);
        await expect(sendLink(page)).toBeVisible();
      });
    });
  });
}

test('offers only the download without canShare', async ({ page }) => {
  await stubShare(page, false);
  await expect(save(page)).toHaveCount(0);
  await expect(send(page)).toHaveCount(0);
  // And no word about the share sheet's «儲存影片».
  await expect(page.getByTestId('save-hint')).toHaveCount(0);
  await expect(downloadLink(page)).toHaveAttribute('data-primary', 'true');
  const download = page.waitForEvent('download');
  await downloadLink(page).click();
  expect((await download).suggestedFilename()).toBe('reelsonbeat-2026.mp4');
});

test('copies the address where there is no share sheet, and shows it where the clipboard refuses', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          if (!(window as { __mended?: boolean }).__mended) throw new DOMException('stub', 'NotAllowedError');
          Object.assign(window, { __copied: text });
        },
      },
    });
  });
  await openEditor(page);
  await makeVideo(page);

  await sendLink(page).click();
  const address = page.getByRole('button', { name: HOME_URL });
  await expect(address).toBeVisible();

  await mend(page);
  await address.click();
  await expect(page.getByRole('button', { name: zhHant.copied })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __copied: string }).__copied)).toBe(HOME_URL);
});

/** `share` is whether this browser offers the share sheet, as an iPhone does. */
async function makeShared(page: Page, share: boolean) {
  await page.addInitScript((share) => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => share });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async (data: ShareData) => {
        Object.assign(window, { __links: [data] });
      },
    });
  }, share);
  await page.goto('/zh-tw');
  await pickPhotos(page, await makePhotos(page, SEVEN));
  await makeVideo(page);
}

test.describe('on an iPhone', () => {
  test.use({ userAgent: SAFARI });
  test('explains the share sheet and sends a link to the home page', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await makeShared(page, true);
    const button = page.getByRole('button', { name: '儲存到相簿' });
    const line = page.getByTestId('save-hint');
    await expect(line).toHaveText('在打開的選單裡選「儲存影片」，或選朋友直接傳給對方');
    for (const part of [button, line, page.getByRole('link'), page.getByText('想加音樂？')]) {
      await expect(part).toBeInViewport({ ratio: 1 });
    }
    await sendLink(page).click();
    await expect.poll(() => links(page)).toEqual([{ text: zhHant.inviteText, url: HOME_URL }]);
  });
});

/**
 * «儲存影片» is what the share sheet of an iPhone or iPad calls it, in whatever app or browser. Elsewhere the menu
 * may well have no such item, so nothing is said: the download saves the video and the share sheet sends it.
 * `touch` is what `navigator.maxTouchPoints` says.
 */
for (const [name, userAgent, touch, ios] of [
  ['an iPad, which calls itself a Mac', MAC, 5, true],
  ['a Mac', MAC, 0, false],
  ['Chrome on Android', 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36', 5, false],
] as const) {
  test.describe(name, () => {
    test.use({ userAgent });
    test(`${ios ? 'saving through the share sheet' : 'the download'} comes first`, async ({ page }) => {
      await page.addInitScript((touch) => {
        Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, get: () => touch });
      }, touch);
      await makeShared(page, true);
      await expect(ways(page)).toHaveText(ios ? ['儲存到相簿', '下載影片檔'] : ['下載影片檔', '傳給朋友']);
      await expect(downloadLink(page)).toHaveAttribute('data-primary', String(!ios));
      await expect(page.getByTestId('save-hint')).toHaveCount(ios ? 1 : 0);
    });
  });
}

// Inside another app's browser, and on the Home Screen.

for (const [name, userAgent, shown] of IN_APPS) {
  test.describe(name, () => {
    test.use({ userAgent });
    test('says how to open the page in a browser', async ({ page }) => {
      await page.goto('/zh-tw?from=test');
      await expect(banner(page)).toContainText(`你在 ${shown} 裡打開了這頁`);
      await expect(banner(page)).toContainText('點右上角 ⋯ → 用瀏覽器開啟');
      if (name === 'Instagram') await expect(banner(page)).toContainText('Instagram 裡的草稿不會同步到 Safari');
      await expect(banner(page).getByRole('button', { name: '複製網址' })).toBeVisible();

      const external = banner(page).getByRole('link', { name: '用瀏覽器開啟' });
      if (name === 'LINE') {
        const href = new URL((await external.getAttribute('href'))!);
        expect(href.searchParams.get('openExternalBrowser')).toBe('1');
        expect(href.searchParams.get('from')).toBe('test');
      } else await expect(external).toHaveCount(0);

      // The flow stays usable inside the app.
      await banner(page).getByRole('button', { name: '繼續在這裡做' }).click();
      await expect(banner(page)).toHaveCount(0);
      await expect(pickButton(page)).toBeEnabled();
    });
  });
}

/** A finished video, made the way the user inside the app makes it. */
async function makeInApp(page: Page) {
  await banner(page).getByRole('button', { name: '繼續在這裡做' }).click();
  await pickPhotos(page, await makePhotos(page, SEVEN));
  await startExport(page, 1080);
  await expect(page.locator('video')).toBeVisible({ timeout: 90_000 });
}

/** The share sheet as a web view might have it: missing, or refusing. */
const stubWebViewShare = (page: Page, share: 'missing' | 'refused') =>
  page.addInitScript((share) => {
    Object.defineProperty(navigator, 'canShare', {
      configurable: true,
      value: share === 'missing' ? undefined : () => true,
    });
    Object.defineProperty(navigator, 'share', {
      configurable: true,
      value: async () => {
        throw new DOMException('stub', 'NotAllowedError');
      },
    });
  }, share);

/** The banner on the done screen: it names the app, says how to leave, and offers no «stay». */
async function expectWayOut(page: Page, title: string, steps: RegExp, note: RegExp, copy: string) {
  await expect(banner(page)).toContainText(title);
  await expect(banner(page)).toContainText(steps);
  await expect(banner(page)).toContainText(note);
  await expect(banner(page).getByRole('button')).toHaveText([copy]);
  await expect(banner(page)).toBeInViewport();
}

test.describe('the done screen inside Threads, with no share sheet', () => {
  test.use({ userAgent: IN_APPS[0][1] });
  test('says that saving here may fail and how to leave', async ({ page }) => {
    await stubWebViewShare(page, 'missing');
    await page.goto('/zh-tw');
    await makeInApp(page);
    await expectWayOut(
      page,
      '你在 Threads 裡打開了這頁',
      /可能沒辦法把影片存進相簿.*用瀏覽器開啟.*Safari 或 Chrome/,
      /要重選照片/,
      '複製網址',
    );
    await expect(page.getByRole('button', { name: '儲存到相簿' })).toHaveCount(0);
    // On screen without scrolling.
    await expect(page.getByRole('link', { name: '下載影片檔' })).toBeInViewport({ ratio: 1 });
  });
});

test.describe('the done screen inside Instagram, when sharing fails', () => {
  test.use({ userAgent: IN_APPS[1][1] });
  test('does not send people to a download that may do nothing', async ({ page }) => {
    await stubWebViewShare(page, 'refused');
    await page.goto('/zh-tw');
    await makeInApp(page);
    await expectWayOut(page, '你在 Instagram 裡打開了這頁', /Safari 或 Chrome/, /要重選照片/, '複製網址');
    await page.getByRole('button', { name: '儲存到相簿' }).click();
    await expect(page.getByRole('status').filter({ hasText: '分享沒有成功' })).toContainText(
      '這個 App 裡可能也下載不了，請改用 Safari 或 Chrome 打開',
    );
  });
});

test.describe('plain Safari', () => {
  test.use({ userAgent: SAFARI });

  test('offers the Home Screen after the first video, until dismissed', async ({ page }) => {
    await page.goto('/zh-tw');
    await expect(pickButton(page)).toBeEnabled();
    // Nothing is offered before there is a video.
    await expect(banner(page)).toHaveCount(0);
    await expect(sheet(page)).toHaveCount(0);
    await pickPhotos(page, await makePhotos(page, SEVEN));
    await startExport(page, 1080);
    await expect(page.getByRole('link', { name: '下載影片檔' })).toBeVisible({ timeout: 90_000 });
    // Nothing about other apps here.
    await expect(banner(page)).toHaveCount(0);
    await page.getByRole('button', { name: '做新的' }).click();

    await expect(sheet(page)).toContainText('超過 7 天沒回來，Safari 會清掉它');
    await sheet(page).getByRole('button', { name: '知道了' }).click();
    await expect(sheet(page)).toHaveCount(0);
    await page.reload();
    await expect(pickButton(page)).toBeEnabled();
    await expect(sheet(page)).toHaveCount(0);
  });

  test('hides the sheet when opened from the Home Screen', async ({ page }) => {
    // What a finished export leaves behind.
    await page.addInitScript(() => localStorage.setItem('pw1.madeVideo', '1'));
    await page.goto('/zh-tw');
    await expect(sheet(page)).toBeVisible();

    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { get: () => true }));
    await page.reload();
    await expect(pickButton(page)).toBeEnabled();
    await expect(sheet(page)).toHaveCount(0);
  });
});

// Browsers that cannot make the video, or cannot yet.

test('shows the unsupported screen without VideoEncoder', async ({ page }) => {
  await page.addInitScript(() => {
    delete (window as { VideoEncoder?: unknown }).VideoEncoder;
  });
  await page.goto('/zh-tw');
  await expect(page.getByRole('heading', { name: '這個瀏覽器無法製作影片' })).toBeVisible();
  await expect(page.getByRole('button', { name: '選取照片或影片' })).toHaveCount(0);
});

test('shows the unsupported screen when 720x1280 H.264 is refused', async ({ page }) => {
  await page.addInitScript(() => {
    const supported = VideoEncoder.isConfigSupported.bind(VideoEncoder);
    VideoEncoder.isConfigSupported = async (config) =>
      config.width === 720 && config.height === 1280 ? { supported: false, config } : supported(config);
  });
  await page.goto('/zh-tw');
  await expect(page.getByRole('heading', { name: '這個瀏覽器無法製作影片' })).toBeVisible();
  // A real "cannot encode" answer, which a reload does not change.
  await expect(page.getByRole('button', { name: '重新整理' })).toHaveCount(0);
});

/** What older browsers lack, taken away one at a time. */
const MISSING = [
  'Array.prototype.findLast',
  'AbortSignal.prototype.throwIfAborted',
  'CanvasRenderingContext2D.prototype.roundRect',
  'HTMLElement.prototype.inert',
  'Intl.Segmenter',
  'CSS color-mix()',
];

for (const feature of MISSING) {
  test(`shows the unsupported screen without ${feature}`, async ({ page }) => {
    await page.addInitScript((feature) => {
      if (feature === 'CSS color-mix()') {
        const supports = CSS.supports.bind(CSS) as (...args: string[]) => boolean;
        CSS.supports = ((...args: string[]) =>
          !args.join(' ').includes('color-mix') && supports(...args)) as typeof CSS.supports;
        return;
      }
      const path = feature.split('.');
      const name = path.pop()!;
      const owner = path.reduce((at, key) => (at as Record<string, object>)[key]!, window as object);
      if (!delete (owner as Record<string, unknown>)[name]) throw new Error(`${feature} stayed`);
    }, feature);
    await page.goto('/zh-tw');
    await expect(page.getByRole('heading', { name: '這個瀏覽器無法製作影片' })).toBeVisible();
    // The versions the screen sends people to are the ones the site is built for.
    await expect(page.getByRole('listitem')).toContainText(['iOS 16.4', 'Chrome 111', 'Chrome 111']);
  });
}

test.describe('inside an app that cannot make videos', () => {
  test.use({ userAgent: IN_APPS[4][1] });
  test('the unsupported screen still offers the way out', async ({ page }) => {
    await page.addInitScript(() => {
      delete (window as { VideoEncoder?: unknown }).VideoEncoder;
    });
    await page.goto('/zh-tw');
    await expect(page.getByRole('heading', { name: '這個瀏覽器無法製作影片' })).toBeVisible();
    await expect(banner(page)).toContainText('你在 LINE 裡打開了這頁');
    const href = await banner(page).getByRole('link', { name: '用瀏覽器開啟' }).getAttribute('href');
    expect(new URL(href!).searchParams.get('openExternalBrowser')).toBe('1');
    await expect(banner(page).getByRole('button', { name: '繼續在這裡做' })).toHaveCount(0);
  });

  test('the screen for a page that did not load has it too', async ({ page }) => {
    await page.route(libraryChunk(), (route) => route.abort());
    await page.goto('/zh-tw');
    await expect(page.getByRole('heading', { name: '載入沒有完成，請重新整理' })).toBeVisible();
    await expect(page.getByRole('button', { name: '重新整理' })).toBeVisible();
    await expect(banner(page)).toContainText('你在 LINE 裡打開了這頁');
    await expect(banner(page).getByRole('link', { name: '用瀏覽器開啟' })).toBeVisible();
    await expect(banner(page).getByRole('button', { name: '繼續在這裡做' })).toHaveCount(0);
  });
});

test('asks for a reload when the video library does not load, and then works', async ({ page }) => {
  let offline = true;
  let requests = 0;
  // The network is down for this chunk until the reload. One lost request would not show: the loader of the
  // built site tries a chunk a second time by itself.
  await page.route(libraryChunk(), (route) => {
    requests++;
    return offline ? route.abort() : route.continue();
  });
  await page.goto('/zh-tw');
  await expect(page.getByRole('heading', { name: '載入沒有完成，請重新整理' })).toBeVisible();
  // Nothing that blames the browser or sends people to another one.
  await expect(page.getByRole('heading', { name: '這個瀏覽器無法製作影片' })).toHaveCount(0);
  await expect(page.getByRole('listitem')).toHaveCount(0);
  await expect(page.getByText(/Safari/)).toHaveCount(0);
  await expect(pickButton(page)).toHaveCount(0);
  const lost = requests;
  expect(lost).toBeGreaterThan(0);

  offline = false;
  await page.getByRole('button', { name: '重新整理' }).click();
  await pickPhotos(page, await makePhotos(page, SEVEN));
  await startExport(page, 1080);
  await expect(downloadLink(page)).toBeVisible({ timeout: 90_000 });
  expect(requests).toBeGreaterThan(lost);
});

// The videos made before.

test.describe('history', () => {
  test.beforeEach(async ({ page }) => {
    // On the iPhone project this sheet would cover the home page after the first video.
    await page.addInitScript(() => localStorage.setItem('pw1.homeScreenSheetDismissed', '1'));
  });

  /** Two frames of the finished video on screen, to tell whether another is the same video. */
  const pictures = async (page: Page) =>
    framePictures(page, (await downloadLink(page).getAttribute('href'))!, [40, 200]);

  /** The share of pixels in which two pictures of one size differ. */
  const differing = (page: Page, a: Buffer, b: Buffer) =>
    page.evaluate(
      async (images) => {
        const [one, two] = await Promise.all(
          images.map(async (base64) => {
            const image = new Image();
            image.src = `data:image/png;base64,${base64}`;
            await image.decode();
            const canvas = document.createElement('canvas');
            canvas.width = image.width;
            canvas.height = image.height;
            const ctx = canvas.getContext('2d')!;
            ctx.drawImage(image, 0, 0);
            return ctx.getImageData(0, 0, image.width, image.height).data;
          }),
        );
        let apart = 0;
        for (let i = 0; i < one!.length; i += 4) {
          if ([0, 1, 2].some((k) => Math.abs(one![i + k]! - two![i + k]!) > 25)) apart++;
        }
        return apart / (one!.length / 4);
      },
      [a.toString('base64'), b.toString('base64')],
    );

  test('lists a video after a reload, reopens it as it was, and re-exports into the same record', async ({
    page,
  }) => {
    await page.goto('/zh-tw');
    await expect(make(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { name: '我做過的影片' })).toHaveCount(0);
    await pickSix(page);

    await openPhotos(page);
    await moveFirstRight(page);
    const made = await tiles(page);
    await closePhotos(page);
    await page.getByRole('button', { name: '標題' }).click();
    await titleField(page).fill('家庭旅行');
    await subtitleField(page).fill('從 1 月到 12 月');
    await page.getByRole('button', { name: '完成' }).click();
    await makeVideo(page);
    const first = await pictures(page);
    await expect(notice(page)).toHaveCount(0);
    // The row is there once the video is kept, which the done screen does not wait for.
    await startNew(page);
    await expect(rows(page)).toHaveCount(1);

    await page.reload();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText('家庭旅行');
    await expect(rows(page)).toContainText(/\d{1,2}\/\d{1,2} · 6 張 · 畫中畫/);
    await expect(page.getByText('最多保留 10 支')).toBeVisible();
    await expect(page.getByText(/紀錄只存在這台裝置的這個瀏覽器.*7 天.*加到主畫面/)).toBeVisible();
    // The templates stay above the list.
    await expect(page.getByTestId('template-card')).toHaveCount(8);
    // The cover is the first photo of the video, which is now the second one picked.
    const corner = await rows(page)
      .locator('img')
      .evaluate(async (image: HTMLImageElement) => {
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = 1;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(image, 2, 2, 1, 1, 0, 0, 1, 1);
        return Array.from(ctx.getImageData(0, 0, 1, 1).data.slice(0, 3));
      });
    const second = [1, 3, 5].map((i) => parseInt(PHOTOS[1]!.color.slice(i, i + 2), 16));
    corner.forEach((value, i) => expect(Math.abs(value - second[i]!)).toBeLessThan(12));

    await openRow(page);
    await expect(page.getByRole('button', { name: '畫中畫', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await openPhotos(page);
    expect(await tiles(page)).toEqual(made);
    await closePhotos(page);
    await page.getByRole('button', { name: '標題' }).click();
    await expect(titleField(page)).toHaveValue('家庭旅行');
    await expect(subtitleField(page)).toHaveValue('從 1 月到 12 月');
    await page.getByRole('button', { name: '完成' }).click();

    // Unchanged, it is the same video: the same photos in the same places.
    await makeVideo(page);
    const again = await pictures(page);
    for (const frame of ['40', '200']) expect(await differing(page, again[frame]!, first[frame]!)).toBeLessThan(0.002);

    // A photo added, and later one removed: still one row, with the number of photos now in it.
    await backToEdit(page);
    const [extra] = await makePhotos(page, [{ width: 600, height: 600, color: '#444444' }]);
    await pickPhotos(page, [extra!], '加素材');
    await expect(page.getByText('7 張照片')).toBeVisible();
    await makeVideo(page);
    await startNew(page);
    await expect(rows(page)).toHaveText([/7 張/]);

    await openRow(page);
    await openPhotos(page);
    const seven = await tiles(page);
    expect(seven.slice(0, 6)).toEqual(made);
    await page.getByRole('button', { name: '刪除第 1 個素材' }).click();
    await closePhotos(page);
    await makeVideo(page);
    await startNew(page);
    await expect(rows(page)).toHaveText([/6 張/]);

    await page.reload();
    await expect(rows(page)).toHaveText([/6 張/]);
    await openRow(page);
    await openPhotos(page);
    expect(await tiles(page)).toEqual(seven.slice(1));
  });

  test('reopens a video made with a retired template as it was', async ({ page }) => {
    await page.goto('/zh-tw');
    await pickSix(page);
    await makeVideo(page);
    await startNew(page);
    await expect(rows(page)).toHaveCount(1);

    // As a video made with a template no longer offered would have left it. It opens drawn with that one.
    await openSavedAs(page, 'polaroid');
    await page.getByRole('button', { name: '標題' }).click();
    await expect(subtitleField(page)).toHaveValue('我的這一年');
    await page.getByRole('button', { name: '完成' }).click();
    const [extra] = await makePhotos(page, [{ width: 600, height: 600, color: '#444444' }]);
    await pickPhotos(page, [extra!], '加素材');
    await makeVideo(page);

    // Kept in the same row, with its template.
    await startNew(page);
    await expect(rows(page)).toHaveText([/7 張 · 拍立得/]);
    await page.reload();
    await expect(rows(page)).toHaveCount(1);
    await openRow(page);
    await expect(page.getByTestId('preview-canvas')).toHaveAttribute('data-template', 'polaroid');
    await page.getByRole('button', { name: '標題' }).click();
    await expect(subtitleField(page)).toHaveValue('我的這一年');
  });

  test('deletes a video after asking', async ({ page }, testInfo) => {
    await page.goto('/zh-tw');
    await pickSix(page);
    await makeVideo(page);
    await startNew(page);
    await expect(rows(page)).toHaveCount(1);
    await pickSix(page);
    await page.getByRole('button', { name: '標題' }).click();
    await titleField(page).fill('第二支');
    await page.getByRole('button', { name: '完成' }).click();
    await makeVideo(page);
    await startNew(page);
    await expect(rows(page)).toHaveCount(2);
    // Newest first.
    await expect(rows(page).first()).toContainText('第二支');

    // The steps for the Home Screen are offered where they apply: Safari on an iPhone.
    const howTo = page.getByRole('button', { name: '怎麼加到主畫面？' });
    if (testInfo.project.name === 'webkit') {
      await howTo.click();
      const sheet = page.getByRole('dialog', { name: '加到主畫面，紀錄不會不見' });
      await expect(sheet).toBeVisible();
      await sheet.getByRole('button', { name: '知道了' }).click();
      await expect(sheet).toHaveCount(0);
    } else await expect(howTo).toHaveCount(0);

    const remove = page.getByRole('button', { name: '刪除「2026」' });
    await remove.click();
    const question = page.getByRole('alertdialog', { name: '刪除這筆紀錄？' });
    await expect(question).toHaveAccessibleDescription('照片和設定會一起清掉。');
    await answer(page, '取消');
    await expect(question).toHaveCount(0);
    await expect(rows(page)).toHaveCount(2);

    await remove.click();
    await answer(page, '刪除');
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toContainText('第二支');
    // Gone for good.
    await page.reload();
    await expect(rows(page)).toHaveCount(1);

    await page.getByRole('button', { name: '刪除「第二支」' }).click();
    await answer(page, '刪除');
    await expect(rows(page)).toHaveCount(0);
    // The templates stay on the page when the list is empty.
    await expect(page.getByTestId('template-card')).toHaveCount(8);
    await page.reload();
    await expect(page.getByRole('button', { name: '選取照片或影片' })).toBeEnabled();
    await expect(rows(page)).toHaveCount(0);
  });

  test('keeps the last 10 of 11 videos', async ({ page }) => {
    test.setTimeout(5 * 60_000);
    await page.goto('/zh-tw');
    const files = await makePhotos(page, SEVEN);
    const ids: string[] = [];
    for (let i = 0; i < 11; i++) {
      await pickPhotos(page, files);
      await makeVideo(page);
      await startNew(page);
      // The newest row is this video once its save is done.
      await expect
        .poll(async () => ids.includes((await rows(page).first().getAttribute('data-project-id')) ?? ids[0] ?? ''))
        .toBe(false);
      await expect(rows(page)).toHaveCount(Math.min(i + 1, 10));
      ids.push((await rows(page).first().getAttribute('data-project-id'))!);
    }
    expect(new Set(ids).size).toBe(11);

    await page.reload();
    await expect(rows(page)).toHaveCount(10);
    const kept = ids.slice(1);
    expect(await rows(page).evaluateAll((items) => items.map((item) => item.getAttribute('data-project-id')))).toEqual(
      [...kept].reverse(),
    );
  });

  test('keeps the video and writes nothing partial when storage is full', async ({ page }, testInfo) => {
    // A full store, as the browser's own `put` would report it: thrown at once, or by aborting the transaction.
    // Either way it happens after some photos of the batch have already been queued.
    await page.addInitScript(() => {
      const put = IDBObjectStore.prototype.put;
      const written = new WeakMap<IDBTransaction, number>();
      IDBObjectStore.prototype.put = function (...args: Parameters<typeof put>) {
        const full = (window as unknown as { __full?: 'throw' | 'abort' }).__full;
        if (!full || this.name !== 'photos') return put.apply(this, args);
        const count = (written.get(this.transaction) ?? 0) + 1;
        written.set(this.transaction, count);
        // The third photo of the save.
        if (count !== 3) return put.apply(this, args);
        const quota = () => new DOMException('injected', 'QuotaExceededError');
        if (full === 'throw') throw quota();
        const tx = this.transaction;
        const request = put.apply(this, args);
        queueMicrotask(() => {
          Object.defineProperty(tx, 'error', { get: quota });
          tx.abort();
        });
        return request;
      };
    });
    const setFull = (full: '' | 'throw' | 'abort') =>
      page.evaluate((full) => Object.assign(window, { __full: full }), full);
    const warning = notice(page);

    const retitle = async (title: string) => {
      await page.getByRole('button', { name: '標題' }).click();
      await titleField(page).fill(title);
      await page.getByRole('button', { name: '完成' }).click();
    };

    await page.goto('/zh-tw');
    await pickSix(page);
    await makeVideo(page);
    await startNew(page);
    await expect(rows(page)).toHaveCount(1);

    // A new video.
    await setFull('throw');
    await pickSix(page);
    await makeVideo(page);
    await expect(warning).toContainText('影片已做好，紀錄已滿');
    // The video itself is whole.
    const downloading = page.waitForEvent('download');
    await downloadLink(page).click();
    const file = testInfo.outputPath('video.mp4');
    await (await downloading).saveAs(file);
    expect((await probeMp4(await readFile(file))).frames).toBe(300);
    // Nothing of it is listed, and the earlier one still opens with its photos.
    await page.reload();
    await expect(rows(page)).toHaveCount(1);
    await openRow(page);
    await expect(page.getByRole('button', { name: '7 個素材', exact: true })).toBeVisible();

    // A change to a kept video: the earlier save stays as it was.
    await retitle('新的一句');
    await setFull('abort');
    await makeVideo(page);
    await expect(warning).toContainText('影片已做好，紀錄已滿');
    await page.reload();
    await expect(rows(page)).toHaveCount(1);
    await expect(rows(page)).toHaveText([/2026/]);
    await openRow(page);
    await expect(page.getByRole('button', { name: '7 個素材', exact: true })).toBeVisible();

    // With room again the change is kept, and there is no warning.
    await retitle('新的一句');
    await makeVideo(page);
    await startNew(page);
    await expect(rows(page)).toHaveText([/新的一句/]);
    await expect(rows(page)).toHaveCount(1);
    await expect(warning).toHaveCount(0);
  });

  test('says when a video cannot be opened, takes its row away, and opens the others', async ({ page }) => {
    await page.goto('/zh-tw');
    await pickSix(page);
    await makeVideo(page);
    await startNew(page);
    await expect(rows(page)).toHaveCount(1);
    // A second record, newer, as a damaged one would look: one of its photos is not a picture any more.
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          const open = indexedDB.open('pw1');
          open.onsuccess = () => {
            const tx = open.result.transaction(['projects', 'photos'], 'readwrite');
            const projects = tx.objectStore('projects');
            const photos = tx.objectStore('photos');
            projects.getAll().onsuccess = (event) => {
              const [record] = (event.target as IDBRequest).result;
              projects.put({ ...record, id: 'damaged', title: '壞掉的', updatedAt: record.updatedAt + 1 });
              photos.getAll().onsuccess = (event) => {
                for (const row of (event.target as IDBRequest).result) {
                  const third = row.photoId === record.photos[2].id;
                  photos.put({ ...row, projectId: 'damaged', ...(third && { large: 'gone' }) });
                }
              };
            };
            tx.oncomplete = () => resolve();
          };
        }),
    );
    await page.reload();
    await expect(rows(page)).toHaveCount(2);

    await openRow(page);
    await expect(notice(page)).toContainText('這筆紀錄打不開');
    await expect(rows(page)).toHaveCount(1);
    await openRow(page);
    await expect(page.getByRole('button', { name: '7 個素材', exact: true })).toBeVisible();
  });

  test('says when history cannot be opened, and still makes the video', async ({ page }) => {
    await page.addInitScript(() => {
      IDBFactory.prototype.open = () => {
        throw new DOMException('injected', 'SecurityError');
      };
    });
    await page.goto('/zh-tw');
    await expect(notice(page)).toContainText('這個瀏覽器沒辦法儲存紀錄');
    await expect(page.getByTestId('template-card')).toHaveCount(8);

    await pickSix(page);
    await makeVideo(page);
    await expect(notice(page)).toContainText('影片已做好，但這次沒能存進紀錄');
    await expect(downloadLink(page)).toHaveAttribute('href', /^blob:/);
    await startNew(page);
    await expect(notice(page)).toContainText('這個瀏覽器沒辦法儲存紀錄');
    await expect(rows(page)).toHaveCount(0);
  });

  test('says so when a video cannot be deleted, and keeps it', async ({ page }) => {
    await page.addInitScript(() => {
      const remove = IDBObjectStore.prototype.delete;
      IDBObjectStore.prototype.delete = function (key) {
        // The second of the two deletes, so the first must be rolled back.
        if ((window as unknown as { __locked?: boolean }).__locked && this.name === 'photos') {
          throw new DOMException('injected', 'UnknownError');
        }
        return remove.call(this, key);
      };
    });
    await page.goto('/zh-tw');
    await pickSix(page);
    await makeVideo(page);
    await startNew(page);
    await expect(rows(page)).toHaveCount(1);

    const lock = (locked: boolean) =>
      page.evaluate((locked) => void Object.assign(window, { __locked: locked }), locked);
    const remove = async () => {
      await page.getByRole('button', { name: '刪除「2026」' }).click();
      await page.getByRole('alertdialog').getByRole('button', { name: '刪除', exact: true }).click();
    };
    await lock(true);
    await remove();
    await expect(notice(page)).toContainText('沒能刪除，這筆紀錄還在');
    await expect(rows(page)).toHaveCount(1);
    // Nothing was half deleted: after a reload the video is listed and opens with all its photos.
    await page.reload();
    await expect(rows(page)).toHaveCount(1);
    await openRow(page);
    await expect(page.getByRole('button', { name: '7 個素材', exact: true })).toBeVisible();

    await page.goto('/zh-tw');
    await lock(true);
    await remove();
    await expect(notice(page)).toContainText('沒能刪除，這筆紀錄還在');
    await lock(false);
    await remove();
    await expect(rows(page)).toHaveCount(0);
    await expect(notice(page)).toHaveCount(0);
  });
});
import { withExport } from './helpers/with-export';
