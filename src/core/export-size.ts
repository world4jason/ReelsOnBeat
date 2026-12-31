/** Export resolution is the short edge of the video frame. */
export type ExportQuality = 720 | 1080 | 2160;
export const DEFAULT_EXPORT_QUALITY: ExportQuality = 1080;
export const FALLBACK_EXPORT_QUALITY: ExportQuality = 720;

/** Target video bitrates. These are VBR targets, not instantaneous peak limits. */
export const EXPORT_VIDEO_BITRATE_TARGET: Record<ExportQuality, number> = {
  720: 6_000_000,
  1080: 12_000_000,
  2160: 35_000_000,
};

/** Maximum average encoded video payload bitrate accepted for 1080p exports. */
export const EXPORT_1080_AVERAGE_BITRATE_LIMIT = 18_000_000;

export function exportVideoBitrate(quality: ExportQuality) {
  return EXPORT_VIDEO_BITRATE_TARGET[quality];
}

/** Legacy portrait dimensions used by labels and the color-range probe. */
export const EXPORT_SIZE = { width: 720, height: 1280 } as const;

export function exportDimensions(stage: { width: number; height: number }, quality: ExportQuality = DEFAULT_EXPORT_QUALITY) {
  const even = (value: number) => Math.round(value / 2) * 2;
  const landscape = stage.width > stage.height;
  return landscape
    ? { width: even(quality * 16 / 9), height: quality }
    : { width: quality, height: even(quality * 16 / 9) };
}
