import {
  DEFAULT_EXPORT_QUALITY,
  exportDimensions,
  EXPORT_1080_AVERAGE_BITRATE_LIMIT,
  EXPORT_SIZE,
  exportVideoBitrate,
  type ExportQuality,
} from '../core/export-size';
import { FPS } from '../core/timeline';
import { assetSchedule } from '../render/asset-schedule';
import { renderFrame } from '../render/compositor';
import { type AssetProvider, type Scene, stageFor, type Template } from '../templates/contract';
import { isRecap } from '../templates/adjustments';
import { loadCanvasFonts } from '../templates/shared/draw';
import { isGeneratedMusic, score, selectedSoundtrack, soundtrackFile } from './soundtrack';
import { adjustedSoundtrackAvailable, soundtrackAvailable } from './audio-availability';
import { detectFullRange, labelColorRange } from './color-range';
import { discardEncoder, openEncoder } from './encoder';

/** `load-failed` says nothing about the browser: a part of the page did not arrive, and a reload may bring it. */
export type UnsupportedReason = 'insecure-context' | 'no-webcodecs' | 'old-browser' | 'load-failed' | 'no-avc';
export type Probe =
  | { ok: true; targetSupported: boolean; maxSupportedBitrate: number }
  | { ok: false; reason: UnsupportedReason; targetSupported: false; maxSupportedBitrate: number };

export type ExportOutcome =
  | {
      kind: 'ok';
      blob: Blob;
      durationSec: number;
      quality: ExportQuality;
      poster: string;
      audioIncluded: boolean;
      outputBytes: number;
      averageBitrate: number;
      averageVideoBitrate: number;
      width: number;
      height: number;
      bitrateRangeMet: boolean | null;
    }
  | { kind: 'cancelled' }
  | { kind: 'unsupported'; reason: UnsupportedReason };

export type EncoderStage = 'setup' | 'music' | 'asset' | 'frame' | 'finalize';

/** How long one call to the encoder may take before it counts as stalled. */
const STALL_MS: Record<EncoderStage, number> = { setup: 15_000, music: 30_000, asset: 45_000, frame: 15_000, finalize: 30_000 };

export class EncoderError extends Error {
  constructor(
    readonly stage: EncoderStage,
    cause: unknown,
    readonly stalled: boolean,
    /** Which frame was being made, counted from 1. */
    readonly frame?: number,
  ) {
    super(`video encoder ${stalled ? 'stalled' : 'failed'} at ${stage}`, { cause });
    this.name = 'EncoderError';
  }
}

/** What the code and its styles need beyond WebCodecs. Chrome 111 and Safari 16.4 have all of it. */
const hasNeededFeatures = () =>
  typeof Array.prototype.findLast === 'function' &&
  typeof AbortSignal.prototype.throwIfAborted === 'function' &&
  typeof CanvasRenderingContext2D.prototype.roundRect === 'function' &&
  'inert' in HTMLElement.prototype &&
  typeof Intl.Segmenter === 'function' &&
  CSS.supports('color', 'color-mix(in oklab, red, blue)');

