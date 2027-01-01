import { useRef } from 'react';
import { FALLBACK_EXPORT_QUALITY, type ExportQuality } from '../../core/export-size';
import type { Dictionary } from '../../i18n';
import { detectInApp } from '../../platform/env';
import AlertDialog, { ALERT_ROW, returnTarget } from '../AlertDialog';
import CopyLinkButton, { DiagnosticActions } from '../CopyLinkButton';
import type { Failure } from '../editor-state';

const nameOf = (quality: ExportQuality) => (quality === 2160 ? '4K' : `${quality}p`);

export default function FailedAlert({
  t,
  failure,
  photoIndex,
  onRetry,
  onClose,
}: {
  t: Dictionary;
  failure: Failure;
  /** Where the item that could not be read is in the grid, or -1. */
  photoIndex: number;
  onRetry: (quality: ExportQuality) => void;
  onClose: () => void;
}) {
  const { kind, quality, code } = failure;
  const viewing = useRef(false);
  const named = kind === 'media' && photoIndex >= 0;
  const lower = quality === 2160 ? 1080 : quality > FALLBACK_EXPORT_QUALITY ? FALLBACK_EXPORT_QUALITY : null;
  const offerLower = lower !== null && (kind === 'unsupported' || kind === 'encoder' || kind === 'media');
  // Another browser reads the same files and the same music.
  const browserMatters = kind !== 'media' && kind !== 'music' && kind !== 'restart';
  const body = {
    unsupported: lower === null ? t.failedUnsupportedLowest : t.failedUnsupported,
    encoder: t.failedEncoder,
    media: named ? t.failedMedia.replace('{n}', String(photoIndex + 1)) : t.failedError,
    music: t.failedMusic,
    stalled: t.failedStalled,
    restart: t.failedRestart,
    unknown: t.failedError,
  }[kind].replace('{quality}', nameOf(quality));
  const suggestBrowser = (kind === 'unsupported' && lower === null) || (browserMatters && detectInApp(navigator.userAgent) !== null);

  function home() {
    const tile = viewing.current && document.querySelector<HTMLElement>(`[data-photo-index="${photoIndex}"] button`);
    if (!tile) return returnTarget('make', 'cancel-export');
    tile.scrollIntoView({ block: 'center' });
    return tile;
  }

  const row = (label: string, primary: boolean, onClick: () => void) => (
    <button type="button" onClick={onClick} className={`${ALERT_ROW}${primary ? ' font-bold text-kit-blue' : ''}`}>{label}</button>
  );
  return (
    // The button that started the video was replaced while it was made. After a retry there is only cancel.
    <AlertDialog title={t.failedTitle} body={suggestBrowser ? `${body} ${t.failedInApp}` : body} home={home} onCancel={onClose}>
      {named && row(t.failedViewMedia, true, () => { viewing.current = true; onClose(); })}
      {offerLower && row(t.failedUseQuality.replace('{quality}', nameOf(lower)), !named, () => onRetry(lower))}
      {kind !== 'unsupported' && row(t.retry, !named && !offerLower, () => onRetry(quality))}
      {browserMatters && <CopyLinkButton t={t} className={ALERT_ROW} />}
      {row(t.close, false, onClose)}
      <div className="min-h-0 overflow-y-auto border-t border-kit-line px-4 pt-2 text-xs leading-4 text-kit-text-2">
        <p data-testid="failure-code" className="select-text">{t.failedCode.replace('{code}', code)}</p>
        <DiagnosticActions t={t} text={[`Error code: ${code}`, failure.diagnostic].join('\n')} />
      </div>
    </AlertDialog>
  );
}
