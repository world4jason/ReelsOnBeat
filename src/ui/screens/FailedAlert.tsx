import type { Dictionary } from '../../i18n';
import AlertDialog, { ALERT_ROW, returnTarget } from '../AlertDialog';
import CopyLinkButton from '../CopyLinkButton';
import type { Failure } from '../editor-state';

export default function FailedAlert({
  t,
  failure,
  onRetry,
  onClose,
}: {
  t: Dictionary;
  failure: Failure;
  onRetry: () => void;
  onClose: () => void;
}) {
  const body = { error: t.failedError, stalled: t.failedStalled, restart: t.failedRestart, quality: t.failedQuality }[failure];
  return (
    // The button that started the video was replaced while it was made. After a retry there is only cancel.
    <AlertDialog title={t.failedTitle} body={body} home={() => returnTarget('make', 'cancel-export')} onCancel={onClose}>
      {failure !== 'quality' && <button type="button" onClick={onRetry} className={`${ALERT_ROW} font-bold text-kit-blue`}>
        {t.retry}
      </button>}
      <CopyLinkButton t={t} className={ALERT_ROW} />
      <button type="button" onClick={onClose} className={ALERT_ROW}>
        {t.close}
      </button>
    </AlertDialog>
  );
}
