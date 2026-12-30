import { useEffect, useState } from 'react';
import { MAX_PHOTOS } from '../../core/timeline';
import type { Dictionary } from '../../i18n';
import type { Photo } from '../editor-state';
import PhotoNumber from '../PhotoNumber';
import Icon from '../Icon';

/** `done` and `total` count this video's photos, the ones already there included. */
export default function PreparingScreen({
  t,
  photos,
  done,
  total,
  onCancel,
}: {
  t: Dictionary;
  photos: readonly Photo[];
  done: number;
  total: number;
  onCancel: () => void;
}) {
  const [stalledAt, setStalledAt] = useState<number | null>(null);
  const stalled = done < total && stalledAt === done;
  useEffect(() => {
    if (!total || done >= total) return;
    const timeout = window.setTimeout(() => setStalledAt(done), 20_000);
    return () => window.clearTimeout(timeout);
  }, [done, total]);

  return (
    <div className="enter-screen mx-auto min-h-dvh max-w-md pb-8">
      <div className="relative flex h-12 items-center justify-center px-2">
        <button type="button" onClick={onCancel} className="absolute left-2 h-11 min-w-11 rounded-lg px-2 text-[15px] hover:bg-kit-surface">
          {t.cancel}
        </button>
        <p className="text-base font-semibold">{t.preparingTitle}</p>
      </div>
      <div data-testid="prepare-bar" className="h-0.5 bg-kit-line">
        <div className="h-full bg-kit-blue motion-safe:transition-[width]" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
      <div className="flex items-baseline justify-between px-4 py-4">
        <h1 className="text-lg font-semibold">{t.preparingHeading}</h1>
        {/* The invisible widest value reserves the width, so nothing shifts while counting. */}
        <p className="grid text-sm text-kit-text-2 tabular-nums">
          <span aria-hidden="true" className="invisible col-start-1 row-start-1">
            {MAX_PHOTOS} / {MAX_PHOTOS}
          </span>
          <span data-testid="prepare-count" className="col-start-1 row-start-1 justify-self-end">
            {done} / {total}
          </span>
        </p>
      </div>
      <ol className="grid grid-cols-4 gap-0.5">
        {Array.from({ length: total }, (_, i) => {
          const photo = photos[i];
          return (
            <li key={photo?.id ?? i} className="relative aspect-square bg-kit-surface">
              {photo && (
                <>
                  {/* oxlint-disable-next-line nextjs/no-img-element -- the photo is a local blob URL, which next/image cannot optimise */}
                  <img src={photo.thumb} alt="" className="size-full object-cover" />
                  <PhotoNumber number={i + 1} />
                </>
              )}
            </li>
          );
        })}
      </ol>
      <p className="flex items-center justify-center gap-1.5 px-4 pt-6 text-center text-[13px] text-balance text-kit-text-2">
        <Icon name="lock" className="size-4" />
        {t.preparingPrivacy}
      </p>
      <p className="px-4 pt-2 text-center text-[13px] text-balance text-kit-text-2">{t.preparingHint}</p>
      {stalled && <output className="px-4 pt-2 text-center text-[13px] text-balance text-kit-text-2">{t.preparingStalled}</output>}
    </div>
  );
}
