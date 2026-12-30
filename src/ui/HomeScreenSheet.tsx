import { useEffect, useRef, useState } from 'react';
import { BRAND } from '../config/brand';
import { STORAGE_NS } from '../config/storage';
import type { Dictionary } from '../i18n';
import { isIosSafari, isStandalone } from '../platform/env';
import Icon from './Icon';

const MADE = `${STORAGE_NS}.madeVideo`;
const DISMISSED = `${STORAGE_NS}.homeScreenSheetDismissed`;

// Storage can be refused, in private browsing for one. The sheet is a hint, so it then stays away.
function read(key: string) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string) {
  try {
    localStorage.setItem(key, '1');
  } catch {}
}

/**
 * Safari clears a site's data after 7 days without a visit unless it is on the Home Screen. Shown on the home
 * page once a video has been made in this browser, until it is dismissed.
 */
export default function HomeScreenSheet({ t, phase }: { t: Dictionary; phase: string }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (phase === 'done') write(MADE);
    setOpen(phase === 'home' && !!read(MADE) && !read(DISMISSED) && isIosSafari() && !isStandalone());
  }, [phase]);
  if (!open) return null;

  const dismiss = () => {
    write(DISMISSED);
    setOpen(false);
  };
  return <HomeScreenDialog t={t} onDismiss={dismiss} />;
}

/** How to add the site to the Home Screen. Open for as long as it is mounted. */
export function HomeScreenDialog({ t, onDismiss }: { t: Dictionary; onDismiss: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  const tile = 'grid size-11 shrink-0 place-items-center rounded-xl';
  const icon = `${tile} bg-kit-surface-2`;
  // UNVERIFIED: where Safari puts Share, and its menu wording, differ between iOS versions.
  const steps = [
    [t.homeSheetStepShare, <span key="share" className={icon}><Icon name="share" /></span>],
    [t.homeSheetStepAdd, <span key="add" className={icon}><Icon name="plus" /></span>],
    // oxlint-disable-next-line nextjs/no-img-element -- static export: there is no image optimiser to serve next/image
    [t.homeSheetStepOpen, <img key="open" src="/icons/icon-192.png" alt={BRAND} className={tile} />],
  ] as const;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="home-sheet-title"
      // Escape closes a dialog without a click.
      onClose={onDismiss}
      className="enter-sheet mx-auto mt-auto mb-0 w-full max-w-md rounded-t-2xl bg-kit-surface px-4 pt-5 pb-[max(16px,env(safe-area-inset-bottom))] text-kit-text backdrop:bg-black/60"
    >
      <h2 id="home-sheet-title" className="text-center text-lg font-semibold text-balance">
        {t.homeSheetTitle}
      </h2>
      <p className="pt-2 text-center text-sm leading-5 text-kit-text-2">{t.homeSheetBody}</p>
      <ol className="py-3">
        {steps.map(([label, art], i) => (
          <li key={label} className="flex items-center gap-3 py-2">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-kit-surface-2 text-sm font-semibold text-kit-text">
              {i + 1}
            </span>
            <span className="flex-1 text-[15px]">{label}</span>
            <span aria-hidden="true">{art}</span>
          </li>
        ))}
      </ol>
      <button type="button" onClick={onDismiss} className="kit-button kit-primary w-full">
        {t.homeSheetDismiss}
      </button>
    </dialog>
  );
}
