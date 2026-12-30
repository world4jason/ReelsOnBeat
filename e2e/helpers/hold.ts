import type { Page } from '@playwright/test';

/** Faults that stop the app in a passing state, switched on from the test through `window.__hold`. */
export type Hold = 'reading' | 'encoding' | 'error' | 'undo' | null;

/** Call before the first `goto`, then `hold` to switch a fault on or off. */
export const installHolds = (page: Page) =>
  page.addInitScript(() => {
    const held = () => (window as unknown as { __hold?: string }).__hold;
    const decode = window.createImageBitmap;
    window.createImageBitmap = ((source: ImageBitmapSource) =>
      held() === 'reading' && source instanceof File && source.name === 'photo-4.jpg'
        ? new Promise<ImageBitmap>(() => {})
        : decode(source)) as typeof createImageBitmap;
    // The undo offer stays. A toast lasts six seconds too, so one shown while this hold is on stays with it.
    const later = window.setTimeout;
    window.setTimeout = ((handler: TimerHandler, ms?: number, ...rest: unknown[]) =>
      held() === 'undo' && ms === 6000 ? 0 : later(handler, ms, ...rest)) as typeof setTimeout;
    const stalled = new WeakSet<VideoEncoder>();
    const { encode } = VideoEncoder.prototype;
    const queueSize = Object.getOwnPropertyDescriptor(VideoEncoder.prototype, 'encodeQueueSize')!;
    VideoEncoder.prototype.encode = function (frame, options) {
      const number = Math.round((frame.timestamp * 30) / 1e6);
      if (held() === 'error' && number >= 40) throw new DOMException('injected', 'EncodingError');
      // Swallowed from the middle on, and the queue then reads as full, so the percentage stops there.
      if (held() === 'encoding' && number >= 150) stalled.add(this);
      else encode.call(this, frame, options);
    };
    Object.defineProperty(VideoEncoder.prototype, 'encodeQueueSize', {
      configurable: true,
      get() {
        return stalled.has(this as VideoEncoder) ? 100 : queueSize.get!.call(this);
      },
    });
  });

export const hold = (page: Page, what: Hold) =>
  page.evaluate((what) => void Object.assign(window, { __hold: what }), what);
