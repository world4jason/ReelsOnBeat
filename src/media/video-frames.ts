import { previewCanvasSize, takeFirstPreviewFrame } from './preview-frame';

type VideoSample = import('mediabunny').VideoSample;

/** Sequential, bounded-memory decoding of one source video. */
export class VideoFrameReader {
  private input?: import('mediabunny').Input;
  private sink?: import('mediabunny').VideoSampleSink;
  private firstTimestamp = 0;
  private duration = 0;
  private iterator?: AsyncGenerator<VideoSample, void, unknown>;
  private pending?: VideoSample;
  private canvas?: HTMLCanvasElement;
  private context?: CanvasRenderingContext2D;
  private lastSampleTimestamp = -Infinity;
  private lastSampleDuration = 0;
  private lastTime = -Infinity;
  /** One decoder operation may be in flight and one speculative request may wait. */
  private queued: {
    sample: number;
    signal?: AbortSignal;
    speculative: boolean;
    resolve: (bitmap: ImageBitmap) => void;
    reject: (error: unknown) => void;
  }[] = [];
  private reading = false;
  private closed = false;

  constructor(
    private readonly source: Blob,
    private readonly samples: number,
    private readonly sourceSeconds: number,
  ) {}

  get busy() { return this.reading || this.queued.length > 0; }

  getFrame(sample: number, signal?: AbortSignal, isUpcoming?: (sample: number) => boolean): Promise<ImageBitmap> {
    if (this.closed) return Promise.reject(new Error('Video decoder was closed'));
    if (signal?.aborted) return Promise.reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    return new Promise((resolve, reject) => {
      // A seek can be cancelled while waiting behind an in-flight decode. Drop
      // those no-longer-needed samples before admitting newer current work.
      this.queued = this.queued.filter((waiting) => {
        if (!waiting.signal?.aborted) return true;
        waiting.reject(waiting.signal.reason ?? new DOMException('Aborted', 'AbortError'));
        return false;
      });
      const request = { sample, signal, speculative: !!isUpcoming, resolve, reject };
      if (!isUpcoming) {
        // Preserve a prefetched frame when ensure promotes it to current work.
        // Keep current-frame samples together and ahead of speculative work.
        const firstPrefetch = this.queued.findIndex((waiting) => waiting.speculative);
        if (firstPrefetch < 0) this.queued.push(request);
        else this.queued.splice(firstPrefetch, 0, request);
      } else {
        // One upcoming frame can request multiple samples from this same video.
        // Keep overlapping samples because the cache reuses their promises.
        for (let index = this.queued.length - 1; index >= 0; index--) {
          const waiting = this.queued[index]!;
          if (!waiting.speculative || isUpcoming(waiting.sample)) continue;
          this.queued.splice(index, 1);
          waiting.reject(new DOMException('Video frame request superseded', 'AbortError'));
        }
        this.queued.push(request);
      }
      void this.drain();
    });
  }

  private async drain() {
    if (this.reading) return;
    this.reading = true;
    try {
      while (this.queued.length) {
        const request = this.queued.shift()!;
        try {
          this.check(request.signal);
          request.resolve(await this.readFrame(request.sample, request.signal));
        } catch (error) {
          request.reject(error);
        }
      }
    } finally {
      this.reading = false;
      // A request can arrive in the same turn that the active read finishes.
      if (this.queued.length) void this.drain();
    }
  }

  private check(signal?: AbortSignal) {
    if (this.closed) throw new Error('Video decoder was closed');
    if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
  }

