import { FPS } from '../core/timeline';
import { DETAIL_HEIGHT, DETAIL_WIDTH, photoDetail } from '../core/photo-detail';

const MAX_CLIP_SECONDS = 60;
const POSTER_EDGE = 480;

export type ClipPreview = {
  poster: Blob;
  width: number;
  height: number;
  detail: Uint8Array;
  durationSeconds: number;
  sampleCount: number;
};

function compositionOf(source: HTMLCanvasElement) {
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
export async function readClip(file: File, signal: AbortSignal): Promise<ClipPreview> {
  const { Input, BlobSource, ALL_FORMATS, CanvasSink } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const dispose = () => input.dispose();
  signal.addEventListener('abort', dispose, { once: true });
  const canvas = document.createElement('canvas');
  try {
    signal.throwIfAborted();
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('Unsupported video track');
    // CanvasSink checks decoder support when it creates its decoder, so a separate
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
    const scale = Math.min(1, POSTER_EDGE / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d', { alpha: false })!;
    const sink = new CanvasSink(track, { width: canvas.width, height: canvas.height, fit: 'fill', poolSize: 2 });
    const sample = await sink.getCanvas(start);
    signal.throwIfAborted();
    if (!sample) throw new Error('No video frames');
    ctx.drawImage(sample.canvas, 0, 0, canvas.width, canvas.height);
    const poster = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Cannot save video poster')), 'image/jpeg', 0.85);
    });
    return {
      poster,
      width: canvas.width,
      height: canvas.height,
      detail: compositionOf(canvas),
      durationSeconds,
      sampleCount,
    };
  } finally {
    signal.removeEventListener('abort', dispose);
    dispose();
    canvas.width = canvas.height = 0;
  }
}
