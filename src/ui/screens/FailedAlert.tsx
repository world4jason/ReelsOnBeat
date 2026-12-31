import { FALLBACK_EXPORT_QUALITY, type ExportQuality } from '../../core/export-size';
import type { Dictionary } from '../../i18n';
import AlertDialog, { ALERT_ROW, returnTarget } from '../AlertDialog';
import CopyLinkButton from '../CopyLinkButton';
import type { Failure } from '../editor-state';

export default function FailedAlert({
  t,
  failure,
  lastQuality,
  onRetry,
  onClose,
}: {
  t: Dictionary;
  failure: Failure;
  lastQuality: ExportQuality;
  onRetry: (quality: ExportQuality) => void;
  onClose: () => void;
}) {
  const retryQuality = failure === 'quality' ? (lastQuality === 2160 ? 1080 : FALLBACK_EXPORT_QUALITY) : lastQuality;
  const body = { error: t.failedError, stalled: t.failedStalled, restart: t.failedRestart, quality: t.failedQuality }[failure];
  return (
    // The button that started the video was replaced while it was made. After a retry there is only cancel.
    <AlertDialog title={t.failedTitle} body={body} home={() => returnTarget('make', 'cancel-export')} onCancel={onClose}>
      <button type="button" onClick={() => onRetry(retryQuality)} className={`${ALERT_ROW} font-bold text-kit-blue`}>
        {t.retry}{failure === 'quality' && ` · ${retryQuality}p`}
      </button>
      <CopyLinkButton t={t} className={ALERT_ROW} />
      <button type="button" onClick={onClose} className={ALERT_ROW}>
        {t.close}
      </button>
    </AlertDialog>
  );
}
