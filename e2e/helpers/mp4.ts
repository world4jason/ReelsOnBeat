import { type Browser, type Page, test as base } from '@playwright/test';
import { BufferSource, Input, MP4 } from 'mediabunny';

/** Reads the container in Node. No decoding, so no WebCodecs is needed. */
export async function probeMp4(bytes: Buffer) {
  const input = new Input({ source: new BufferSource(bytes), formats: [MP4] });
  const video = (await input.getPrimaryVideoTrack())!;
  return {
    codec: await video.getCodec(),
    fullRange: (await video.getColorSpace()).fullRange,
    width: await video.getDisplayWidth(),
    height: await video.getDisplayHeight(),
    durationSec: await input.computeDuration(),
    frames: (await video.computePacketStats()).packetCount,
    audio: await input.getPrimaryAudioTrack(),
  };
}

export type Box = { x: number; y: number; width: number; height: number };

/** Puts Mediabunny where the page can import it from, and gives that address. */
async function serveMediabunny(page: Page) {
  const moduleUrl = '/__test/mediabunny.mjs';
  await page.route(`**${moduleUrl}`, (route) =>
    route.fulfill({ path: 'node_modules/mediabunny/dist/bundles/mediabunny.min.mjs', contentType: 'text/javascript' }),
  );
  return moduleUrl;
}

/**
 * Decodes frames with the browser's own decoder and returns, for each timestamp,
 * the luminance spread and mean colour of each box.
 */
export async function sampleFrames(page: Page, videoUrl: string, timestamps: number[], boxes: Record<string, Box>) {
  const moduleUrl = await serveMediabunny(page);
  return page.evaluate(
    async ({ moduleUrl, videoUrl, timestamps, boxes }) => {
      const mb: typeof import('mediabunny') = await import(moduleUrl);
      const blob = await (await fetch(videoUrl)).blob();
      const input = new mb.Input({ source: new mb.BlobSource(blob), formats: [mb.MP4] });
      const sink = new mb.CanvasSink((await input.getPrimaryVideoTrack())!);
      const frames: Record<string, { stddev: number; rgb: number[] }>[] = [];
      for (const timestamp of timestamps) {
        const { canvas } = (await sink.getCanvas(timestamp))!;
        const ctx = canvas.getContext('2d') as CanvasRenderingContext2D;
        const stats = Object.entries(boxes).map(([name, box]) => {
          const { data } = ctx.getImageData(box.x, box.y, box.width, box.height);
          const count = data.length / 4;
          const rgb = [0, 0, 0];
          let sum = 0;
          let squares = 0;
          for (let i = 0; i < data.length; i += 4) {
            const luma = 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!;
            sum += luma;
            squares += luma * luma;
            for (let c = 0; c < 3; c++) rgb[c]! += data[i + c]! / count;
          }
          const stddev = Math.sqrt(Math.max(0, squares / count - (sum / count) ** 2));
          return [name, { stddev, rgb: rgb.map(Math.round) }];
        });
        frames.push(Object.fromEntries(stats));
      }
      return frames;
    },
    { moduleUrl, videoUrl, timestamps, boxes },
  );
}

/** The frames numbered in `keep`, as 180x320 PNGs. Only what each of them needs is decoded. */
export async function framePictures(page: Page, videoUrl: string, keep: readonly number[]) {
  const moduleUrl = await serveMediabunny(page);
  const pictures = await page.evaluate(
    async ({ moduleUrl, videoUrl, keep }) => {
      const mb: typeof import('mediabunny') = await import(moduleUrl);
      const blob = await (await fetch(videoUrl)).blob();
      const input = new mb.Input({ source: new mb.BlobSource(blob), formats: [mb.MP4] });
      const sink = new mb.CanvasSink((await input.getPrimaryVideoTrack())!);
      const picture = document.createElement('canvas');
      picture.width = 180;
      picture.height = 320;
      const ctx = picture.getContext('2d', { willReadFrequently: true })!;
      const pictures: Record<number, string> = {};
      for (const frame of keep) {
        // The middle of the frame, at 30 frames a second.
        const { canvas } = (await sink.getCanvas((frame + 0.5) / 30))!;
        ctx.drawImage(canvas, 0, 0, 180, 320);
        pictures[frame] = picture.toDataURL('image/png').split(',')[1]!;
      }
      return pictures;
    },
    { moduleUrl, videoUrl, keep },
  );
  return Object.fromEntries(Object.entries(pictures).map(([frame, base64]) => [frame, Buffer.from(base64, 'base64')]));
}

/**
 * Decodes every frame of the file, in order, and tells for each one:
 * - `spread`: the standard deviation of its brightness, near 0 for a blank picture;
 * - `shares`: for each of `colours`, the share of the picture that has it;
 * - `change`: how far the picture is from the one that began the present still stretch. A frame further than
 *   `still` from it begins a new stretch.
 * `pictures` are the frames numbered in `keep`, as 180x320 PNGs.
 */
