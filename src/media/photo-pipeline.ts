import { untilAborted } from '../core/abort';
import { DETAIL_HEIGHT, DETAIL_WIDTH, photoDetail } from '../core/photo-detail';
import { MAX_PHOTOS } from '../core/timeline';
import { readClip } from './clip';
import type { Tier } from '../templates/contract';
import type { FocalPoint } from '../templates/contract';

/** Long edge of the two JPEG tiers kept for each photo. */
const LARGE_EDGE = 1600;
const SMALL_EDGE = 480;
const JPEG_QUALITY = 0.9;
/** Long edge of the PNG kept beside them for a photo with transparent parts. */
const CUTOUT_EDGE = 800;
/** Of the pixels, how many must be see-through for the photo to count as a cut-out. */
const CUTOUT_SHARE = 0.02;
// Keep only compressed source files for high-resolution still exports. The WeakMap
// entry disappears with its large-tier Blob, and the originals are never decoded
// or persisted with browser history unless an export asks for one.
const originalStillByLargeTier = new WeakMap<Blob, Blob>();

export type PhotoAsset = {
  id: string;
  name: string;
  width: number;
  height: number;
  large: Blob;
  small: Blob;
  motion?: Blob[];
  /** Source video duration retained for beat-aware template timing. */
  videoSeconds?: number;
  detail?: Uint8Array;
  /** A normalized source point to keep near the centre of cropped placements. */
  framing?: FocalPoint;
  /** The photo with its transparency. Absent for a photo that has none. */
  cutout?: Blob;
};

/** The file a template's tier stands for. A photo without a cut-out answers `C` with its small tier. */
export const blobOfTier = (asset: PhotoAsset, tier: Tier, sample?: number, fullResolution = false): Blob => {
  if (sample !== undefined) return asset.motion![sample]!;
  if (fullResolution && tier !== 'S') return originalStillByLargeTier.get(asset.large) ??
    (tier === 'L' ? asset.large : asset.cutout ?? asset.small);
  return tier === 'L' ? asset.large : tier === 'C' ? (asset.cutout ?? asset.small) : asset.small;
};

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

type Decoded = { source: CanvasImageSource; width: number; height: number; release: () => void };

async function decode(file: Blob): Promise<Decoded> {
  try {
    const bitmap = await createImageBitmap(file);
    return { source: bitmap, width: bitmap.width, height: bitmap.height, release: () => bitmap.close() };
  } catch {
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

export async function toAsset(file: File, background: boolean, signal: AbortSignal): Promise<PhotoAsset> {
  const clip = isVideo(file) ? await readClip(file, background, signal) : undefined;
  const motion = clip?.frames;
  const full = await decode(motion?.[0] ?? file);
  let large: HTMLCanvasElement;
  let clear: HTMLCanvasElement | null = null;
  try {
    large = shrink(full.source, full.width, full.height, LARGE_EDGE);
    if (isCutout(full.source, full.width, full.height)) {
      clear = shrink(full.source, full.width, full.height, CUTOUT_EDGE, null);
    }
  } finally {
    // The full-size decode is the biggest allocation, so it goes first.
    full.release();
  }
  const small = shrink(large, large.width, large.height, SMALL_EDGE);
  try {
    const largeBlob = await encode(large, 'image/jpeg');
    if (!clip) originalStillByLargeTier.set(largeBlob, file);
    return {
      id: crypto.randomUUID(),
      name: file.name,
      motion,
      ...(clip && { videoSeconds: clip.durationSeconds }),
      width: large.width,
      height: large.height,
      detail: compositionOf(small),
      large: largeBlob,
      small: await encode(small, 'image/jpeg'),
      ...(clear && { cutout: await encode(clear, 'image/png') }),
    };
  } finally {
    // iOS counts canvas memory until the canvas is emptied.
    large.width = large.height = small.width = small.height = 0;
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

/**
 * Reads photos one at a time, in the order picked. A file that cannot be read is reported and skipped.
 * Throws the signal's reason on abort.
 */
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
  filesLoop: for (const [index, file] of batch.entries()) {
    signal.throwIfAborted();
    let asset: PhotoAsset | null = null;
    try {
      if (distinct) {
        const matches = seen.get(file.size) ?? [];
        for (const other of matches) {
          if (await identicalFiles(file, other, signal)) {
            result.duplicates++;
            onProgress?.(index + 1, batch.length, null);
            continue filesLoop;
          }
        }
        matches.push(file);
        seen.set(file.size, matches);
      }
      // A decode may never settle, so cancel does not wait for it.
      asset = await untilAborted(toAsset(file, existingCount + index === result.failed.length + result.duplicates, signal), signal);
    } catch (error) {
      result.failed.push(new PhotoDecodeError(file.name, error));
    }
    signal.throwIfAborted();
    onProgress?.(index + 1, batch.length, asset);
  }
  return result;
}
