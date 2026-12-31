import { useEffect, useState } from 'react';
import { exportQualityEstimate, exportVideoBitrate, type ExportQuality } from '../../core/export-size';
import type { Dictionary } from '../../i18n';
import { probeExport } from '../../media/exporter';
import css from './ExportQualityEstimate.module.css';

function bitrateLabel(bitsPerSecond: number) {
  return `${(bitsPerSecond / 1_000_000).toFixed(1)} Mbps`;
}

function sizeLabel(bytes: number) {
  return bytes >= 1_000_000_000
    ? `${(bytes / 1_000_000_000).toFixed(2)} GB`
    : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export default function ExportQualityEstimate({
  t,
  stage,
  quality,
  durationSeconds,
  has4KSource,
}: {
  t: Dictionary;
  stage: { width: number; height: number };
  quality: ExportQuality;
  durationSeconds: number;
  has4KSource: boolean;
}) {
  const [support, setSupport] = useState<{ targetSupported: boolean; maxSupportedBitrate: number } | null>(null);

  useEffect(() => {
    let live = true;
    setSupport(null);
    void probeExport(quality, stage).then((probe) => {
      if (!live) return;
      setSupport({
        targetSupported: probe.ok && probe.targetSupported,
        maxSupportedBitrate: probe.maxSupportedBitrate,
      });
    });
    return () => { live = false; };
  }, [quality, stage.width, stage.height]);

  const target = exportVideoBitrate(quality);
  const estimate = exportQualityEstimate(
    stage,
    quality,
    durationSeconds,
    support ? support.maxSupportedBitrate : target,
  );
  const qualityName = quality === 2160 ? '4K' : `${quality}p`;
  const hasWarning = support !== null && (!support.targetSupported || !estimate.canMeetTarget);
  const unavailable = support !== null && support.maxSupportedBitrate === 0;

  return (
    <div className="max-w-[260px] text-[11px] leading-4 text-kit-text-2" aria-live="polite">
      {unavailable
        ? <p role="status" className={css.warning}>{t.exportEstimateUnavailable}</p>
        : <p>{t.exportEstimate.replace('{bitrate}', bitrateLabel(estimate.estimatedBitrate)).replace('{size}', sizeLabel(estimate.estimatedBytes))}</p>}
      {hasWarning && <p role="status" className={css.warning}>{t.exportEstimateUnsupported}</p>}
      {has4KSource && quality < 2160 && <p role="status" className={css.warning}>
        {t.sourceDownscale.replace('{quality}', qualityName)}
      </p>}
    </div>
  );
}

export { bitrateLabel, sizeLabel };
