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

/** Typical VBR output range for real photo/video mixes at each quality tier. */
export const EXPORT_VIDEO_BITRATE_RANGE: Record<ExportQuality, { min: number; max: number }> = {
  720: { min: 4_200_000, max: 7_800_000 },
  1080: { min: 9_000_000, max: 16_000_000 },
  2160: { min: 26_000_000, max: 45_000_000 },
};

/** Maximum average bitrate of the complete 1080p file, including audio. */
export const EXPORT_1080_AVERAGE_BITRATE_LIMIT = 16_000_000;
export const EXPORT_AUDIO_ESTIMATED_BITRATE = 160_000;

export function exportVideoBitrate(quality: ExportQuality) {
  return EXPORT_VIDEO_BITRATE_TARGET[quality];
}

export type ExportQualityEstimate = {
  targetBitrate: number;
  estimatedBitrate: number;
  estimatedVideoBitrate: number;
  estimatedBytes: number;
  estimatedMinBytes: number;
  estimatedMaxBytes: number;
  canMeetTarget: boolean;
  warning: 'bitrate-limited' | null;
};

/** Estimate file size range from the VBR target and the encoder's supported bitrate ceiling. */
export function exportQualityEstimate(
  stage: { width: number; height: number },
  quality: ExportQuality,
  durationSec: number,
  maxSupportedBitrate = exportVideoBitrate(quality),
  withAudio = true,
  hasVideo = false,
): ExportQualityEstimate {
  // Validate the dimensions here so callers cannot accidentally estimate for an unusable frame size.
  exportDimensions(stage, quality);
  const targetBitrate = exportVideoBitrate(quality);
  const range = EXPORT_VIDEO_BITRATE_RANGE[quality];
  // A measured 63-second 1080p photo edit was about 31 MB. Keep that common case
  // in the range while retaining the encoder's wider range for edits with video.
  const estimateRange = quality === 1080 && !hasVideo ? { min: 3_500_000, max: 8_000_000 } : range;
  const supportedBitrate = Math.max(0, Number.isFinite(maxSupportedBitrate) ? maxSupportedBitrate : 0);
  const audioBitrate = withAudio ? EXPORT_AUDIO_ESTIMATED_BITRATE : 0;
  const estimatedVideoBitrate = Math.min(targetBitrate, supportedBitrate, (estimateRange.min + estimateRange.max) / 2);
  const estimatedBitrate = supportedBitrate > 0 ? estimatedVideoBitrate + audioBitrate : 0;
  const minVideoBitrate = supportedBitrate > 0
    ? (supportedBitrate >= targetBitrate ? estimateRange.min : Math.min(estimateRange.min, Math.round(supportedBitrate * 0.75)))
    : 0;
  const maxVideoBitrate = supportedBitrate > 0
    ? (supportedBitrate >= targetBitrate ? estimateRange.max : Math.min(estimateRange.max, supportedBitrate))
    : 0;
  const minTotalBitrate = supportedBitrate > 0 ? minVideoBitrate + audioBitrate : 0;
  const maxTotalBitrate = supportedBitrate > 0 ? Math.max(minVideoBitrate, maxVideoBitrate) + audioBitrate : 0;
  const safeDuration = Math.max(0, Number.isFinite(durationSec) ? durationSec : 0);
  return {
    targetBitrate,
    estimatedBitrate,
    estimatedVideoBitrate,
    estimatedBytes: Math.round(estimatedBitrate * safeDuration / 8),
    estimatedMinBytes: Math.round(minTotalBitrate * safeDuration / 8),
    estimatedMaxBytes: Math.round(maxTotalBitrate * safeDuration / 8),
    canMeetTarget: supportedBitrate >= targetBitrate,
    warning: supportedBitrate >= targetBitrate ? null : 'bitrate-limited',
  };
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
