/** Export keeps all requested samples in order and uses full-quality CanvasSink scaling. */
export class ExportVideoFrameReader {
  private input?: import('mediabunny').Input;
  private sink?: import('mediabunny').CanvasSink;
  private firstTimestamp = 0;
  private duration = 0;
  private iterator?: AsyncGenerator<import('mediabunny').WrappedCanvas, void, unknown>;
  private current?: import('mediabunny').WrappedCanvas;
  private pending?: import('mediabunny').WrappedCanvas;
  private lastTime = -Infinity;
  private queue: Promise<void> = Promise.resolve();
  private active = 0;
  private closed = false;

  constructor(
    private readonly source: Blob,
    private readonly samples: number,
    private readonly sourceSeconds: number,
    private readonly maxShortEdge: number,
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
      this.check(signal);
      // Export crops can rotate a landscape source into a portrait canvas. Keeping only
      // 1920x1080 pixels for a 1080x1920 export throws away the source height needed by
      // that crop. Decode exports at up to a 1920 short edge (2160 for 4K), while keeping
      // the decoder surface within a 4K pixel budget.
      const shortEdge = Math.min(2160, Math.max(1920, this.maxShortEdge));
      const scale = Math.min(
        1,
        shortEdge / Math.min(width, height),
        3840 / Math.max(width, height),
        Math.sqrt((3840 * 2160) / (width * height)),
      );
      const size = {
        width: Math.max(1, Math.round(width * scale)),
        height: Math.max(1, Math.round(height * scale)),
      };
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

    // Keep the seek path for non-first frames. Do not also create a sequential cursor
    // here: sparse templates may seek again on the next frame, making its first decoded
    // sample speculative work that is immediately discarded.
    const frame = await sink.getCanvas(timestamp);
    this.check(signal);
    this.current = frame ?? undefined;
    return false;
  }

  private async snapshotCurrent(signal?: AbortSignal): Promise<ImageBitmap> {
    this.check(signal);
    const bitmap = await createImageBitmap(this.current!.canvas);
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
    await this.open(signal);
    this.check(signal);
    const bounded = Math.max(0, Math.min(this.samples - 1, Math.floor(sample)));
    const time = this.firstTimestamp + Math.min(this.duration - 0.00001, bounded * this.duration / this.samples);
    const firstFrame = bounded === 0 && Math.abs(time - this.firstTimestamp) <= 0.0001;
    const initializedAtFirstFrame = !this.current && firstFrame;
    const exactInitialFrame = initializedAtFirstFrame && await this.reset(time, signal, true);
    if (exactInitialFrame) {
      this.check(signal);
      this.lastTime = time;
      return this.snapshotCurrent(signal);
    }

    let resetToRequestedFrame = initializedAtFirstFrame;
    if (!initializedAtFirstFrame && (!this.current || time < this.lastTime - 0.0001 || time - this.lastTime > 1)) {
      await this.reset(time, signal);
      resetToRequestedFrame = true;
    }
    if (resetToRequestedFrame) {
      this.check(signal);
      this.lastTime = time;
      if (!this.current) throw new Error('Cannot decode video frame');
      return this.snapshotCurrent(signal);
    }

    // A random seek already returned the exact requested frame. If the next request
    // repeats it, reuse that frame; otherwise create a cursor only when it is needed.
    if (!this.iterator && time <= this.lastTime + 0.0001) {
      this.check(signal);
      return this.snapshotCurrent(signal);
    }
    if (!this.iterator) {
      this.iterator = this.sink!.canvases(this.lastTime + 0.00001, this.firstTimestamp + this.duration);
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
    this.input?.dispose();
    this.input = undefined;
    this.sink = undefined;
    this.current = undefined;
    this.pending = undefined;
  }
}