/** Never rejects. */
export async function probeExport(
  quality: ExportQuality = DEFAULT_EXPORT_QUALITY,
  stage: { width: number; height: number } = EXPORT_SIZE,
): Promise<Probe> {
  try {
    if (!window.isSecureContext) return { ok: false, reason: 'insecure-context', targetSupported: false, maxSupportedBitrate: 0 };
    if (typeof VideoEncoder === 'undefined') return { ok: false, reason: 'no-webcodecs', targetSupported: false, maxSupportedBitrate: 0 };
    if (!hasNeededFeatures()) return { ok: false, reason: 'old-browser', targetSupported: false, maxSupportedBitrate: 0 };
    const library = await import('mediabunny').catch((error: unknown) => void console.warn(error));
    if (!library) return { ok: false, reason: 'load-failed', targetSupported: false, maxSupportedBitrate: 0 };
    const { canEncodeVideo, Quality } = library;
    const dimensions = exportDimensions(stage, quality);
    const supports = (bitrate: number) => canEncodeVideo('avc', {
      ...dimensions,
      quality: new Quality({ bitrate, bitrateMode: 'variable' }),
      frameRate: FPS,
    });
    const targetBitrate = exportVideoBitrate(quality);
    const capabilityCeiling = quality === 1080 || quality === 2160 ? targetBitrate * 2 : targetBitrate;
    const targetSupported = await supports(targetBitrate);
    if (!targetSupported) {
      // WebCodecs can reject a bitrate while still supporting the same frame size at a lower rate.
      let lowestSupported = 0;
      let highestUnsupported = targetBitrate - 1;
      for (let attempt = 0; attempt < 8 && highestUnsupported - lowestSupported > 1; attempt++) {
        const candidate = Math.ceil((lowestSupported + highestUnsupported) / 2);
        if (await supports(candidate)) lowestSupported = candidate;
        else highestUnsupported = candidate;
      }
      return lowestSupported > 0
        ? { ok: true, targetSupported: false, maxSupportedBitrate: lowestSupported }
        : { ok: false, reason: 'no-avc', targetSupported: false, maxSupportedBitrate: 0 };
    }

    // Find headroom for one adaptive retry when the first pass undershoots the desired VBR range.
    let lowestSupported = targetBitrate;
    let highestUnsupported = capabilityCeiling;
    if (capabilityCeiling === targetBitrate) {
      return { ok: true, targetSupported: true, maxSupportedBitrate: targetBitrate };
    }
    if (await supports(capabilityCeiling)) {
      return { ok: true, targetSupported: true, maxSupportedBitrate: capabilityCeiling };
    }
    for (let attempt = 0; attempt < 8 && highestUnsupported - lowestSupported > 1; attempt++) {
      const candidate = Math.ceil((lowestSupported + highestUnsupported) / 2);
      if (await supports(candidate)) lowestSupported = candidate;
      else highestUnsupported = candidate;
    }
    return { ok: true, targetSupported: true, maxSupportedBitrate: lowestSupported };
  } catch (error) {
    // The browser threw when asked. No video can be made here.
    console.warn(error);
    return { ok: false, reason: 'no-avc', targetSupported: false, maxSupportedBitrate: 0 };
  }
}

const STALLED = new Error('the encoder stopped answering');

/**
 * Every wait on the encoder goes through here. A hung encoder never settles its own promise, so the wait
 * races the cancel signal and a timeout.
 */
function encoderCall<T>(stage: EncoderStage, pending: Promise<T>, signal: AbortSignal, frame?: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const settle = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', onAbort);
    };
    const fail = (cause: unknown) => {
      settle();
      reject(signal.aborted ? signal.reason : new EncoderError(stage, cause, cause === STALLED, frame));
    };
    const onAbort = () => fail(signal.reason);
    const timer = setTimeout(() => fail(STALLED), STALL_MS[stage]);
    signal.addEventListener('abort', onAbort);
    pending.then((value) => {
      settle();
      resolve(value);
    }, fail);
    if (signal.aborted) onAbort();
  });
}

type ExportRequest = {
  scene: Scene;
  tpl: Template;
  assets: AssetProvider;
  signal: AbortSignal;
  quality?: ExportQuality;
  onProgress?: (framesDone: number, totalFrames: number) => void;
};

type ExportMeasurement = {
  frames: number;
  width: number;
  height: number;
  durationSec: number;
  outputBytes: number;
  audioIncluded: boolean;
  setupMs: number;
  assetsMs: number;
  drawMs: number;
  encoderMs: number;
  finalizeMs: number;
  totalMs: number;
  perFrameMs: {
    assets: { p50: number; p95: number; max: number };
    draw: { p50: number; p95: number; max: number };
    encoder: { p50: number; p95: number; max: number };
  };
};

type BenchmarkWindow = Window & {
  __reelsOnBeatBenchmarkHook?: (measurement: ExportMeasurement) => void;
};

function summarizeFrameTimes(values: number[]) {
  if (values.length === 0) return { p50: 0, p95: 0, max: 0 };
  values.sort((a, b) => a - b);
  return {
    p50: values[Math.floor((values.length - 1) * 0.5)]!,
    p95: values[Math.floor((values.length - 1) * 0.95)]!,
    max: values[values.length - 1]!,
  };
}

// The 10–16 Mbps working range includes audio. The hard ceiling applies to video alone.
const MAX_1080_VIDEO_RATE = 18_000_000;

function averageBitrateRange(quality: ExportQuality) {
  if (quality === 1080) return { min: 10_000_000, max: EXPORT_1080_AVERAGE_BITRATE_LIMIT };
  if (quality === 2160) return { min: 30_000_000, max: 45_000_000 };
  return null;
}

