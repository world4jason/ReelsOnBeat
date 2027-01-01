import type { ExportQuality } from '../../core/export-size';
import { AssetError } from '../../media/bitmap-cache';
import { EncoderError } from '../../media/exporter';
import { diagnosticText } from './diagnostic-text';
import type { Failure } from '../../ui/editor-state';

const codeOf = (quality: ExportQuality, stage: string, frame?: number) =>
  [quality === 2160 ? '4K' : `${quality}P`, stage.toUpperCase(), ...(frame === undefined ? [] : [frame])].join('-');

/** The browser refused this resolution before the first frame. */
export const unsupportedFailure = (quality: ExportQuality): Failure => {
  const error = new Error('No supported AVC profile');
  return {
    kind: 'unsupported',
    quality,
    code: codeOf(quality, 'check'),
    diagnostic: diagnosticText({ quality, progress: 0, stage: 'check', codecSupport: 'unsupported', error }),
  };
};

export function describeFailure(
  error: unknown,
  quality: ExportQuality,
  wasHidden: boolean,
  progress: number,
  assetNumber?: number,
): Failure {
  const encoder = error instanceof EncoderError ? error : null;
  const cause = encoder?.cause;
  const asset = cause instanceof AssetError ? cause : error instanceof AssetError ? error : null;
  const stage = encoder?.stage ?? (asset ? 'asset' : 'unknown');
  const frame = encoder?.frame;
  const codecSupport = stage === 'asset' || stage === 'frame' || stage === 'finalize' || stage === 'music' || progress > 0
    ? 'supported' : 'unknown';
  const base = {
    quality,
    code: codeOf(quality, stage, frame),
    diagnostic: diagnosticText({ quality, progress, stage, ...(assetNumber !== undefined && { assetNumber }), codecSupport, error, frame }),
  };
  if (!encoder) return { kind: asset ? 'media' : 'unknown', ...base, ...(asset && { photoId: asset.photoId }) };
  if (encoder.stage === 'music') return { ...base, kind: 'music' };
  if (asset) return { ...base, kind: 'media', photoId: asset.photoId };
  // A phone may stop the encoder of a page that is not on screen.
  if (wasHidden) return { ...base, kind: 'restart' };
  return { ...base, kind: encoder.stalled ? 'stalled' : encoder.stage === 'asset' ? 'unknown' : 'encoder' };
}
