import { untilAborted } from '../core/abort';
import { DETAIL_HEIGHT, DETAIL_WIDTH, photoDetail } from '../core/photo-detail';
import { MAX_PHOTOS } from '../core/timeline';
import { readClip, VideoCodecDecodeError } from './clip';
import type { Tier } from '../templates/contract';
import type { PhotoFraming, VideoEdit } from '../templates/contract';

/** Long edge of the two JPEG tiers kept for each photo. */
const LARGE_EDGE = 2560;
const SMALL_EDGE = 480;
const JPEG_QUALITY = 0.9;
// Keep common 12MP originals for a single export-canvas scale. Pre-resize only larger sources.
const MAX_DIRECT_EXPORT_PIXELS = 16 * 1024 * 1024;
const MAX_PARALLEL_STILL_PIXELS = 1024 * 1024;
/** Long edge of the PNG kept beside them for a photo with transparent parts. */
const CUTOUT_EDGE = 800;
/** Of the pixels, how many must be see-through for the photo to count as a cut-out. */
const CUTOUT_SHARE = 0.02;
// Keep compressed still sources attached to their preview tier without decoding or
// copying them during import. History saves this Blob for later full-resolution export.
const originalStillByLargeTier = new WeakMap<Blob, Blob>();

export type PhotoAsset = {
  id: string;
  name: string;
  width: number;
  height: number;
  large: Blob;
  small: Blob;
  motion?: Blob[];
  /** Original compressed source for a newly imported video, retained for on-demand decoding. */
  videoOriginal?: Blob;
  /** Number of 30 fps source positions represented by the retained video duration. */
  videoSamples?: number;
  /** Source video duration retained for beat-aware template timing. */
  videoSeconds?: number;
  videoEdit?: VideoEdit;
  detail?: Uint8Array;
  /** A normalized source point to keep near the centre of cropped placements. */
  framing?: PhotoFraming;
  /** The photo with its transparency. Absent for a photo that has none. */
  cutout?: Blob;
};

/** The file a template's tier stands for. A photo without a cut-out answers `C` with its small tier. */
export const blobOfTier = (asset: PhotoAsset, tier: Tier, sample?: number, fullResolution = false): Blob => {
  if (sample !== undefined) {
    if (asset.motion) return asset.motion[sample]!;
    if (asset.videoOriginal) return tier === 'S' ? asset.small : asset.large;
  }
  if (fullResolution && tier !== 'S') return originalStillByLargeTier.get(asset.large) ??
    (tier === 'L' ? asset.large : asset.cutout ?? asset.small);
  return tier === 'L' ? asset.large : tier === 'C' ? (asset.cutout ?? asset.small) : asset.small;
};

/** Original still source retained for a full-resolution export. */
export function originalStillSource(asset: PhotoAsset): Blob | undefined {
  return originalStillByLargeTier.get(asset.large);
}

/** Reconnect a persisted source file to its preview tier after history is loaded. */
export function restoreOriginalStillSource(asset: PhotoAsset, original: Blob) {
  originalStillByLargeTier.set(asset.large, original);
}

export class PhotoDecodeError extends Error {
  constructor(
    readonly fileName: string,
    cause: unknown,
  ) {
    super(`cannot read ${fileName}`, { cause });
    this.name = 'PhotoDecodeError';
  }
}

/** The photos themselves arrive one by one through `onProgress`. */
export type IngestResult = { failed: PhotoDecodeError[]; truncated: number; duplicates: number };

/** Filenames of HEVC clips that the browser's real first-frame decoder rejected. */
export function hevcFailureNames(failed: readonly PhotoDecodeError[]): string[] {
  return failed
    .filter((error) => error.cause instanceof VideoCodecDecodeError && error.cause.codec === 'hevc')
    .map((error) => error.fileName);
}

type Decoded = { source: CanvasImageSource; width: number; height: number; release: () => void };

