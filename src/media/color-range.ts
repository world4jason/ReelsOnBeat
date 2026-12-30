/**
 * Some encoders label their output full range while the H.264 data is limited range (WebKit does).
 * A player that believes the label shows a washed-out video, so the label is checked before the first export.
 */
import { untilAborted } from '../core/abort';
import { EXPORT_SIZE } from '../core/export-size';
import { FPS } from '../core/timeline';
import { discardEncoder, openEncoder } from './encoder';

const BT709 = { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709' } as const;
/** How long an export waits for the check before it goes on without it. Only the first to run out waits. */
const WAIT_MS = 5_000;
/** When a check is given up and its encoder cancelled. An answer before this is kept, awaited or not. */
const GIVE_UP_MS = 15_000;
/** The three greys of the calibration clip. The middle one is the video's own background. */
const GREYS = ['#000000', '#111111', '#ffffff'];

/** `video_full_range_flag` of the first SPS in an avcC record. Absent means limited range (H.264 E.2.1). */
function spsFullRange(avcC: Uint8Array): boolean {
  const length = (avcC[6]! << 8) | avcC[7]!;
  // Skips the NAL header byte, then the emulation prevention bytes (00 00 03).
  const nal = avcC.subarray(9, 8 + length);
  const data = nal.filter((byte, i) => !(byte === 3 && nal[i - 1] === 0 && nal[i - 2] === 0));
  let position = 0;
  const bit = () => {
    if (position >= data.length * 8) throw new RangeError('the SPS ended early');
    const value = (data[position >> 3]! >> (7 - (position & 7))) & 1;
    position++;
    return value;
  };
  const bits = (count: number) => {
    let value = 0;
    for (let i = 0; i < count; i++) value = value * 2 + bit();
    return value;
  };
  // Exp-Golomb codes, unsigned and signed.
  const ue = () => {
    let zeros = 0;
    while (!bit()) zeros++;
    return 2 ** zeros - 1 + bits(zeros);
  };
  const se = () => {
    const code = ue();
    return code % 2 ? (code + 1) / 2 : -code / 2;
  };

  const profile = bits(8);
  bits(16); // constraint flags, level
  ue(); // sps id
  if ([100, 110, 122, 244, 44, 83, 86, 118, 128, 138, 139, 134, 135].includes(profile)) {
    const chroma = ue();
    if (chroma === 3) bit();
    ue(); // luma depth
    ue(); // chroma depth
    bit();
    if (bit()) {
      for (let list = 0; list < (chroma === 3 ? 12 : 8); list++) {
        if (!bit()) continue;
        for (let i = 0, last = 8, next = 8; i < (list < 6 ? 16 : 64); i++) {
          if (next !== 0) next = (last + se() + 256) % 256;
          if (next !== 0) last = next;
        }
      }
    }
  }
  ue(); // log2 max frame number
  const orderType = ue();
  if (orderType === 0) ue();
  else if (orderType === 1) {
    bit();
    se();
    se();
    for (let i = ue(); i > 0; i--) se();
  }
  ue(); // reference frames
  bit();
  ue(); // width
  ue(); // height
  if (!bit()) bit(); // frame macroblocks only
  bit();
  if (bit()) for (let i = 0; i < 4; i++) ue(); // cropping
  if (!bit()) return false; // no VUI
  if (bit() && bits(8) === 255) bits(32); // aspect ratio
  if (bit()) bit(); // overscan
  if (!bit()) return false; // no video signal type
  bits(3);
  return bit() === 1;
}

/** Decodes the clip with this browser's decoder and reads back the grey of each frame. */
async function decodeGreys(config: VideoDecoderConfig, chunks: EncodedVideoChunk[], signal: AbortSignal) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  const greys: number[] = [];
  const decoder = new VideoDecoder({
    output: (frame) => {
      ctx.drawImage(frame, 0, 0, 1, 1);
      frame.close();
      greys.push(ctx.getImageData(0, 0, 1, 1).data[0]!);
    },
    error: () => {},
  });
  try {
    decoder.configure(config);
    for (const chunk of chunks) decoder.decode(chunk);
    await untilAborted(decoder.flush(), signal);
  } finally {
    if (decoder.state !== 'closed') decoder.close();
  }
  return greys;
}

/**
 * Encodes a three-frame clip with the export's own settings. The stream's SPS says which range the data
 * is in; decoding it confirms that, because data in the other range would not come back as the greys
 * drawn. The raw planes cannot be used: WebKit's decoder converts them to full range on output.
 * `null` when the two do not agree.
 */
