import { FPS } from '../core/timeline';
import { DETAIL_HEIGHT, DETAIL_WIDTH, photoDetail } from '../core/photo-detail';
import { cacheFirstPreviewFrame, previewCanvasSize } from './preview-frame';

const MAX_CLIP_SECONDS = 60;

export type ClipPreview = {
  poster: Blob;
  width: number;
  height: number;
  detail: Uint8Array;
  durationSeconds: number;
  sampleCount: number;
};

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
  try {
    signal.throwIfAborted();
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('Unsupported video track');
    // VideoSampleSink checks decoder support when it creates its decoder, so a separate
    // canDecode() here would run VideoDecoder.isConfigSupported twice.
    const [width, height, start, end] = await Promise.all([
      track.getDisplayWidth(),
      track.getDisplayHeight(),
      track.getFirstTimestamp(),
      track.computeDuration(),
    ]);
    const durationSeconds = Math.min(MAX_CLIP_SECONDS, Math.max(0, end - start));
    if (!durationSeconds) throw new Error('Video has no duration');
    const sampleCount = Math.max(1, Math.ceil(durationSeconds * FPS));
    const posterScale = Math.min(1, 480 / Math.max(width, height));
    const posterSize = {
      width: Math.max(1, Math.round(width * posterScale)),
      height: Math.max(1, Math.round(height * posterScale)),
    };
    const size = reuseFirstFrame ? previewCanvasSize(width, height) : posterSize;
    // Draw directly at poster size, without a chain of larger intermediate canvases.
    const frame = await new VideoSampleSink(track).getSample(start);
    if (!frame) throw new Error('No video frames');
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
    const poster = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Cannot save video poster')), 'image/jpeg', 0.85);
    });
    signal.throwIfAborted();
    const detail = compositionOf(canvas);
    if (reuseFirstFrame) {
      cacheFirstPreviewFrame(file, sample);
      cached = true;
    }
    return {
      poster,
      width: size.width,
      height: size.height,
      detail,
      durationSeconds,
      sampleCount,
    };
  } finally {
    signal.removeEventListener('abort', dispose);
    dispose();
    if (sample && !cached) sample.canvas.width = sample.canvas.height = 0;
  }
}
