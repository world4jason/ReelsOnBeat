/** Export resolution is the long edge of the video frame. */
export type ExportQuality = 720 | 1080 | 2160;
export const DEFAULT_EXPORT_QUALITY: ExportQuality = 1080;
export const FALLBACK_EXPORT_QUALITY: ExportQuality = 720;

/** Legacy portrait dimensions used by labels and the color-range probe. */
export const EXPORT_SIZE = { width: 720, height: 1280 } as const;

export function exportDimensions(stage: { width: number; height: number }, quality: ExportQuality = DEFAULT_EXPORT_QUALITY) {
  const even = (value: number) => Math.round(value / 2) * 2;
  const landscape = stage.width > stage.height;
  return landscape
    ? { width: even(quality * 16 / 9), height: quality }
    : { width: quality, height: even(quality * 16 / 9) };
}