async function decode(file: Blob, resize?: { width: number; height: number; maxEdge: number }, signal?: AbortSignal): Promise<Decoded> {
  try {
    const resizeOptions = resize && Math.max(resize.width, resize.height) > resize.maxEdge
      ? resize.width >= resize.height
        ? { resizeWidth: resize.maxEdge, resizeQuality: 'high' as const }
        : { resizeHeight: resize.maxEdge, resizeQuality: 'high' as const }
      : undefined;
    const bitmap = await createImageBitmap(file, {
      imageOrientation: 'from-image',
      ...resizeOptions,
    });
    if (signal?.aborted) {
      bitmap.close();
      signal.throwIfAborted();
    }
    return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
  } catch {
    signal?.throwIfAborted();
    // Some formats open in <img> only.
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.src = url;
    try {
      await image.decode();
      if (!image.naturalWidth || !image.naturalHeight) throw new Error('the image has no size');
    } catch (error) {
      URL.revokeObjectURL(url);
      throw error;
    }
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    };
  }
}

/** Never upscales. With a `ground`, transparent areas take that colour; without one they stay transparent. */
function shrink(source: CanvasImageSource, width: number, height: number, maxEdge: number, ground: string | null = '#fff') {
  const ratio = Math.min(1, maxEdge / Math.max(width, height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width * ratio));
  canvas.height = Math.max(1, Math.round(height * ratio));
  const ctx = canvas.getContext('2d', { willReadFrequently: !ground })!;
  if (ground) {
    ctx.fillStyle = ground;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

const encode = (canvas: HTMLCanvasElement, type: 'image/jpeg' | 'image/png') =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(`cannot write ${type}`))), type, JPEG_QUALITY);
  });

type StillHeader = { width: number; height: number; metadataFree: boolean; orientation?: number };

/** Read dimensions even when a JPEG has metadata, so large images can be decoded at tier size. */
async function inspectStillHeader(file: Blob & { name?: string }): Promise<StillHeader | null> {
  if (file.type === 'image/webp' || /\.webp$/iu.test(file.name ?? '')) {
    const bytes = new Uint8Array(await file.slice(0, 32).arrayBuffer());
    if (bytes.length < 20 || String.fromCharCode(...bytes.subarray(0, 4)) !== 'RIFF' ||
      String.fromCharCode(...bytes.subarray(8, 12)) !== 'WEBP' ||
      String.fromCharCode(...bytes.subarray(12, 16)) !== 'VP8 ') return null;
    const riffSize = bytes[4]! | (bytes[5]! << 8) | (bytes[6]! << 16) | (bytes[7]! << 24);
    const chunkSize = bytes[16]! | (bytes[17]! << 8) | (bytes[18]! << 16) | (bytes[19]! << 24);
    if (riffSize !== file.size - 8 || file.size !== 20 + chunkSize + (chunkSize & 1) || bytes.length < 30 ||
      bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) return null;
    const width = (bytes[26]! | (bytes[27]! << 8)) & 0x3fff;
    const height = (bytes[28]! | (bytes[29]! << 8)) & 0x3fff;
    return width && height ? { width, height, metadataFree: true } : null;
  }
  if (file.type !== 'image/jpeg' && !/\.jpe?g$/iu.test(file.name ?? '')) return null;
  const bytes = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer());
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let width = 0;
  let height = 0;
  let metadataFree = true;
  let orientation = 1;
  let offset = 2;
  while (offset + 3 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    while (bytes[offset] === 0xff) offset++;
    const marker = bytes[offset++]!;
    if (marker === 0xda) {
      const rotated = orientation >= 5 && orientation <= 8;
      return width && height ? {
        width: rotated ? height : width,
        height: rotated ? width : height,
        metadataFree,
        orientation,
      } : null;
    }
    if (marker === 0xd9 || marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (offset + 1 >= bytes.length) return null;
    const length = (bytes[offset]! << 8) | bytes[offset + 1]!;
    if (length < 2 || offset + length > bytes.length) return null;
    if (marker === 0xe0) {
      // Allow only JFIF density data without an embedded thumbnail.
      const payload = offset + 2;
      if (length < 16 || String.fromCharCode(...bytes.subarray(payload, payload + 5)) !== 'JFIF\0' || bytes[payload + 12] !== 0 || bytes[payload + 13] !== 0) metadataFree = false;
    } else if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) {
      // EXIF, XMP, ICC, IPTC, comments, and unknown application metadata are stripped by re-encoding.
      metadataFree = false;
      if (marker === 0xe1 && length >= 16 && String.fromCharCode(...bytes.subarray(offset + 2, offset + 8)) === 'Exif\0\0') {
        const tiff = offset + 8;
        const little = bytes[tiff] === 0x49 && bytes[tiff + 1] === 0x49;
        const big = bytes[tiff] === 0x4d && bytes[tiff + 1] === 0x4d;
        if ((little || big) && read16(bytes, tiff + 2, little) === 42) {
          const ifd = tiff + read32(bytes, tiff + 4, little);
          const count = read16(bytes, ifd, little);
          for (let entry = ifd + 2; entry + 12 <= Math.min(offset + length, bytes.length); entry += 12) {
            if (entry >= ifd + 2 + count * 12) break;
            if (read16(bytes, entry, little) === 0x0112 && read16(bytes, entry + 2, little) === 3 && read32(bytes, entry + 4, little) === 1) {
              orientation = read16(bytes, entry + 8, little);
              break;
            }
          }
        }
      }
    }
    if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker)) {
      if (length < 8) return null;
      height = (bytes[offset + 3]! << 8) | bytes[offset + 4]!;
      width = (bytes[offset + 5]! << 8) | bytes[offset + 6]!;
    }
    offset += length;
  }
  return null;
}

