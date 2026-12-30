import type { Dictionary } from '../../i18n';
import type { UnsupportedReason } from '../../media/exporter';
import CopyLinkButton from '../CopyLinkButton';
import InAppBanner from '../InAppBanner';
import Icon from '../Icon';

const BUTTON = 'kit-button kit-primary w-full';

/** In place of the whole page: this browser cannot make the video, or the page did not load all of itself. */
export default function UnsupportedScreen({ t, reason }: { t: Dictionary; reason: UnsupportedReason }) {
  const loadFailed = reason === 'load-failed';
  return (
    <div className="enter-screen mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4 py-8">
      {/* The banner brings its own side margin. There is nothing to "continue here" with. */}
      <div className="-mx-4 empty:hidden">
        <InAppBanner t={t} canStay={false} showCopy={loadFailed} />
      </div>
      <Icon name="info" className="mx-auto size-12 stroke-[1.5]" />
      <h1 className="text-center text-[22px] leading-tight font-bold text-balance">
        {loadFailed ? t.loadFailedTitle : t.unsupportedTitle}
      </h1>
      {loadFailed ? (
        <button type="button" onClick={() => location.reload()} className={BUTTON}>
          {t.reload}
        </button>
      ) : (
        <>
          <p className="text-center text-sm text-kit-text-2">{t.unsupportedBody}</p>
          <ul className="rounded-xl bg-kit-surface-2 px-4 text-sm">
            {[t.supportedIos, t.supportedAndroid, t.supportedDesktop].map((browser) => (
              <li key={browser} className="border-b border-kit-line py-3 last:border-b-0">
                {browser}
              </li>
            ))}
          </ul>
          <CopyLinkButton t={t} className={BUTTON} />
        </>
      )}
    </div>
  );
}
