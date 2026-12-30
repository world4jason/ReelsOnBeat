import { useEffect, useState } from 'react';
import type { Dictionary } from '../i18n';
import { detectInApp, type InApp, lineExternalUrl } from '../platform/env';
import CopyLinkButton from './CopyLinkButton';
import Icon from './Icon';

/** The names people know the apps by; two of them differ between the scripts. */
const appName = (app: InApp, t: Dictionary) =>
  ({
    threads: 'Threads',
    instagram: 'Instagram',
    facebook: 'Facebook',
    line: 'LINE',
    wechat: t.appWechat,
    xiaohongshu: t.appXiaohongshu,
    tiktok: 'TikTok',
  })[app];

/** Inside another app's browser the video may not save, so say how to leave. The flow stays usable. */
export default function InAppBanner({
  t,
  canStay = true,
  showCopy = true,
  note,
}: {
  t: Dictionary;
  canStay?: boolean;
  /** The unsupported browser page already has a full-width copy action. */
  showCopy?: boolean;
  /** What else leaving would mean on this screen. */
  note?: string;
}) {
  const [found, setFound] = useState<{ app: InApp; href: string } | null>(null);
  useEffect(() => {
    const app = detectInApp(navigator.userAgent);
    if (app) setFound({ app, href: location.href });
  }, []);
  if (!found) return null;

  const button = 'kit-button px-3 text-sm';
  return (
    <aside data-testid="in-app-banner" className="mx-4 my-3 shrink-0 rounded-xl border border-kit-line bg-kit-surface-2 p-4 text-kit-text">
      <p className="flex items-center gap-2 text-[15px] font-bold">
        <Icon name="info" className="size-5" />
        {t.inAppTitle.replace('{app}', appName(found.app, t))}
      </p>
      {/* UNVERIFIED: each app's real menu wording needs a check on a phone, so the steps stay neutral. */}
      <p className="pt-1.5 text-sm leading-relaxed text-kit-text-2">{t.inAppSteps}</p>
      {note && <p className="pt-1.5 text-sm leading-relaxed font-semibold">{note}</p>}
      <div className="flex flex-wrap items-center gap-2 pt-3 empty:hidden">
        {found.app === 'line' && (
          <a href={lineExternalUrl(found.href)} className={`${button} kit-primary`}>
            {t.inAppOpenExternal}
          </a>
        )}
        {showCopy && <CopyLinkButton t={t} className={`${button} kit-secondary`} />}
        {canStay && (
          <button type="button" className={`${button} text-kit-blue hover:bg-kit-surface`} onClick={() => setFound(null)}>
            {t.inAppStay}
          </button>
        )}
      </div>
    </aside>
  );
}