/** Decode from source, with enough pixels for a landscape-to-portrait cover crop. */
export async function exportStillBitmap(blob: Blob, quality: number, zoom: number) {
  const header = quality < 2160 ? await inspectStillHeader(blob) : null;
  if (header && header.width * header.height > MAX_DIRECT_EXPORT_PIXELS) {
    const { width, height } = header;
    const scale = Math.min(1, Math.ceil(quality * 16 / 9) * zoom / Math.min(width, height));
    if (scale < 1) {
      try {
        return await createImageBitmap(blob, {
          resizeWidth: Math.round(width * scale), resizeHeight: Math.round(height * scale),
          imageOrientation: 'from-image', resizeQuality: 'high',
        });
      } catch {
        // Older WebKit versions can reject bitmap resize options.
      }
    }
  }
  return createImageBitmap(blob);
}

function read16(bytes: Uint8Array, offset: number, little: boolean) {
  if (offset < 0 || offset + 1 >= bytes.length) return 0;
  return little ? bytes[offset]! | (bytes[offset + 1]! << 8) : (bytes[offset]! << 8) | bytes[offset + 1]!;
}

function read32(bytes: Uint8Array, offset: number, little: boolean) {
  if (offset < 0 || offset + 3 >= bytes.length) return 0;
  return little
    ? (bytes[offset]! | (bytes[offset + 1]! << 8) | (bytes[offset + 2]! << 16) | (bytes[offset + 3]! << 24)) >>> 0
    : ((bytes[offset]! << 24) | (bytes[offset + 1]! << 16) | (bytes[offset + 2]! << 8) | bytes[offset + 3]!) >>> 0;
}

/** Whether enough of the picture is see-through. Read from a small copy: the answer does not need more. */
function isCutout(source: CanvasImageSource, width: number, height: number) {
  const probe = shrink(source, width, height, 96, null);
  const { data } = probe.getContext('2d')!.getImageData(0, 0, probe.width, probe.height);
  let clear = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i]! < 128) clear++;
  probe.width = probe.height = 0;
  return clear / (data.length / 4) >= CUTOUT_SHARE;
}

/** Match coverPhoto's centre crop once during import, before the small canvas is released. */
function compositionOf(source: HTMLCanvasElement) {
  const probe = document.createElement('canvas');
  probe.width = DETAIL_WIDTH;
  probe.height = DETAIL_HEIGHT;
  try {
    const ctx = probe.getContext('2d', { willReadFrequently: true })!;
    const scale = Math.max(probe.width / source.width, probe.height / source.height);
    const w = source.width * scale;
    const h = source.height * scale;
    ctx.drawImage(source, (probe.width - w) / 2, (probe.height - h) / 2, w, h);
    return photoDetail(ctx.getImageData(0, 0, probe.width, probe.height).data);
  } finally {
    probe.width = probe.height = 0;
  }
}