  private async open(signal?: AbortSignal) {
    if (this.sink) return;
    this.check(signal);
    const { Input, BlobSource, ALL_FORMATS, VideoSampleSink } = await import('mediabunny');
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
      this.check(signal);
      this.firstTimestamp = firstTimestamp;
      this.duration = Math.min(duration, this.sourceSeconds);
      if (!(this.duration > 0)) throw new Error('Video has no duration');
      // Match the preview canvas size so decoded source pixels are never copied
      // through a large intermediate before drawing the current sample.
      const size = previewCanvasSize(width, height);
      const canvas = document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) {
        canvas.width = canvas.height = 0;
        throw new Error('Cannot create preview canvas');
      }
      context.imageSmoothingQuality = 'high';
      this.canvas = canvas;
      this.context = context;
      this.sink = new VideoSampleSink(track, { optimizeForLatency: true });
    } catch (error) {
      input.dispose();
      if (this.input === input) this.input = undefined;
      throw error;
    }
  }

  private hasValidDuration(sample: VideoSample) {
    return Number.isFinite(sample.duration) && sample.duration > 0;
  }

  private frameDuration(sample: VideoSample) {
    return this.hasValidDuration(sample) ? sample.duration : this.duration / this.samples;
  }

  private covers(sample: VideoSample, time: number) {
    return time + 0.0001 >= sample.timestamp && time < sample.timestamp + this.frameDuration(sample);
  }

  private lastFrameCovers(time: number) {
    return this.lastSampleTimestamp > -Infinity
      && time + 0.0001 >= this.lastSampleTimestamp
      && time < this.lastSampleTimestamp + this.lastSampleDuration;
  }

  private async snapshotCanvas(signal?: AbortSignal): Promise<ImageBitmap> {
    this.check(signal);
    if (!this.canvas) throw new Error('Cannot decode video frame');
    const bitmap = await createImageBitmap(this.canvas);
    try {
      this.check(signal);
      return bitmap;
    } catch (error) {
      bitmap.close();
      throw error;
    }
  }

  private async drawAndClose(sample: VideoSample, time: number, signal?: AbortSignal) {
    let closed = false;
    try {
      this.check(signal);
      if (!this.covers(sample, time)) throw new Error('Video frame does not cover requested time');
      sample.drawWithFit(this.context!, { fit: 'fill' });
      this.lastSampleTimestamp = sample.timestamp;
      this.lastSampleDuration = this.frameDuration(sample);
      this.lastTime = time;
      sample.close();
      closed = true;
      return await this.snapshotCanvas(signal);
    } finally {
      if (!closed) sample.close();
    }
  }

  private async resetIterator() {
    const previous = this.iterator;
    this.iterator = undefined;
    this.pending?.close();
    this.pending = undefined;
    if (previous) await previous.return();
    this.lastSampleTimestamp = -Infinity;
    this.lastSampleDuration = 0;
    this.lastTime = -Infinity;
  }

  private async seekTo(time: number, signal?: AbortSignal): Promise<ImageBitmap> {
    await this.resetIterator();
    this.check(signal);
    this.iterator = this.sink!.samples(time, this.firstTimestamp + this.duration);
    return this.readSequential(time, signal);
  }

  private async nextSample(signal?: AbortSignal) {
    const next = await this.iterator!.next();
    if (next.done) {
      this.check(signal);
      return undefined;
    }
    try {
      this.check(signal);
      return next.value;
    } catch (error) {
      next.value.close();
      throw error;
    }
  }

  private async readSequential(time: number, signal?: AbortSignal): Promise<ImageBitmap> {
    let selected: VideoSample | undefined;
    let candidate: VideoSample | undefined;
    try {
      candidate = this.pending;
      this.pending = undefined;
      if (!candidate) candidate = await this.nextSample(signal);
      while (candidate) {
        this.check(signal);
        if (candidate.timestamp > time + 0.0001) {
          this.pending = candidate;
          candidate = undefined;
          break;
        }
        selected?.close();
        selected = candidate;
        candidate = undefined;
        // On an exact timestamp we already have the requested picture. Don't
        // stall the first draw or keep another 4K decoder surface for lookahead.
        // Between timestamps retain the normal VFR / discontinuity handling.
        if (Math.abs(selected.timestamp - time) < 1e-6 && this.covers(selected, time)) break;
        candidate = await this.nextSample(signal);
      }
      if (selected) {
        const frame = selected;
        selected = undefined;
        return await this.drawAndClose(frame, time, signal);
      }
      if (this.lastFrameCovers(time)) {
        this.lastTime = time;
        return await this.snapshotCanvas(signal);
      }
      throw new Error('Cannot decode video frame');
    } catch (error) {
      candidate?.close();
      selected?.close();
      throw error;
    }
  }

  private async readFrame(sample: number, signal?: AbortSignal): Promise<ImageBitmap> {
    this.check(signal);
    // Only satisfy the first preview read. It was decoded during import already.
    if (!this.sink && sample === 0) {
      const cached = takeFirstPreviewFrame(this.source);
      if (cached) {
        try {
          const bitmap = await createImageBitmap(cached.canvas);
          try {
            this.check(signal);
            return bitmap;
          } catch (error) {
            bitmap.close();
            throw error;
          }
        } finally {
          cached.canvas.width = cached.canvas.height = 0;
        }
      }
    }
    await this.open(signal);
    this.check(signal);
    const bounded = Math.max(0, Math.min(this.samples - 1, Math.floor(sample)));
    const time = this.firstTimestamp + Math.min(this.duration - 0.00001, bounded * this.duration / this.samples);
    if (this.iterator && time >= this.lastTime && time - this.lastTime <= 1) {
      if (this.lastFrameCovers(time) && (!this.pending || this.pending.timestamp > time)) {
        return this.snapshotCanvas(signal);
      }
      return this.readSequential(time, signal);
    }
    return this.seekTo(time, signal);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    for (const request of this.queued) request.reject(new DOMException('Video decoder closed', 'AbortError'));
    this.queued = [];
    const iterator = this.iterator;
    this.iterator = undefined;
    if (iterator) void iterator.return().catch(() => {});
    this.input?.dispose();
    this.input = undefined;
    this.sink = undefined;
    this.pending?.close();
    this.pending = undefined;
    if (this.canvas) this.canvas.width = this.canvas.height = 0;
    this.canvas = undefined;
    this.context = undefined;
  }
}
