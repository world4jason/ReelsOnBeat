import type { Dictionary } from '../../i18n';

/** Laid over the frozen preview while the video is made. */
export function ExportOverlay({ t, percent }: { t: Dictionary; percent: number }) {
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 text-center">
      {/* The invisible widest value reserves the width, so nothing shifts while counting. */}
      <p className="grid font-sans text-[64px] leading-none tabular-nums">
        <span aria-hidden="true" className="invisible col-start-1 row-start-1">
          100%
        </span>
        <span data-testid="percent" className="col-start-1 row-start-1 justify-self-center">
          {percent}%
        </span>
      </p>
      <h1 className="mt-1 font-sans text-[17px] font-bold">{t.exporting}</h1>
      <p className="mt-1.5 text-sm leading-[18px] text-white/80">
        {t.keepOpen}
        <br />
        {t.dontSwitch}
      </p>
    </div>
  );
}

export function ExportBar({ t, percent, onCancel }: { t: Dictionary; percent: number; onCancel: () => void }) {
  return (
    <>
      <button type="button" data-return="cancel-export" onClick={onCancel} className="h-11 rounded-lg px-1.5 text-base font-semibold">
        {t.cancel}
      </button>
      {/* In the make button's place and size. */}
      <div
        role="progressbar"
        aria-label={t.exporting}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="relative grid h-11 flex-1 place-items-center overflow-hidden rounded-lg bg-kit-surface text-[15px] font-semibold text-white"
      >
        <span>{t.making}</span>
        <span
          aria-hidden="true"
          className="absolute inset-0 grid place-items-center bg-kit-blue text-white"
          style={{ clipPath: `inset(0 ${100 - percent}% 0 0)` }}
        >
          {t.making}
        </span>
      </div>
    </>
  );
}
