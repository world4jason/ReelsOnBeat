/** Export keeps all requested samples in order and uses full-quality CanvasSink scaling. */
export class ExportVideoFrameReader {
  private input?: import('mediabunny').Input;
  private sink?: import('mediabunny').CanvasSink;
  private firstTimestamp = 0;
  private duration = 0;
  private iterator?: AsyncGenerator<import('mediabunny').WrappedCanvas | null, void, unknown>;
  private current?: import('mediabunny').WrappedCanvas;
  private lastTime = -Infinity;
  private lastSample = -1;
  private nextSample = -1;
  private queue: Promise<void> = Promise.resolve();
  private active = 0;
  private closed = false;

  constructor(
    private readonly source: Blob,
    private readonly samples: number,
    private readonly sourceSeconds: number,
    private readonly targetSize: { width: number; height: number },
    private readonly zoom = 1,
    private readonly maxLongEdge?: number,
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
      // Decode only enough source pixels for this output's cover crop and framing.
      // Opposite-orientation footage can need nearly its full source even at 1080p.
      const scaleForOutput = this.maxLongEdge
        ? this.maxLongEdge * this.zoom * 1.15 / Math.max(width, height)
        : Math.max(this.targetSize.width / width, this.targetSize.height / height) * this.zoom * 1.15;
      const scale = Math.min(
        1,
        scaleForOutput,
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

  private frameTime(sample: number) {
    return this.firstTimestamp + Math.min(this.duration - 0.00001, sample * this.duration / this.samples);
  }

  private async *timestampsFrom(sample: number) {
    for (let index = sample; index < this.samples; index++) yield this.frameTime(index);
  }

  private async reset(sample: number) {
    const prior = this.iterator;
    this.iterator = undefined;
    this.current = undefined;
    this.lastTime = -Infinity;
    this.lastSample = -1;
    if (prior) await prior.return();
    this.nextSample = sample;
    // Ask for output timestamps at 30 fps so 60 fps sources do not paint every
    // source frame that the export timeline discards.
    this.iterator = this.sink!.canvasesAtTimestamps(this.timestampsFrom(sample));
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
    const time = this.frameTime(bounded);
    if (bounded === this.lastSample && this.current) return this.snapshotCurrent(signal);
    if (!this.iterator || bounded < this.lastSample || time < this.lastTime - 0.0001 || time - this.lastTime > 1) {
      await this.reset(bounded);
    }

    while (this.nextSample <= bounded) {
      this.check(signal);
      const item = await this.iterator!.next();
      if (item.done) break;
      this.nextSample++;
      if (item.value) {
        this.current = item.value;
        this.lastSample = this.nextSample - 1;
      }
    }

    this.check(signal);
    this.lastTime = time;
    if (!this.current) throw new Error('Cannot decode video frame');
    if (this.lastSample !== bounded) throw new Error('Cannot decode requested video frame');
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
  }
}
