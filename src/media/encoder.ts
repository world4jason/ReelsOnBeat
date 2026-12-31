import { FPS } from '../core/timeline';
import { exportVideoBitrate, type ExportQuality } from '../core/export-size';
import { score } from './soundtrack';

let warned = false;

type BlobSegment = { start: number; end: number; blob: Blob };

/** Apply an arbitrary-position write while keeping a sorted, non-overlapping Blob view of the file. */
function overwriteBlobSegment(segments: BlobSegment[], position: number, data: Uint8Array<ArrayBuffer>) {
  const end = position + data.byteLength;
  const blob = new Blob([data]);
  const next: BlobSegment[] = [];
  for (const segment of segments) {
    if (segment.end <= position || segment.start >= end) {
      next.push(segment);
      continue;
    }
    if (segment.start < position) {
      next.push({ start: segment.start, end: position, blob: segment.blob.slice(0, position - segment.start) });
    }
    if (segment.end > end) {
      next.push({ start: end, end: segment.end, blob: segment.blob.slice(end - segment.start) });
    }
  }
  next.push({ start: position, end, blob });
  next.sort((left, right) => left.start - right.start);
  return next;
}

function blobFromSegments(segments: readonly BlobSegment[], byteLength: number) {
  const parts: BlobPart[] = [];
  let position = 0;
  const zeroes = new Blob([new Uint8Array(1024 * 1024)]);
  for (const segment of segments) {
    if (segment.start < position) throw new Error('Overlapping MP4 stream segments');
    while (position < segment.start) {
      const size = Math.min(segment.start - position, zeroes.size);
      parts.push(zeroes.slice(0, size));
      position += size;
    }
    parts.push(segment.blob);
    position = segment.end;
  }
  while (position < byteLength) {
    const size = Math.min(byteLength - position, zeroes.size);
    parts.push(zeroes.slice(0, size));
    position += size;
  }
  return new Blob(parts, { type: 'video/mp4' });
}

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
  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, Quality, StreamTarget } = await import('mediabunny');
  const edge = Math.min(canvas.width, canvas.height);
  const exportQuality: ExportQuality = edge >= 2160 ? 2160 : edge >= 1080 ? 1080 : 720;
  let segments: BlobSegment[] = [];
  let byteLength = 0;
  const target = exportQuality === 2160
    ? new StreamTarget(new WritableStream<import('mediabunny').StreamTargetChunk>({
      write(chunk) {
        segments = overwriteBlobSegment(segments, chunk.position, chunk.data);
        byteLength = Math.max(byteLength, chunk.position + chunk.data.byteLength);
      },
    }), { chunked: true })
    : new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat(), target });
  // No `fullCodecString`: Mediabunny picks Constrained Baseline on WebKit, where High can stall.
  // `onPacket` runs before the muxer reads `meta`.
  const source = new CanvasSource(canvas, {
    codec: 'avc',
    quality: new Quality({ bitrate: videoBitrate ?? exportVideoBitrate(exportQuality), bitrateMode: 'variable' }),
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
      return target instanceof BufferTarget
        ? new Blob([target.buffer!], { type: 'video/mp4' })
        : blobFromSegments(segments, byteLength);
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
