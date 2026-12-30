import { FPS } from '../core/timeline';

const MAX_CLIP_SECONDS = 60;
const MAX_SAMPLES = 600;

export type ClipFrames = { frames: Blob[]; durationSeconds: number };

/** Decode once in presentation order. Never keep the source file or its audio.
 * JPEG frames let a seek and an export address the same instant without running
 * a video decoder for every visible card at the same time. */
export async function readClip(file: File, background: boolean, signal: AbortSignal): Promise<ClipFrames> {
  const { Input, BlobSource, ALL_FORMATS, CanvasSink } = await import('mediabunny');
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  const dispose = () => input.dispose();
  signal.addEventListener('abort', dispose, { once: true });
  const canvas = document.createElement('canvas');
  try {
    signal.throwIfAborted();
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new Error('Unsupported video track');
    const width = await track.getDisplayWidth();
    const height = await track.getDisplayHeight();
    const start = await track.getFirstTimestamp();
    const end = await track.computeDuration();
    const durationSeconds = Math.min(MAX_CLIP_SECONDS, Math.max(0, end - start));
    if (!durationSeconds) throw new Error('Video has no duration');
    const rate = await track.computeFrameRateMetrics({ targetPacketCount: 64 });
    const sourceRate = Number.isFinite(rate.bestGuessFrameRate) && rate.bestGuessFrameRate > 0
      ? Math.min(FPS, rate.bestGuessFrameRate * 0.9)
      : FPS;
    const length = Math.max(1, Math.min(MAX_SAMPLES, Math.ceil(durationSeconds * sourceRate)));
    const scale = Math.min(1, (background ? 1280 : 384) / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d', { alpha: false })!;
    const sink = new CanvasSink(track, { width: canvas.width, height: canvas.height, fit: 'fill', poolSize: 2 });
    const timestamps = Array.from({ length }, (_, i) => start + durationSeconds * i / length);
    const frames: Blob[] = [];
    let previous = -Infinity;
    for await (const sample of sink.canvasesAtTimestamps(timestamps)) {
      signal.throwIfAborted();
      if (!sample) continue;
      if (sample.timestamp === previous) {
        frames.push(frames.at(-1)!);
        continue;
      }
      ctx.drawImage(sample.canvas, 0, 0);
      const jpeg = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Cannot save frame')), 'image/jpeg', background ? 0.85 : 0.78);
      });
      frames.push(jpeg);
      previous = sample.timestamp;
    }
    if (!frames.length) throw new Error('No video frames');
    return { frames, durationSeconds };
  } finally {
    signal.removeEventListener('abort', dispose);
    dispose();
    canvas.width = canvas.height = 0;
  }
}