export async function scanVideo(
  page: Page,
  videoUrl: string,
  { colours, keep, still }: { colours: readonly (readonly number[])[]; keep: readonly number[]; still: number },
) {
  const moduleUrl = await serveMediabunny(page);
  const { frames, pictures } = await page.evaluate(
    async ({ moduleUrl, videoUrl, colours, keep, still }) => {
      const mb: typeof import('mediabunny') = await import(moduleUrl);
      const blob = await (await fetch(videoUrl)).blob();
      const input = new mb.Input({ source: new mb.BlobSource(blob), formats: [mb.MP4] });
      const sink = new mb.CanvasSink((await input.getPrimaryVideoTrack())!);
      const scaled = (width: number, height: number) => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        return canvas.getContext('2d', { willReadFrequently: true })!;
      };
      const small = scaled(90, 160);
      const picture = scaled(180, 320);
      const frames: { spread: number; shares: number[]; change: number }[] = [];
      const pictures: Record<number, string> = {};
      let anchor: Uint8ClampedArray | null = null;
      for await (const { canvas } of sink.canvases()) {
        if (keep.includes(frames.length)) {
          picture.drawImage(canvas, 0, 0, 180, 320);
          pictures[frames.length] = picture.canvas.toDataURL('image/png').split(',')[1]!;
        }
        small.drawImage(canvas, 0, 0, 90, 160);
        const { data } = small.getImageData(0, 0, 90, 160);
        const count = data.length / 4;
        const hits = colours.map(() => 0);
        let sum = 0;
        let squares = 0;
        let apart = 0;
        for (let i = 0; i < data.length; i += 4) {
          const luma = 0.2126 * data[i]! + 0.7152 * data[i + 1]! + 0.0722 * data[i + 2]!;
          sum += luma;
          squares += luma * luma;
          for (const [c, colour] of colours.entries()) {
            if (colour.every((value, k) => Math.abs(data[i + k]! - value) <= 16)) hits[c]!++;
          }
          if (anchor) for (let k = 0; k < 3; k++) apart += Math.abs(data[i + k]! - anchor[i + k]!);
        }
        const change = anchor ? apart / (3 * count) : 255;
        if (change > still) anchor = data;
        frames.push({
          spread: Math.sqrt(Math.max(0, squares / count - (sum / count) ** 2)),
          shares: hits.map((hit) => hit / count),
          change,
        });
      }
      return { frames, pictures };
    },
    { moduleUrl, videoUrl, colours, keep, still },
  );
  return {
    frames,
    pictures: Object.fromEntries(Object.entries(pictures).map(([frame, base64]) => [frame, Buffer.from(base64, 'base64')])),
  };
}

/** `player` is a Chromium, started at most once in a worker: the running one in the Chromium project. */
export const test = base.extend<object, { player: Browser }>({
  player: [
    async ({ browser, playwright }, use) => {
      if (browser.browserType().name() === 'chromium') return use(browser);
      const own = await playwright.chromium.launch();
      await use(own);
      await own.close();
    },
    { scope: 'worker' },
  ],
});

/**
 * Samples a file the way a player that obeys the container's colour description shows it.
 * Chromium does; WebKit's decoder ignores that box, so it cannot tell a wrong label from a right one.
 */
export async function sampleInChromium(
  player: Browser,
  baseURL: string,
  bytes: Buffer,
  timestamps: number[],
  boxes: Record<string, Box>,
) {
  const context = await player.newContext({ baseURL });
  try {
    const page = await context.newPage();
    await page.route('**/__test/video.mp4', (route) => route.fulfill({ body: bytes, contentType: 'video/mp4' }));
    await page.goto('/zh-tw');
    return await sampleFrames(page, '/__test/video.mp4', timestamps, boxes);
  } finally {
    await context.close();
  }
}

/** A short camera input with a hard colour change. The output must contain both halves. */
export async function colourClip(page: Page, switchAtFrame = 30, durationSeconds = 2) {
  const moduleUrl = await serveMediabunny(page);
  const bytes = await page.evaluate(async ({ url, switchAtFrame, durationSeconds }) => {
    const mb: typeof import('mediabunny') = await import(url);
    const canvas = document.createElement('canvas');
    canvas.width = 180;
    canvas.height = 320;
    const ctx = canvas.getContext('2d')!;
    const output = new mb.Output({ target: new mb.BufferTarget(), format: new mb.Mp4OutputFormat() });
    const source = new mb.CanvasSource(canvas, { codec: 'avc', bitrate: 400_000 });
    output.addVideoTrack(source, { frameRate: 30 });
    await output.start();
    for (let i = 0; i < Math.ceil(durationSeconds * 30); i++) {
      const frameDuration = Math.min(1 / 30, durationSeconds - i / 30);
      if (frameDuration <= 0) break;
      ctx.fillStyle = i < switchAtFrame ? '#0000ff' : '#00ff00';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await source.add(i / 30, frameDuration);
    }
    await output.finalize();
    return [...new Uint8Array(output.target.buffer!)];
  }, { url: moduleUrl, switchAtFrame, durationSeconds });
  return { name: 'moving.mp4', mimeType: 'video/mp4', buffer: Buffer.from(bytes) };
}
