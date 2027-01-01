import { untilAborted } from '../core/abort';
import { FPS } from '../core/timeline';
import { BitmapCache } from '../media/bitmap-cache';
import { type PhotoId, type Scene, stageFor, type Template, type Tier } from '../templates/contract';
import { loadCanvasFonts } from '../templates/shared/draw';
import { assetSchedule } from './asset-schedule';
import { renderFrame } from './compositor';

/**
 * `covered`: something is in front, so time stops but the picture stays current.
 * `frozen`: an export is running. Nothing is drawn and no photo stays decoded.
 */
export type Hold = 'none' | 'covered' | 'frozen';

// A lost decoder callback must not own the only preview draw indefinitely.
const PREVIEW_DECODE_TIMEOUT_MS = 1500;

/** Plays a scene on a canvas at half the logical size. Frames may be dropped here; the export drops none. */
export class PreviewPlayer {
  private ctx: CanvasRenderingContext2D;
  private cache: BitmapCache;
  private scene: Scene | null = null;
  private tpl: Template | null = null;
  private schedule: ReturnType<typeof assetSchedule> | null = null;
  private fontReady = false;
  private frame = 0;
  private playing = true;
  private looping = true;
  private hold: Hold = 'none';
  /** Changes whenever a draw in flight becomes stale. */
  private generation = 0;
  /** Ends the wait of the draw in flight: a decode that never settles must not stop every later draw. */
  private pending: AbortController | null = null;
  private pendingVideoIds?: Set<PhotoId>;
  private busy = false;
  private again = false;
  private raf = 0;
  private frameClock: (() => number | undefined) | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    blobOf: (id: PhotoId, tier: Tier, sample?: number) => Blob | Promise<Blob>,
    private onFrame: (frame: number, total: number) => void,
    private onDrawn?: (frame: number) => void,
    private onEnded?: () => void,
    videoOf?: ConstructorParameters<typeof BitmapCache>[1],
  ) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.cache = new BitmapCache(blobOf, videoOf);
  }

  private get total() {
    return this.schedule?.total ?? 1;
  }

  setScene(scene: Scene, tpl: Template) {
    this.scene = scene;
    this.tpl = tpl;
    this.schedule = assetSchedule(tpl, scene, this.looping);
    this.drop();
    this.cache.retain(new Set(scene.photos.map((photo) => photo.id)));
    this.moveTo(this.frame % this.total);
    this.run();
  }

  setPlaying(playing: boolean) {
    if (playing && !this.looping && this.frame >= this.total - 1) this.moveTo(0);
    this.playing = playing;
    this.run();
  }

  setLooping(looping: boolean) {
    if (this.looping === looping) return;
    this.looping = looping;
    if (this.tpl && this.scene) this.schedule = assetSchedule(this.tpl, this.scene, looping);
  }

  /** Follows a synchronized media clock while it is playing, then falls back to RAF. */
  setFrameClock(clock: (() => number | undefined) | null) {
    this.frameClock = clock;
    this.run();
  }

  setHold(hold: Hold) {
    if (hold === this.hold) return;
    this.hold = hold;
    if (hold === 'frozen') {
      this.drop();
      // The export decodes its own photos.
      this.cache.clear();
    } else void this.draw();
    this.run();
  }

  seek(frame: number) {
    this.drop();
    this.moveTo(Math.min(this.total - 1, Math.max(0, frame)));
    this.run();
  }

  destroy() {
    this.drop();
    this.hold = 'frozen';
    cancelAnimationFrame(this.raf);
    this.cache.clear();
  }

  private drop() {
    this.generation++;
    this.pending?.abort();
  }

  private moveTo(frame: number) {
    // A slow 4K frame must not hold up a later cut. Keep continuous reads
    // within the same clip so a decoder slower than display refresh can finish.
    if (this.pendingVideoIds && !this.schedule?.at(frame).some(req => this.pendingVideoIds!.has(req.id))) {
      this.drop();
    }
    this.frame = frame;
    this.onFrame(frame, this.total);
    void this.draw();
  }

  /** Restarts the clock from the frame shown now. */
  private run() {
    cancelAnimationFrame(this.raf);
    if (!this.playing || this.hold !== 'none' || !this.scene) return;
    const from = this.frame;
    let startedAt: number | null = null;
    let previous: number | null = null;
    let refresh = 1000 / 60;
    const tick = (now: number) => {
      startedAt ??= now;
      // Sample at the centre of this display interval. Timestamp rounding at a frame
      // boundary would otherwise alternate one and three refreshes on a 60 Hz display.
      const interval = now - (previous ?? now);
      previous = now;
      if (interval > 0 && interval <= 1000 / FPS + 1) refresh += (interval - refresh) * 0.25;
      const elapsed = now - startedAt + refresh / 2;
      const clockFrame = this.frameClock?.();
      const rawNext = clockFrame === undefined
        ? from + Math.floor((elapsed * FPS) / 1000)
        : clockFrame;
      if (!this.looping && rawNext >= this.total) {
        if (this.frame !== this.total - 1) this.moveTo(this.total - 1);
        this.playing = false;
        this.raf = 0;
        this.onEnded?.();
        return;
      }
      const next = this.looping ? rawNext % this.total : rawNext;
      if (next !== this.frame) this.moveTo(next);
      this.raf = requestAnimationFrame(tick);
    };
    this.raf = requestAnimationFrame(tick);
  }

  /** One draw at a time, so the cache never drops a bitmap that is about to be drawn. */
  private async draw() {
    if (this.busy) {
      this.again = true;
      return;
    }
    this.busy = true;
    let retried = false;
    do {
      this.again = false;
      const { scene, tpl, schedule, frame, generation } = this;
      if (!scene || !tpl || !schedule || this.hold === 'frozen' || scene.photos.length === 0) break;
      const pending = (this.pending = new AbortController());
      let timer: number | undefined;
      let timedOut = false;
      try {
        // Text measured before its font arrives would differ from the export.
        if (!this.fontReady) {
          await untilAborted(loadCanvasFonts(), pending.signal);
          this.fontReady = true;
        }
        const requests = schedule.at(frame);
        if (requests.some(req => req.sample !== undefined)) {
          this.pendingVideoIds = new Set(requests.filter(req => req.sample !== undefined).map(req => req.id));
        }
        timer = window.setTimeout(() => {
          if (pending.signal.aborted) return;
          timedOut = true;
          pending.abort();
          // A stalled prefetch can also block a seek on the same reader.
          this.cache.clear();
        }, PREVIEW_DECODE_TIMEOUT_MS);
        const assets = await this.cache.ensure(requests, pending.signal);
        if (generation !== this.generation) {
          this.again = true;
          continue;
        }
        renderFrame(this.ctx, frame, scene, tpl, assets, this.canvas.width / stageFor(tpl).width);
        this.canvas.dataset.frame = String(frame);
        this.canvas.dataset.template = tpl.id;
        this.onDrawn?.(frame);
        // During import, pause or a slow draw the next request may already
        // have changed. Never queue a speculative decode behind the playhead.
        this.cache.prefetch(this.playing && this.hold === 'none' && !this.again ? schedule.upcoming(frame) : []);
      } catch (error) {
        // Dropped on purpose: go round again with what is current.
        if (timedOut) {
          this.again ||= !retried;
          retried = true;
        } else if (pending.signal.aborted) this.again = true;
        else console.error(error);
      } finally {
        window.clearTimeout(timer);
        this.pendingVideoIds = undefined;
        this.pending = null;
      }
    } while (this.again);
    this.busy = false;
  }
}
