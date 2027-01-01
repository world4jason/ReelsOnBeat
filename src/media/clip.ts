import { FPS } from '../core/timeline';
import { DETAIL_HEIGHT, DETAIL_WIDTH, photoDetail } from '../core/photo-detail';
import { cacheFirstPreviewFrame, previewCanvasSize } from './preview-frame';

const CLIP_IMPORT_TIMEOUT_MS = 30_000;

/** A source codec was identified, but this browser could not decode its first frame. */
export class VideoCodecDecodeError extends Error {
  constructor(readonly codec: string, cause: unknown) {
    super(`Could not decode ${codec} video`, { cause });
    this.name = 'VideoCodecDecodeError';
  }
}

export type ClipPreview = {
  poster: Blob;
  width: number;
  height: number;
  detail: Uint8Array;
  durationSeconds: number;
  sampleCount: number;
};

type ClipDeadline = { remaining: () => number; dispose: () => void };

/** Count foreground time only, so briefly leaving the editor does not spend decode time. */
function createClipDeadline(durationMs: number): ClipDeadline {
  let remainingMs = durationMs;
  let activeSince = document.visibilityState === 'hidden' ? null : performance.now();
  let disposed = false;
  const pause = () => {
    if (activeSince === null) return;
    remainingMs -= performance.now() - activeSince;
    activeSince = null;
  };
  const resume = () => {
    if (activeSince !== null) return;
    activeSince = performance.now();
  };
  const updateVisibility = () => {
    if (document.visibilityState === 'hidden') pause();
    else resume();
  };
  document.addEventListener('visibilitychange', updateVisibility);
  return {
    remaining() {
      if (!disposed) updateVisibility();
      return activeSince === null ? remainingMs : remainingMs - (performance.now() - activeSince);
    },
    dispose() {
      if (disposed) return;
      pause();
      disposed = true;
      document.removeEventListener('visibilitychange', updateVisibility);
    },
  };
}

/** Bound every metadata, decode, and canvas wait for a clip poster. */
function withinClipDeadline<T>(
  pending: Promise<T>,
  deadline: ClipDeadline,
  signal: AbortSignal,
  dispose: () => void,
  onLateValue?: (value: T) => void,
): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const clearTimer = () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    };
    const finish = () => {
      if (settled) return false;
      settled = true;
      clearTimer();
      signal.removeEventListener('abort', abort);
      document.removeEventListener('visibilitychange', visibilityChanged);
      return true;
    };
    const abort = () => {
      if (finish()) reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    const expired = () => {
      if (settled) return;
      if (document.visibilityState === 'hidden' || deadline.remaining() > 0) {
        schedule();
        return;
      }
      if (!finish()) return;
      const error = new Error('Video preview import timed out');
      dispose();
      reject(error);
    };
    const schedule = () => {
      clearTimer();
      if (settled || document.visibilityState === 'hidden') return;
      const remaining = deadline.remaining();
      if (remaining <= 0) {
        expired();
        return;
      }
      timer = setTimeout(expired, remaining);
    };
    const visibilityChanged = () => schedule();
    if (deadline.remaining() <= 0) {
      dispose();
      void pending.then((value) => onLateValue?.(value), () => {});
      reject(new Error('Video preview import timed out'));
      return;
    }
    document.addEventListener('visibilitychange', visibilityChanged);
    schedule();
    signal.addEventListener('abort', abort, { once: true });
    void pending.then((value) => {
      if (finish()) resolve(value);
      else onLateValue?.(value);
    }, (error: unknown) => {
      if (finish()) reject(error);
    });
    if (signal.aborted) abort();
  });
}