async function measure(signal: AbortSignal): Promise<boolean | null> {
  const canvas = document.createElement('canvas');
  canvas.width = EXPORT_SIZE.width;
  canvas.height = EXPORT_SIZE.height;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  const chunks: EncodedVideoChunk[] = [];
  let config: VideoDecoderConfig | undefined;
  const opening = openEncoder(canvas, (packet, meta) => {
    chunks.push(packet.toEncodedVideoChunk());
    config ??= meta?.decoderConfig;
  });
  try {
    const encoder = await untilAborted(opening, signal);
    for (const [i, grey] of GREYS.entries()) {
      ctx.fillStyle = grey;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await untilAborted(encoder.add(i / FPS, 1 / FPS), signal);
    }
    await untilAborted(encoder.finish(), signal);
  } catch (error) {
    // Timed out or thrown: an encoder left open could make the export's own one stall.
    discardEncoder(opening);
    throw error;
  }
  const description = config?.description;
  if (!config || !description) return null;

  const fullRange = spsFullRange(
    ArrayBuffer.isView(description)
      ? new Uint8Array(description.buffer, description.byteOffset, description.byteLength)
      : new Uint8Array(description),
  );
  const decoded = await decodeGreys({ ...config, colorSpace: { ...BT709, fullRange } }, chunks, signal);
  const [black, dark, white] = decoded;
  const confirmed = black! <= 8 && Math.abs(dark! - 0x11) <= 8 && white! >= 243;
  console.info(
    'colour range',
    JSON.stringify({ claimed: config.colorSpace?.fullRange ?? null, stream: fullRange, decoded, confirmed }),
  );
  return confirmed ? fullRange : null;
}

/** Only a real answer is kept: a timeout or an error must not decide the rest of the session. */
let known: boolean | undefined;
/** Set once a check has run out of time, an export's wait or its own. No export waits for one after that. */
let timedOutOnce = false;
let running: { abort: AbortController; settled: Promise<void> } | undefined;

const timedOut = () => new Error('the colour range check timed out');

function check() {
  const abort = new AbortController();
  const timer = setTimeout(() => {
    timedOutOnce = true;
    abort.abort(timedOut());
  }, GIVE_UP_MS);
  const run = {
    abort,
    settled: measure(abort.signal)
      .then(
        (fullRange) => {
          if (fullRange !== null) known = fullRange;
        },
        (error: unknown) => console.warn('colour range not detected', error),
      )
      .finally(() => {
        clearTimeout(timer);
        if (running === run) running = undefined;
      }),
  };
  return (running = run);
}

/**
 * Runs the check ahead of the first export, once the page can be seen: a hidden page's encoder may stall.
 * Returns what stops the waiting.
 */
export function calibrateColorRange(): () => void {
  const stop = () => document.removeEventListener('visibilitychange', start);
  const start = () => {
    if (document.visibilityState !== 'visible') return;
    stop();
    if (known === undefined && !running) check();
  };
  document.addEventListener('visibilitychange', start);
  start();
  return stop;
}

/**
 * The range for an export about to start. `null` when it cannot be told in time: the encoder's own label then
 * stays. An export waits for an answer only until a check has run out of time once; after that the checks run
 * beside the exports, and an answer counts from the next one on. Throws the signal's reason on cancel.
 */
export async function detectFullRange(signal: AbortSignal): Promise<boolean | null> {
  signal.throwIfAborted();
  if (known !== undefined) return known;
  const visible = document.visibilityState === 'visible';
  if (timedOutOnce) {
    if (visible && !running) check();
    return null;
  }
  // A check still without an answer may be stuck, so it is dropped for a fresh encoder.
  running?.abort.abort(new Error('replaced by a newer colour range check'));
  running = undefined;
  if (!visible) return null;

  const { abort, settled } = check();
  // Every wait inside the check races `abort`, so a cancelled one settles at once.
  const cancel = () => abort.abort(signal.reason);
  signal.addEventListener('abort', cancel, { once: true });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const waited = new Promise<void>((resolve) => {
    timer = setTimeout(() => {
      timedOutOnce = true;
      resolve();
    }, WAIT_MS);
  });
  // The check goes on after the wait, so a slow answer still counts for a later export.
  await Promise.race([settled, waited]);
  clearTimeout(timer);
  signal.removeEventListener('abort', cancel);
  signal.throwIfAborted();
  return known ?? null;
}

/** Rewrites a range label that contradicts the detected one, before the muxer reads it. */
export function labelColorRange(meta: EncodedVideoChunkMetadata | undefined, fullRange: boolean | null) {
  const config = meta?.decoderConfig;
  if (!config || fullRange === null || (config.colorSpace?.fullRange ?? false) === fullRange) return;
  // Only the range was measured, so only it changes. BT.709 fills what the encoder left unsaid.
  config.colorSpace = {
    primaries: config.colorSpace?.primaries ?? BT709.primaries,
    transfer: config.colorSpace?.transfer ?? BT709.transfer,
    matrix: config.colorSpace?.matrix ?? BT709.matrix,
    fullRange,
  };
}