export const isVideo = (file: File) => file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm)$/i.test(file.name);

type StillWorkerResult = { large: Blob; small: Blob; width: number; height: number; detail: Uint8Array; cutout?: Blob };

type StillWorkerSlot = { worker: Worker; workerUrl: string | undefined; busy: boolean; idleTimer?: ReturnType<typeof setTimeout> };
const stillWorkerPool: StillWorkerSlot[] = [];
const stillWorkerWaiters = new Set<() => void>();

function createStillWorker() {
  const code = process.env.NEXT_PUBLIC_PHOTO_WORKER_CODE;
  if (!code) return {
    worker: new Worker(new URL('./photo-worker.ts', import.meta.url), { type: 'module' }),
    workerUrl: undefined,
  };

  const workerUrl = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  try {
    return { worker: new Worker(workerUrl), workerUrl };
  } catch (error) {
    URL.revokeObjectURL(workerUrl);
    throw error;
  }
}

function stillWorkerLimit() {
  if (typeof navigator === 'undefined') return 1;
  const nav = navigator as Navigator & { deviceMemory?: number };
  // Keep mobile devices at one or two scaled decodes when RAM is unknown.
  if (nav.hardwareConcurrency >= 12 && (nav.deviceMemory ?? 0) >= 16) return 6;
  if (nav.hardwareConcurrency >= 8 && (nav.deviceMemory ?? 0) >= 8) return 4;
  return nav.hardwareConcurrency >= 4 ? 2 : 1;
}

async function acquireStillWorker(signal: AbortSignal) {
  for (;;) {
    signal.throwIfAborted();
    const idle = stillWorkerPool.find((slot) => !slot.busy);
    if (idle) {
      clearTimeout(idle.idleTimer);
      idle.busy = true;
      return idle;
    }
    if (stillWorkerPool.length < stillWorkerLimit()) {
      const slot = { ...createStillWorker(), busy: true };
      // An idle preload can fail before a job attaches its own error handler.
      slot.worker.addEventListener('error', () => {
        if (!slot.busy) releaseStillWorker(slot, true);
      });
      stillWorkerPool.push(slot);
      return slot;
    }
    await new Promise<void>((resolve, reject) => {
      const wake = () => {
        signal.removeEventListener('abort', abort);
        stillWorkerWaiters.delete(wake);
        resolve();
      };
      const abort = () => {
        stillWorkerWaiters.delete(wake);
        reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
      };
      stillWorkerWaiters.add(wake);
      signal.addEventListener('abort', abort, { once: true });
    });
  }
}

function releaseStillWorker(slot: StillWorkerSlot, terminate = false) {
  if (terminate) {
    clearTimeout(slot.idleTimer);
    slot.worker.terminate();
    if (slot.workerUrl) URL.revokeObjectURL(slot.workerUrl);
    const index = stillWorkerPool.indexOf(slot);
    if (index >= 0) stillWorkerPool.splice(index, 1);
  } else {
    slot.busy = false;
    // Drop the decoder heap before long playback and export on memory-limited devices.
    slot.idleTimer = setTimeout(() => releaseStillWorker(slot, true), 1500);
  }
  for (const wake of stillWorkerWaiters) wake();
}

