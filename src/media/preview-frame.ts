import type { WrappedCanvas } from 'mediabunny';

// Replacing the weak map drops the preceding import, even for the same File.
let firstFrames = new WeakMap<Blob, WrappedCanvas>();

export function cacheFirstPreviewFrame(source: Blob, frame: WrappedCanvas) {
  firstFrames = new WeakMap([[source, frame]]);
}

/** Transfer the cached canvas to its preview reader; exports never call this. */
export function takeFirstPreviewFrame(source: Blob): WrappedCanvas | undefined {
  const frame = firstFrames.get(source);
  if (!frame) return undefined;
  firstFrames.delete(source);
  return frame;
}

/** Match the preview reader's oriented canvas size so cached frames need no rescaling. */
export function previewCanvasSize(width: number, height: number) {
  const shortEdge = width < height ? 540 : 480;
  const scale = Math.min(
    1,
    shortEdge / Math.min(width, height),
    3840 / Math.max(width, height),
    Math.sqrt((3840 * 2160) / (width * height)),
  );
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