/** One run over every frame, with its own canvas and encoder. */
async function encodeOnce(
  { scene, tpl, assets, signal, onProgress, quality = DEFAULT_EXPORT_QUALITY }: ExportRequest,
  fullRange: boolean | null,
  videoBitrate: number,
) {
  const canvas = document.createElement('canvas');
  const stage = stageFor(tpl);
  const dimensions = exportDimensions(stage, quality);
  const scale = dimensions.width / stage.width;
  canvas.width = dimensions.width;
  canvas.height = dimensions.height;
  const ctx = canvas.getContext('2d', { alpha: false })!;
  ctx.imageSmoothingQuality = 'high';
  const schedule = assetSchedule(tpl, scene, false);
  const { total } = schedule;
  let poster = '';

  const selected = selectedSoundtrack(scene, tpl);
  const explicitLength = scene.adjustment?.lengthMode !== undefined;
  const outputDuration = total / FPS;
  const selectedGenerated = typeof selected === 'string' && isGeneratedMusic(selected);
  const repeatMusic = typeof selected === 'object';
  const audioSpeed = explicitLength || selectedGenerated ? 100 : scene.adjustment?.speed;
  const lengthMode = scene.adjustment?.lengthMode;
  const soundtrackOption = lengthMode === 'minute' || lengthMode === 'auto' ? 3
    : lengthMode === '30' ? 1 : lengthMode === '45' ? 2 : lengthMode === 'original' ? 0
      : scene.adjustment?.option ?? 0;
  const variant = selected === tpl.soundtrack && tpl.id === 'year-finale' ? scene.adjustment?.variant ?? 0 : 0;
  const included = selected !== undefined && soundtrackAvailable(selected, soundtrackOption, variant, outputDuration) && !(typeof selected === 'string' && !isGeneratedMusic(selected) && audioSpeed !== undefined && audioSpeed !== 100 && !adjustedSoundtrackAvailable(selected, audioSpeed));
  let videoBytes = 0;
  const music = !included ? undefined : typeof selected === 'object'
    ? selected.mix({ ...scene.adjustment, speed: audioSpeed ?? 100 })
    : selected && !isGeneratedMusic(selected) && isRecap(tpl.id)
    ? soundtrackFile(selected, soundtrackOption, variant, outputDuration).then(result => result.file)
      : selected;
  const measure = (window as BenchmarkWindow).__reelsOnBeatBenchmarkHook;
  const started = measure ? performance.now() : 0;
  // Loaded before the encoder opens, so that a failed download is not taken for a failed encoder.
  const audio = music
    ? await encoderCall('music', Promise.resolve(music).then(file => score(file, audioSpeed, outputDuration, repeatMusic)), signal)
    : null;
  const opening = openEncoder(canvas, (packet, meta) => {
    videoBytes += packet.byteLength;
    labelColorRange(meta, fullRange);
  }, audio, videoBitrate);
  try {
    const assetFrames = measure ? [] as number[] : undefined;
    const drawFrames = measure ? [] as number[] : undefined;
    const encoderFrames = measure ? [] as number[] : undefined;
    let assetsMs = 0;
    let drawMs = 0;
    let encoderMs = 0;
    const setupStarted = started;
    const encoder = await encoderCall('setup', opening, signal);
    const setupMs = measure ? performance.now() - setupStarted : 0;
    for (let frame = 0; frame < total; frame++) {
      signal.throwIfAborted();
      const assetsStarted = measure ? performance.now() : 0;
      const lookup = await encoderCall('asset', assets.ensure(schedule.at(frame), signal), signal, frame + 1);
      if (measure) {
        const elapsed = performance.now() - assetsStarted;
        assetsMs += elapsed;
        assetFrames!.push(elapsed);
      }
      const drawStarted = measure ? performance.now() : 0;
      renderFrame(ctx, frame, scene, tpl, lookup, scale);
      if (measure) {
        const elapsed = performance.now() - drawStarted;
        drawMs += elapsed;
        drawFrames!.push(elapsed);
      }
      if (frame === 0) poster = canvas.toDataURL('image/jpeg', 0.9);
      assets.prefetch?.(schedule.upcoming(frame));
      const encoderStarted = measure ? performance.now() : 0;
      await encoderCall('frame', encoder.add(frame / FPS, 1 / FPS), signal, frame + 1);
      if (measure) {
        const elapsed = performance.now() - encoderStarted;
        encoderMs += elapsed;
        encoderFrames!.push(elapsed);
      }
      onProgress?.(frame + 1, total);
    }
    const finalizeStarted = measure ? performance.now() : 0;
    const blob = await encoderCall('finalize', encoder.finish(), signal);
    if (measure) {
      const finalizeMs = performance.now() - finalizeStarted;
      const measurement = {
        frames: total,
        width: dimensions.width,
        height: dimensions.height,
        durationSec: total / FPS,
        outputBytes: blob.size,
        audioIncluded: included,
        setupMs,
        assetsMs,
        drawMs,
        encoderMs,
        finalizeMs,
        totalMs: performance.now() - started,
        perFrameMs: {
          assets: summarizeFrameTimes(assetFrames!),
          draw: summarizeFrameTimes(drawFrames!),
          encoder: summarizeFrameTimes(encoderFrames!),
        },
      };
      try {
        measure(measurement);
      } catch {
        // Opt-in benchmark reporting must not affect video creation.
      }
    }
    return {
      kind: 'ok' as const,
      blob,
      durationSec: total / FPS,
      quality,
      poster,
      audioIncluded: included,
      outputBytes: blob.size,
      averageBitrate: blob.size * 8 / outputDuration,
      averageVideoBitrate: videoBytes * 8 / outputDuration,
      width: dimensions.width,
      height: dimensions.height,
    };
  } catch (error) {
    // Also when the setup wait gave up, before the encoder arrived.
    discardEncoder(opening);
    throw error;
  }
}