/** Load the worker bundle while the native picker is open, without reading any files. */
export function warmPhotoImport() {
  if (stillWorkerPool.length || typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
  void acquireStillWorker(new AbortController().signal).then((slot) => {
    releaseStillWorker(slot);
  }).catch(() => { /* A browser without module workers uses the main-thread path. */ });
}

async function processStillInWorker(
  file: File,
  header: StillHeader | null,
  reuseLarge: boolean,
  checkCutout: boolean,
  signal: AbortSignal,
) {
  const slot = await acquireStillWorker(signal);
  const worker = slot.worker;
  return new Promise<StillWorkerResult>((resolve, reject) => {
    const cleanup = () => {
      signal.removeEventListener('abort', abort);
      worker.removeEventListener('message', message);
      worker.removeEventListener('error', error);
    };
    const abort = () => {
      cleanup();
      releaseStillWorker(slot, true);
      reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
    };
    const error = (event: ErrorEvent) => {
      cleanup();
      releaseStillWorker(slot, true);
      reject(new Error(event.message || 'still worker failed'));
    };
    const message = (event: MessageEvent<{ type: 'done' | 'error'; result?: StillWorkerResult; error?: string }>) => {
      const data = event.data;
      if (data.type === 'done' && data.result) {
        cleanup();
        releaseStillWorker(slot);
        resolve(data.result);
      } else if (data.type === 'error') {
        cleanup();
        releaseStillWorker(slot);
        reject(new Error(data.error ?? 'still worker failed'));
      }
    };
    if (signal.aborted) return abort();
    signal.addEventListener('abort', abort, { once: true });
    worker.addEventListener('message', message);
    worker.addEventListener('error', error);
    try {
      worker.postMessage({ file, ...(header && { width: header.width, height: header.height }), orientation: header?.orientation, reuseLarge, checkCutout });
    } catch (error) {
      cleanup();
      releaseStillWorker(slot, true);
      reject(error);
    }
  });
}

export async function toAsset(
  file: File,
  firstInProject: boolean,
  signal: AbortSignal,
  safeStillHeader?: StillHeader | null,
  onStillDecodeReleased?: () => void,
): Promise<PhotoAsset> {
  const clip = isVideo(file) ? await readClip(file, signal, firstInProject) : undefined;
  if (clip) {
    return {
      id: crypto.randomUUID(),
      name: file.name,
      videoOriginal: file,
      videoSamples: clip.sampleCount,
      videoSeconds: clip.durationSeconds,
      width: clip.width,
      height: clip.height,
      detail: clip.detail,
      large: clip.poster,
      small: clip.poster,
    };
  }

  const header = safeStillHeader === undefined ? await inspectStillHeader(file) : safeStillHeader;
  const metadataFreeStill = header?.metadataFree === true;
  signal.throwIfAborted();
  const maxEdgeHint = header ? Math.max(header.width, header.height) : Infinity;
  const reuseLargeHint = metadataFreeStill && maxEdgeHint <= LARGE_EDGE;

  if (!(reuseLargeHint && maxEdgeHint <= SMALL_EDGE) && typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined') {
    try {
      const processed = await processStillInWorker(
        file,
        header,
        reuseLargeHint,
        !metadataFreeStill && file.type !== 'image/jpeg' && !/\.jpe?g$/iu.test(file.name),
        signal,
      );
      signal.throwIfAborted();
      originalStillByLargeTier.set(processed.large, file);
      return {
        id: crypto.randomUUID(),
        name: file.name,
        width: processed.width,
        height: processed.height,
        detail: processed.detail,
        large: processed.large,
        small: processed.small,
        ...(processed.cutout && { cutout: processed.cutout }),
      };
    } catch (error) {
      signal.throwIfAborted();
      // Older browsers may support module workers but not OffscreenCanvas encoding.
      // The fallback still asks the image decoder for a tier-sized bitmap.
      void error;
    }
  }

  const full = await decode(file, header ? { width: header.width, height: header.height, maxEdge: LARGE_EDGE } : undefined, signal);
  const width = full.width;
  const height = full.height;
  // Reuse decisions must be based on original dimensions; the decoder may already
  // have resized this bitmap to the large tier.
  const reuseLarge = reuseLargeHint;
  const reuseSmall = metadataFreeStill && maxEdgeHint <= SMALL_EDGE;
  let large: HTMLCanvasElement | undefined;
  let small: HTMLCanvasElement | undefined;
  let clear: HTMLCanvasElement | null = null;
  let fullReleased = false;
  const releaseFull = () => {
    if (fullReleased) return;
    fullReleased = true;
    full.release();
    onStillDecodeReleased?.();
  };
  try {
    try {
      signal.throwIfAborted();
      large = reuseLarge ? undefined : shrink(full.source, width, height, LARGE_EDGE);
      small = shrink(reuseLarge ? full.source : large!, header?.width ?? width, header?.height ?? height, SMALL_EDGE);
      if (!metadataFreeStill && file.type !== 'image/jpeg' && !/\.jpe?g$/iu.test(file.name) && isCutout(full.source, width, height)) {
        clear = shrink(full.source, width, height, CUTOUT_EDGE, null);
      }
    } finally {
      // The full-size decode is the biggest allocation, so release it before encoding tiers.
      releaseFull();
    }
    signal.throwIfAborted();
    const [largeBlob, smallBlob] = await Promise.all([
      reuseLarge ? file : encode(large!, 'image/jpeg'),
      reuseSmall ? file : encode(small!, 'image/jpeg'),
    ]);
    signal.throwIfAborted();
    const detail = compositionOf(small!);
    signal.throwIfAborted();
    const cutout = clear ? await encode(clear, 'image/png') : undefined;
    signal.throwIfAborted();
    originalStillByLargeTier.set(largeBlob, file);
    return {
      id: crypto.randomUUID(),
      name: file.name,
      width: header?.width ?? width,
      height: header?.height ?? height,
      detail,
      large: largeBlob,
      small: smallBlob,
      ...(cutout && { cutout }),
    };
  } finally {
    releaseFull();
    // iOS counts canvas memory until the canvas is emptied.
    if (large) large.width = large.height = 0;
    if (small) small.width = small.height = 0;
    if (clear) clear.width = clear.height = 0;
  }
}

// Only compare files of the same size and never read a whole movie into memory.
async function identicalFiles(a: File, b: File, signal: AbortSignal) {
  const chunk = 1024 * 1024;
  for (let offset = 0; offset < a.size; offset += chunk) {
    signal.throwIfAborted();
    const left = new Uint8Array(await a.slice(offset, offset + chunk).arrayBuffer());
    const right = new Uint8Array(await b.slice(offset, offset + chunk).arrayBuffer());
    for (let i = 0; i < left.length; i++) if (left[i] !== right[i]) return false;
  }
  return true;
}

/** Reads selected files with a bounded decode queue and reports results in pick order. */
export async function ingestFiles(
  files: readonly File[],
  {
    limit = MAX_PHOTOS,
    distinct = false,
    existingCount,
    signal,
    onProgress,
  }: {
    limit?: number;
    distinct?: boolean;
    existingCount: number;
    signal: AbortSignal;
    onProgress?: (done: number, total: number, added: PhotoAsset | null) => void;
  },
): Promise<IngestResult> {
  const batch = files.slice(0, Math.max(0, limit - existingCount));
  const seen = new Map<number, File[]>();
  const result: IngestResult = { duplicates: 0, failed: [], truncated: files.length - batch.length };

  type Outcome = { asset: PhotoAsset | null; error?: PhotoDecodeError; duplicate?: boolean };
  const outcomes: (Outcome | undefined)[] = Array.from({ length: batch.length });
  const kinds: ('video' | 'small' | 'scaled' | 'full' | 'skip')[] = Array.from({ length: batch.length }, () => 'skip');
  const headers: (StillHeader | null)[] = Array.from({ length: batch.length }, () => null);
  const pending: number[] = [];
  let headersDone = 0;
  let nextToReport = 0;
  let reported = 0;

  const flushInOrder = () => {
    while (outcomes[nextToReport]) {
      const outcome = outcomes[nextToReport]!;
      if (outcome.error) result.failed.push(outcome.error);
      onProgress?.(++reported, batch.length, outcome.asset);
      nextToReport++;
    }
  };

  // Deduplicate before dispatch so parallel decodes cannot race the seen set.
  // This path is used for template imports that explicitly ask for distinct files.
  if (distinct) {
    for (const [index, file] of batch.entries()) {
      signal.throwIfAborted();
      const matches = seen.get(file.size) ?? [];
      let duplicate = false;
      try {
        for (const other of matches) {
          if (await identicalFiles(file, other, signal)) {
            duplicate = true;
            result.duplicates++;
            outcomes[index] = { asset: null, duplicate: true };
            break;
          }
        }
      } catch (error) {
        signal.throwIfAborted();
        outcomes[index] = { asset: null, error: new PhotoDecodeError(file.name, error) };
        continue;
      }
      if (!duplicate) {
        matches.push(file);
        seen.set(file.size, matches);
      }
    }
  }

  const process = async (index: number, onStillDecodeReleased?: () => void) => {
    const file = batch[index]!;
    signal.throwIfAborted();
    let outcome: Outcome;
    try {
      const hint = isVideo(file) ? undefined : headers[index];
      const asset = await untilAborted(
        toAsset(file, existingCount + index === 0, signal, hint, onStillDecodeReleased),
        signal,
      );
      outcome = { asset };
    } catch (error) {
      signal.throwIfAborted();
      outcome = { asset: null, error: new PhotoDecodeError(file.name, error) };
    }
    signal.throwIfAborted();
    outcomes[index] = outcome;
    flushInOrder();
  };

  // Keep video decoders serial. Two concurrent 4K decodes can exhaust mobile memory.
  let activeVideos = 0;
  let activeFullStillDecode = false;
  const waitingWorkers = new Set<() => void>();
  const wakeWorkers = () => {
    for (const wake of waitingWorkers) wake();
  };
  const worker = async () => {
    for (;;) {
      signal.throwIfAborted();
      const position = pending.findIndex((index) =>
        (kinds[index] !== 'video' || activeVideos < 1) &&
        (kinds[index] !== 'full' || !activeFullStillDecode));
      if (position < 0) {
        if (pending.length === 0 && headersDone === batch.length) return;
        await new Promise<void>((resolve, reject) => {
          const wake = () => {
            waitingWorkers.delete(wake);
            signal.removeEventListener('abort', abort);
            resolve();
          };
          const abort = () => {
            waitingWorkers.delete(wake);
            reject(signal.reason ?? new DOMException('Aborted', 'AbortError'));
          };
          waitingWorkers.add(wake);
          signal.addEventListener('abort', abort, { once: true });
          if (signal.aborted) abort();
        });
        continue;
      }
      const index = pending.splice(position, 1)[0]!;
      const video = kinds[index] === 'video';
      const full = kinds[index] === 'full';
      if (video) activeVideos++;
      if (full) activeFullStillDecode = true;
      let released = false;
      const releaseFull = () => {
        if (!full || released) return;
        released = true;
        activeFullStillDecode = false;
        wakeWorkers();
      };
      try {
        await process(index, full ? releaseFull : undefined);
      } finally {
        if (video) {
          activeVideos--;
          wakeWorkers();
        }
        releaseFull();
      }
    }
  };
  const workerCount = typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined'
    ? stillWorkerLimit()
    : Math.min(2, Math.max(1, typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 1 : 1));
  // Starting decoders early helped the first preview on large selections.
  // For smaller selections, dispatching in pick order avoids waking idle
  // workers on each header read and keeps the first photo ahead of clips.
  const overlapHeaders = batch.length >= 100;
  const classify = async (file: File, index: number) => {
    try {
      if (outcomes[index]) return;
      signal.throwIfAborted();
      if (isVideo(file)) {
        kinds[index] = 'video';
      } else {
        const header = await inspectStillHeader(file);
        headers[index] = header;
        const pixels = header ? header.width * header.height : Infinity;
        const jpeg = file.type === 'image/jpeg' || /\.jpe?g$/iu.test(file.name);
        const scalable = header && jpeg && pixels <= 16_777_216 && file.size <= 16_777_216 &&
          typeof Worker !== 'undefined' && typeof OffscreenCanvas !== 'undefined';
        kinds[index] = pixels <= MAX_PARALLEL_STILL_PIXELS ? 'small' : scalable ? 'scaled' : 'full';
      }
      if (overlapHeaders) pending.push(index);
    } catch (error) {
      if (signal.aborted) throw error;
      outcomes[index] = { asset: null, error: new PhotoDecodeError(file.name, error) };
    } finally {
      headersDone++;
      if (overlapHeaders) wakeWorkers();
    }
  };
  const classified = Promise.all(batch.map(classify));
  if (!overlapHeaders) {
    await classified;
    signal.throwIfAborted();
    for (let index = 0; index < batch.length; index++) {
      if (kinds[index] !== 'skip') pending.push(index);
    }
  }
  await Promise.all([
    classified,
    Promise.all(Array.from({ length: workerCount }, () => worker())),
  ]);
  flushInOrder();
  return result;
}
