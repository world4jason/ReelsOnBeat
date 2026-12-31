import { FPS } from '../core/timeline';
import { exportVideoBitrate, type ExportQuality } from '../core/export-size';
import { score } from './soundtrack';

let warned = false;

/** One output file from one canvas. A new attempt needs a new encoder. */
export async function openEncoder(
  canvas: HTMLCanvasElement,
  onPacket: (packet: import('mediabunny').EncodedPacket, meta: EncodedVideoChunkMetadata | undefined) => void,
  music?: string | Promise<Blob>,
  speed = 100,
  duration?: number,
  repeatMusic = true,
  videoBitrate?: number,
) {
  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality } = await import('mediabunny');
  const output = new Output({ format: new Mp4OutputFormat(), target: new BufferTarget() });
  const edge = Math.min(canvas.width, canvas.height);
  const quality: ExportQuality = edge >= 2160 ? 2160 : edge >= 1080 ? 1080 : 720;
  // No `fullCodecString`: Mediabunny picks Constrained Baseline on WebKit, where High can stall.
  // `onPacket` runs before the muxer reads `meta`.
  const source = new CanvasSource(canvas, {
    codec: 'avc',
    quality: new Quality({ bitrate: videoBitrate ?? exportVideoBitrate(quality), bitrateMode: 'variable' }),
    onEncodedPacket: onPacket,
  });
  output.addVideoTrack(source, { frameRate: FPS });
  const audio = music ? await score(await music, speed, duration, repeatMusic) : null;
  if (audio) output.addAudioTrack(audio.source);
  await output.start();
  if (audio) await audio.write();
  // A private field of the pinned version, read by `cancel`. No test notices if it is renamed: after upgrading
  // Mediabunny, check that it is still there.
  const internals = source as unknown as { _encoder?: { encoder?: VideoEncoder | null } };
  if (!internals._encoder && !warned) {
    warned = true;
    console.warn('mediabunny has no `_encoder` field: a stalled encoder can no longer be closed');
  }
  return {
    /** Resolves when the encoder can take another frame. */
    add: (timestamp: number, duration: number) => source.add(timestamp, duration),
    async finish() {
      await output.finalize();
      return new Blob([output.target.buffer!], { type: 'video/mp4' });
    },
    cancel() {
      const cancelled = output.cancel();
      // During a finalize, Mediabunny's cancel only waits for it, and a stalled encoder never ends it. So the
      // WebCodecs encoder is closed here.
      const native = internals._encoder?.encoder;
      if (native && native.state !== 'closed') native.close();
      return cancelled;
    },
  };
}

/**
 * Cancels an encoder, open already or still opening. Nothing waits: a stalled encoder may never settle, and one
 * that arrives after its caller gave up is cancelled when it does.
 */
export function discardEncoder(opening: ReturnType<typeof openEncoder>) {
  void opening.then((encoder) => encoder.cancel()).catch(() => {});
}
