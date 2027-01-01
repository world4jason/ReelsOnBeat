import { useEffect, useState } from 'react';
import { exportQualityEstimate, exportVideoBitrate, type ExportQuality } from '../../core/export-size';
import type { Dictionary, Locale } from '../../i18n';
import { probeExport } from '../../media/exporter';
import css from './ExportQualityEstimate.module.css';

const rangeNoteByLocale: Record<Locale, string> = {
  'zh-Hant': '實際大小依影片內容而異',
  'zh-Hans': '实际大小依视频内容而异',
  en: 'Actual size varies by video content',
  ja: '実際の容量は映像の内容により前後します',
};

function bitrateLabel(bitsPerSecond: number) {
  return `${(bitsPerSecond / 1_000_000).toFixed(1)} Mbps`;
}

function sizeLabel(bytes: number) {
  return bytes >= 1_000_000_000
    ? `${(bytes / 1_000_000_000).toFixed(2)} GB`
    : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

function sizeRangeLabel(minBytes: number, maxBytes: number) {
  if (minBytes <= 0 || maxBytes <= minBytes) return sizeLabel(maxBytes);
  if (minBytes >= 1_000_000_000) {
    return `${(minBytes / 1_000_000_000).toFixed(2)}–${(maxBytes / 1_000_000_000).toFixed(2)} GB`;
  }
  if (maxBytes >= 1_000_000_000) {
    return `${Math.round(minBytes / 1_000_000)} MB–${(maxBytes / 1_000_000_000).toFixed(2)} GB`;
  }
  if (maxBytes < 10_000_000) {
    return `${(minBytes / 1_000_000).toFixed(1)}–${(maxBytes / 1_000_000).toFixed(1)} MB`;
  }
  return `${Math.round(minBytes / 1_000_000)}–${Math.round(maxBytes / 1_000_000)} MB`;
}

export default function ExportQualityEstimate({
  locale,
  t,
  stage,
  quality,
  durationSeconds,
  withAudio,
  has4KSource,
}: {
  locale: Locale;
  t: Dictionary;
  stage: { width: number; height: number };
  quality: ExportQuality;
  durationSeconds: number;
  withAudio: boolean;
  has4KSource: boolean;
}) {
  const [support, setSupport] = useState<{ targetSupported: boolean; maxSupportedBitrate: number } | null>(null);
  const stageWidth = stage.width;
  const stageHeight = stage.height;

  useEffect(() => {
    let live = true;
    setSupport(null);
    void probeExport(quality, { width: stageWidth, height: stageHeight }).then((probe) => {
      if (!live) return;
      setSupport({
        targetSupported: probe.ok && probe.targetSupported,
        maxSupportedBitrate: probe.maxSupportedBitrate,
      });
    });
    return () => { live = false; };
  }, [quality, stageWidth, stageHeight]);

  const target = exportVideoBitrate(quality);
  const estimate = exportQualityEstimate(
    stage,
    quality,
    durationSeconds,
    support ? support.maxSupportedBitrate : target,
    withAudio,
  );
  const qualityName = quality === 2160 ? '4K' : `${quality}p`;
  const hasWarning = support !== null && support.maxSupportedBitrate > 0 && (!support.targetSupported || !estimate.canMeetTarget);
  const unavailable = support !== null && support.maxSupportedBitrate === 0;

  return (
    <div className="max-w-[260px] text-[11px] leading-4 text-kit-text-2" aria-live="polite">
      {unavailable
        ? <output className={css.warning}>{t.exportEstimateUnavailable}</output>
        : (
          <>
            <p>{t.exportEstimate.replace('{bitrate}', bitrateLabel(estimate.estimatedBitrate)).replace('{size}', sizeRangeLabel(estimate.estimatedMinBytes, estimate.estimatedMaxBytes))}</p>
            <p className="opacity-80">{rangeNoteByLocale[locale]}</p>
          </>
        )}
      {hasWarning && <output className={css.warning}>{t.exportEstimateUnsupported}</output>}
      {has4KSource && quality < 2160 && <output className={css.warning}>
        {t.sourceDownscale.replace('{quality}', qualityName)}
      </output>}
    </div>
  );
}

export { bitrateLabel, sizeLabel, sizeRangeLabel };