function compositionOf(source: HTMLCanvasElement | OffscreenCanvas) {
  const probe = document.createElement('canvas');
  probe.width = DETAIL_WIDTH;
  probe.height = DETAIL_HEIGHT;
  try {
    const ctx = probe.getContext('2d', { willReadFrequently: true })!;
    const scale = Math.max(probe.width / source.width, probe.height / source.height);
    const width = source.width * scale;
    const height = source.height * scale;
    ctx.drawImage(source, (probe.width - width) / 2, (probe.height - height) / 2, width, height);
    return photoDetail(ctx.getImageData(0, 0, probe.width, probe.height).data);
  } finally {
    probe.width = probe.height = 0;
  }
}

/** Read only metadata and one small poster. Keep the source file for on-demand playback and export. */
export async function readClip(file: File, signal: AbortSignal, reuseFirstFrame = false): Promise<ClipPreview> {
  const { Input, BlobSource, ALL_FORMATS, VideoSampleSink } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const dispose = () => input.dispose();
  signal.addEventListener('abort', dispose, { once: true });
  let sample: import('mediabunny').WrappedCanvas | undefined;
  let cached = false;
  const deadline = createClipDeadline(CLIP_IMPORT_TIMEOUT_MS);
  try {
    signal.throwIfAborted();
    const track = await withinClipDeadline(input.getPrimaryVideoTrack(), deadline, signal, dispose);
    if (!track) throw new Error('Unsupported video track');
    // VideoSampleSink checks decoder support when it creates its decoder, so a separate
    // canDecode() here would run VideoDecoder.isConfigSupported twice.
    const [width, height, start, metadataEnd, videoCodec] = await withinClipDeadline(Promise.all([
      track.getDisplayWidth(),
      track.getDisplayHeight(),
      track.getFirstTimestamp(),
      track.getDurationFromMetadata({ skipLiveWait: true }),
      track.getCodec(),
    ]), deadline, signal, dispose);
    const end = metadataEnd !== null && Number.isFinite(metadataEnd) && metadataEnd > start
      ? metadataEnd
      : await withinClipDeadline(track.computeDuration(), deadline, signal, dispose);
    const durationSeconds = Math.max(0, end - start);
    if (!durationSeconds) throw new Error('Video has no duration');
    const sampleCount = Math.max(1, Math.ceil(durationSeconds * FPS));
    const posterScale = Math.min(1, 480 / Math.max(width, height));
    const posterSize = {
      width: Math.max(1, Math.round(width * posterScale)),
      height: Math.max(1, Math.round(height * posterScale)),
    };
    const size = reuseFirstFrame ? previewCanvasSize(width, height) : posterSize;
    // Draw directly at poster size, without a chain of larger intermediate canvases.
    let frame: import('mediabunny').VideoSample | null;
    try {
      frame = await withinClipDeadline(
        new VideoSampleSink(track).getSample(start), deadline, signal, dispose, (late) => late?.close(),
      );
      if (!frame) throw new Error('No video frames');
    } catch (error) {
      signal.throwIfAborted();
      if (videoCodec === 'hevc') {
        throw new VideoCodecDecodeError(videoCodec, error);
      }
      throw error;
    }
    const canvas = document.createElement('canvas');
    try {
      signal.throwIfAborted();
      canvas.width = size.width;
      canvas.height = size.height;
      sample = { canvas, timestamp: frame.timestamp, duration: frame.duration };
      const context = canvas.getContext('2d', { alpha: false })!;
      frame.drawWithFit(context, { fit: 'fill' });
    } finally {
      frame.close();
    }
    const poster = await withinClipDeadline(new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Cannot save video poster')), 'image/jpeg', 0.85);
    }), deadline, signal, dispose);
    signal.throwIfAborted();
    const detail = compositionOf(canvas);
    if (reuseFirstFrame) {
      cacheFirstPreviewFrame(file, sample);
      cached = true;
    }
    return {
      poster,
      // Project dimensions describe the source, not the scaled poster.
      width,
      height,
      detail,
      durationSeconds,
      sampleCount,
    };
  } finally {
    deadline.dispose();
    signal.removeEventListener('abort', dispose);
    dispose();
    if (sample && !cached) sample.canvas.width = sample.canvas.height = 0;
  }
}