async function encodeWithStallRetry(request: ExportRequest, fullRange: boolean | null, videoBitrate: number) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await encodeOnce(request, fullRange, videoBitrate);
    } catch (error) {
      // A stall gets one more try with a fresh encoder.
      if (request.signal.aborted || attempt > 1 || !(error instanceof EncoderError && error.stalled)) throw error;
      console.warn(error.message, '- retrying');
    }
  }
}

/** Every wait in here races the cancel signal, so a cancelled job always ends. */
export async function exportVideo(request: ExportRequest): Promise<ExportOutcome> {
  const { signal } = request;
  try {
    const probe = await encoderCall('setup', probeExport(request.quality, stageFor(request.tpl)), signal);
    if (!probe.ok) return { kind: 'unsupported', reason: probe.reason };
    await encoderCall('setup', loadCanvasFonts(), signal);

    const quality = request.quality ?? DEFAULT_EXPORT_QUALITY;
    const fullRange = await detectFullRange(signal);
    const targetBitrate = exportVideoBitrate(quality);
    const initialBitrate = Math.min(targetBitrate, probe.maxSupportedBitrate);
    let result = await encodeWithStallRetry(request, fullRange, initialBitrate);
    const range = averageBitrateRange(quality);
    if (range && (result.averageBitrate < range.min || result.averageBitrate > range.max)) {
      const desiredAverage = targetBitrate;
      const feedbackBitrate = Math.round(initialBitrate * desiredAverage / Math.max(1, result.averageBitrate));
      const adjustedBitrate = Math.max(1_000_000, Math.min(probe.maxSupportedBitrate, feedbackBitrate));
      if (adjustedBitrate !== initialBitrate) {
        // A quality adjustment is optional. Keep the completed file if this
        // extra pass stalls, and always honour an explicit cancellation.
        try {
          const retry = await encodeOnce(request, fullRange, adjustedBitrate);
          const allowed = quality !== 1080 || retry.averageVideoBitrate <= MAX_1080_VIDEO_RATE;
          const firstOverLimit = quality === 1080 && result.averageVideoBitrate > MAX_1080_VIDEO_RATE;
          const inRange = retry.averageBitrate >= range.min && retry.averageBitrate <= range.max;
          const nearer = Math.abs(retry.averageBitrate - desiredAverage) < Math.abs(result.averageBitrate - desiredAverage);
          if (allowed && (firstOverLimit || inRange || nearer)) result = retry;
        } catch (error) {
          if (signal.aborted) throw error;
          console.warn('Retaining the completed export after bitrate adjustment failed', error);
        }
      }
    }
    if (signal.aborted) return { kind: 'cancelled' };
    if (quality === 1080 && result.averageVideoBitrate > MAX_1080_VIDEO_RATE) {
      throw new Error('Video encoder could not meet the 18 Mbps video limit');
    }
    const bitrateRangeMet = range
      ? result.averageBitrate >= range.min && result.averageBitrate <= range.max
      : null;
    return { ...result, bitrateRangeMet };
  } catch (error) {
    if (signal.aborted) return { kind: 'cancelled' };
    throw error;
  }
}
