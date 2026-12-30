import { FPS } from '../core/timeline';
import { previewCanvasSize, takeFirstPreviewFrame } from './preview-frame';

/** Sequential, bounded-memory decoding of one source video. */
export class VideoFrameReader {
  private input?: import('mediabunny').Input;
  private sink?: import('mediabunny').CanvasSink;
  private firstTimestamp = 0;
  private duration = 0;
  private iterator?: AsyncGenerator<import('mediabunny').WrappedCanvas, void, unknown>;
  private sparseIterator?: AsyncGenerator<import('mediabunny').WrappedCanvas | null, void, unknown>;
  private sparseSampleIndex = -1;
  private current?: import('mediabunny').WrappedCanvas;
  private pending?: import('mediabunny').WrappedCanvas;
  private lastTime = -Infinity;
  private highRatePreview = false;
  private queue: Promise<void> = Promise.resolve();
  private active = 0;
  private closed = false;

  constructor(
    private readonly source: Blob,
    private readonly samples: number,
    private readonly sourceSeconds: number,
    private readonly maxShortEdge?: number,
  ) {}

  get busy() { return this.active > 0; }

  getFrame(sample: number, signal?: AbortSignal): Promise<ImageBitmap> {
    this.active++;
    const result = this.queue.then(() => this.readFrame(sample, signal));
    this.queue = result.then(() => undefined, () => undefined);
    return result.finally(() => { this.active--; });
  }

  private check(signal?: AbortSignal) {
    if (this.closed) throw new Error('Video decoder was closed');
    if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }

  private async open(signal?: AbortSignal) {
    if (this.sink) return;
    this.check(signal);
    const { Input, BlobSource, ALL_FORMATS, CanvasSink } = await import('mediabunny');
    this.check(signal);
    const input = new Input({ source: new BlobSource(this.source), formats: ALL_FORMATS });
    this.input = input;
    try {
      const track = await input.getPrimaryVideoTrack();
      if (!track) throw new Error('Video has no decodable video track');
      this.check(signal);
      const [firstTimestamp, duration, width, height] = await Promise.all([
        track.getFirstTimestamp(),
        track.computeDuration(),
        track.getDisplayWidth(),
        track.getDisplayHeight(),
      ]);
      this.firstTimestamp = firstTimestamp;
      this.duration = Math.min(duration, this.sourceSeconds);
      if (!(this.duration > 0)) throw new Error('Video has no duration');
      // High-rate preview clips need only the sampled 30 fps frames. Mediabunny's
      // sparse timestamp iterator skips Canvas conversion for the intervening frames.
      if (this.maxShortEdge === undefined) {
        const metrics = await track.computeFrameRateMetrics({ targetPacketCount: 32 }).catch(() => undefined);
        this.highRatePreview = !!metrics && metrics.bestGuessFrameRate > FPS;
      }
      this.check(signal);
      // Export crops can rotate a landscape source into a portrait canvas. Keeping only
      // 1920x1080 pixels for a 1080x1920 export throws away the source height needed by
      // that crop. Decode exports at up to a 1920 short edge (2160 for 4K), while keeping
      // the decoder surface within a 4K pixel budget. Portrait preview matches its
      // 540x960 canvas; landscape preview retains its smaller 480-pixel short edge.
      let size: { width: number; height: number };
      if (this.maxShortEdge === undefined) {
        size = previewCanvasSize(width, height);
      } else {
        const shortEdge = Math.min(2160, Math.max(1920, this.maxShortEdge));
        const scale = Math.min(
          1,
          shortEdge / Math.min(width, height),
          3840 / Math.max(width, height),
          Math.sqrt((3840 * 2160) / (width * height)),
        );
        size = {
          width: Math.max(1, Math.round(width * scale)),
          height: Math.max(1, Math.round(height * scale)),
        };
      }
      this.sink = new CanvasSink(track, {
        width: size.width,
        height: size.height,
        fit: 'fill',
        poolSize: 2,
      });
    } catch (error) {
      input.dispose();
      if (this.input === input) this.input = undefined;
      throw error;
    }
  }

  private async reset(timestamp: number, signal?: AbortSignal, firstFrame = false): Promise<boolean> {
    const sink = this.sink!;
    const prior = this.iterator;
    this.iterator = undefined;
    this.pending = undefined;
    this.current = undefined;
    this.lastTime = -Infinity;
    if (prior) void prior.return().catch(() => {});

    // The first requested sample is exactly the track's first timestamp. One sequential
    // cursor can provide it directly, without a getCanvas seek followed by a lookahead.
    if (firstFrame && Math.abs(timestamp - this.firstTimestamp) <= 0.0001) {
      const iterator = sink.canvases(this.firstTimestamp, this.firstTimestamp + this.duration);
      this.iterator = iterator;
      const item = await iterator.next();
      this.check(signal);
      if (!item.done && Math.abs(item.value.timestamp - timestamp) <= 0.0001) {
        this.current = item.value;
        return true;
      }
      void iterator.return().catch(() => {});
      this.iterator = undefined;
    }

    // Keep the seek path for non-first frames; getCanvas supplies the closest frame at
    // the target, and the range cursor then advances sequentially for later samples.
    const frame = await sink.getCanvas(timestamp);
    this.check(signal);
    this.iterator = sink.canvases(timestamp + 0.00001, this.firstTimestamp + this.duration);
    this.current = frame ?? undefined;
    return false;
  }

