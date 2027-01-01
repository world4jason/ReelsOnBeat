'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Dictionary } from '../i18n';
import { detectInApp, type InApp, lineExternalUrl } from '../platform/env';
import CopyLinkButton from './CopyLinkButton';
import css from './in-app-banner.module.css';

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

const DISMISSED = 'reelsonbeat.in-app-browser-prompt.v1';
function wasDismissed() {
  try { return sessionStorage.getItem(DISMISSED) === '1'; } catch { return false; }
}
function rememberDismissal() {
  try { sessionStorage.setItem(DISMISSED, '1'); } catch {}
}

/** The in-app browser may not save video reliably, so offer browser steps before the work begins. */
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
  const [found, setFound] = useState<{ app: InApp; href: string; browser: string } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (canStay && wasDismissed()) return;
    const app = detectInApp(navigator.userAgent);
    if (app) setFound({ app, href: location.href, browser: /iPhone|iPad|iPod/.test(navigator.userAgent) ? 'Safari' : 'Chrome' });
  }, [canStay]);
  useEffect(() => {
    const element = dialog.current;
    if (found && element && !element.open) element.showModal();
  }, [found]);

  if (!found || typeof document === 'undefined') return null;
  const close = () => {
    rememberDismissal();
    setFound(null);
  };
  const button = 'kit-button w-full px-4 text-sm';
  const panel = (
    <div data-testid="in-app-banner" className={canStay ? css.panel : 'mx-4 my-3 rounded-xl border border-kit-line bg-kit-surface-2 p-4'}>
      {canStay && <p className={css.eyebrow}>ReelsOnBeat</p>}
      <h2 id="in-app-browser-title" className={canStay ? css.title : 'text-base font-bold'}>
        {t.inAppTitle.replace('{app}', appName(found.app, t))}
      </h2>
      <p className={css.body}>{t.inAppSteps}</p>
      {canStay && (
        <div className={css.diagram} aria-hidden="true">
          <span>{appName(found.app, t)} <b>⋯</b></span>
          <span>→</span>
          <span>{t.inAppOpenExternal} ↗</span>
          <span>→</span>
          <span>{found.browser}</span>
        </div>
      )}
      {canStay && !note && found.app === 'instagram' && (
        <p className={css.note}>{t.instagramDraftHint.replaceAll('{browser}', found.browser)}</p>
      )}
      {note && <p className={css.note}>{note}</p>}
      <div className={css.actions}>
        {found.app === 'line' && (
          <a href={lineExternalUrl(found.href)} className={button + ' kit-primary'}>
            {t.inAppOpenExternal}
          </a>
        )}
        {showCopy && <CopyLinkButton t={t} className={button + (found.app === 'line' ? ' kit-secondary' : ' kit-primary')} />}
        {canStay && (
          <button type="button" data-testid="in-app-continue" className={button + ' ' + css.stay} onClick={close}>
            {t.inAppStay}
          </button>
        )}
      </div>
    </div>
  );
  if (!canStay) return panel;
  return createPortal(
    <dialog
      ref={dialog}
      data-testid="in-app-browser-dialog"
      aria-labelledby="in-app-browser-title"
      onCancel={close}
      onClose={() => setFound(null)}
      className={css.dialog}
    >
      {panel}
    </dialog>,
    document.body,
  );
}