  private *sampleTimestamps(startSample: number): Iterable<number> {
    for (let sample = startSample; sample < this.samples; sample++) {
      yield this.firstTimestamp + Math.min(
        this.duration - 0.00001,
        sample * this.duration / this.samples,
      );
    }
  }

  private resetSparse(startSample: number) {
    const prior = this.sparseIterator;
    this.sparseIterator = this.sink!.canvasesAtTimestamps(this.sampleTimestamps(startSample));
    this.sparseSampleIndex = startSample - 1;
    this.current = undefined;
    this.lastTime = -Infinity;
    if (prior) void prior.return().catch(() => {});
  }

  private async readSparseFrame(sample: number, time: number, signal?: AbortSignal): Promise<ImageBitmap> {
    if (
      !this.sparseIterator
      || sample < this.sparseSampleIndex
      || time - this.lastTime > 1
    ) {
      this.resetSparse(sample);
    }

    while (this.sparseSampleIndex < sample) {
      this.check(signal);
      const item = await this.sparseIterator!.next();
      // A seek can cancel a pending draw after the cursor already advanced.
      // Commit its position before honouring cancellation so the next read stays aligned.
      if (item.done || !item.value) {
        this.check(signal);
        this.resetSparse(sample);
        throw new Error('Cannot decode video frame');
      }
      this.current = item.value;
      this.sparseSampleIndex++;
      this.check(signal);
    }

    this.lastTime = time;
    if (!this.current) throw new Error('Cannot decode video frame');
    return this.snapshotCurrent(signal);
  }

  private async snapshotCurrent(signal?: AbortSignal, frame = this.current!): Promise<ImageBitmap> {
    this.check(signal);
    const bitmap = await createImageBitmap(frame.canvas);
    try {
      this.check(signal);
      return bitmap;
    } catch (error) {
      bitmap.close();
      throw error;
    }
  }

  private async readFrame(sample: number, signal?: AbortSignal): Promise<ImageBitmap> {
    this.check(signal);
    // Only satisfy the first preview read. Seeking and export must retain
    // the normal decoder state, including pending frames and timestamps.
    if (!this.sink && sample === 0 && this.maxShortEdge === undefined) {
      const cached = takeFirstPreviewFrame(this.source);
      if (cached) {
        try {
          return await this.snapshotCurrent(signal, cached);
        } finally {
          cached.canvas.width = cached.canvas.height = 0;
        }
      }
    }
    await this.open(signal);
    this.check(signal);
    const bounded = Math.max(0, Math.min(this.samples - 1, Math.floor(sample)));
    const time = this.firstTimestamp + Math.min(this.duration - 0.00001, bounded * this.duration / this.samples);
    if (this.highRatePreview) return this.readSparseFrame(bounded, time, signal);
    // After a cached poster, initial playback can start one sample in.
    // Use one sequential cursor instead of seeking and then decoding again.
    if (!this.current && this.maxShortEdge === undefined && bounded === 1) {
      await this.reset(this.firstTimestamp, signal, true);
      this.lastTime = this.firstTimestamp;
    }
    const firstFrame = bounded === 0 && Math.abs(time - this.firstTimestamp) <= 0.0001;
    const initializedAtFirstFrame = !this.current && firstFrame;
    const exactInitialFrame = initializedAtFirstFrame && await this.reset(time, signal, true);
    if (exactInitialFrame) {
      this.check(signal);
      this.lastTime = time;
      return this.snapshotCurrent(signal);
    }
    if (!initializedAtFirstFrame && (!this.current || time < this.lastTime - 0.0001 || time - this.lastTime > 1)) {
      await this.reset(time, signal);
    }

    while (true) {
      this.check(signal);
      let next = this.pending;
      if (!next) {
        const item = await this.iterator!.next();
        if (item.done) break;
        next = item.value;
      }
      if (next.timestamp > time + 0.0001) {
        this.pending = next;
        break;
      }
      this.current = next;
      this.pending = undefined;
    }

    this.check(signal);
    this.lastTime = time;
    if (!this.current) throw new Error('Cannot decode video frame');
    return this.snapshotCurrent(signal);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    const iterator = this.iterator;
    this.iterator = undefined;
    if (iterator) void iterator.return().catch(() => {});
    const sparseIterator = this.sparseIterator;
    this.sparseIterator = undefined;
    if (sparseIterator) void sparseIterator.return().catch(() => {});
    this.input?.dispose();
    this.input = undefined;
    this.sink = undefined;
    this.current = undefined;
    this.pending = undefined;
  }
}
