import { useState } from 'react';
import { formatDurationClock } from '../../core/duration';
import { YEAR } from '../../config/brand';
import { SheetHeader } from './EditorSheet';
import { type Dictionary, type Locale } from '../../i18n';
import { type Adjustment, controls, preset, reshuffle, SPEED, timelineSpeed } from '../../templates/adjustments';
import type { TemplateId } from '../../templates/contract';
import Icon from '../Icon';
import { templateName } from '../template-names';
import css from './editor.module.css';

type Mode = 'speed' | 'tune';
export type Panel = { mode: Mode; value: Adjustment };

function Choices({ label, values, selected, onChange }: {
  label: string; values: readonly string[]; selected: number; onChange: (i: number) => void;
}) {
  return (
    <fieldset aria-label={label} className={css.choices}>
      {values.map((text, i) => (
        <button key={text} type="button" aria-pressed={selected === i} onClick={() => onChange(i)}>
          {selected === i && values.length <= 3 && <Icon name="check" className="size-4" />}
          {text}
        </button>
      ))}
    </fieldset>
  );
}

function Slider({ label, display, value, limits, onChange }: {
  label: string; display: string; value: number; limits: { min: number; max: number; step?: number }; onChange: (n: number) => void;
}) {
  const { min, max, step = 1 } = limits;
  return (
    <label className={css.slider}>
      <span>{label}<output>{display}</output></span>
      <input type="range" aria-label={label} aria-valuetext={display} min={min} max={max} step={step} value={value}
        style={{ '--played': (100 * (value - min)) / (max - min) + '%' } as React.CSSProperties}
        onChange={event => onChange(event.currentTarget.valueAsNumber)} />
    </label>
  );
}

function YearField({ label, year, onChange }: { label: string; year: number; onChange: (n: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <label className="flex min-h-11 flex-1 items-center justify-between gap-1 text-xs">
      {label}
      <input type="text" inputMode="numeric" maxLength={4} className="w-16 rounded-lg bg-kit-surface-2 py-2 text-center text-base"
        value={draft ?? String(year)} onBlur={() => setDraft(null)}
        onChange={event => {
          const text = event.target.value;
          setDraft(text);
          if (/^[1-9]\d{3}$/.test(text)) onChange(Number(text));
        }} />
    </label>
  );
}

const speeds = [75, 90, 100, 125, 150, 200];
const styles = ['soft', 'original', 'dynamic'] as const;

export default function AdjustmentSheet({ ref, t, locale, id, panel, seconds, onChange, onClose, hasCues }: {
  hasCues?: boolean;
  ref: React.Ref<HTMLElement>; t: Dictionary; locale: Locale; id: TemplateId; panel: Panel; seconds: number;
  onChange: (next: Adjustment) => void; onClose: (save: boolean) => void;
}) {
  const { mode, value } = panel;
  const spec = controls[id]!;
  const timeline = id === 'timeline';
  const rates = timeline ? [75, 100, 125, 150, 175, 200] : speeds;
  const title = mode === 'speed' ? t.speed : templateName(locale, t, id);
  const amount = t[(id + 'Amount') as keyof Dictionary];
  const choice = t[(id + 'Choice') as keyof Dictionary];
  const options = t[(id + 'Options') as keyof Dictionary].split('|');
  const selected = styles.findIndex(style => {
    const { amount, option, speed } = preset(id, style);
    return amount === value.amount && option === value.option && speed === value.speed;
  });
  const speed = (n: number) => onChange({ ...value, speed: n, lengthMode: undefined });

  return (
    <section ref={ref} className={css.sheet} aria-label={title}>
      <SheetHeader t={t} title={title} onCancel={() => onClose(false)} onDone={() => onClose(true)} />
      {mode === 'tune' && (
        <Choices label={t.style} selected={selected} values={styles.map(s => t[s])}
          onChange={i => onChange({ ...value, ...preset(id, styles[i]), lengthMode: undefined, shuffle: value.shuffle })} />
      )}
      {timeline && <Slider label={t.speed} display={value.speed / 100 + '× · ' + t.durationLabel.replace('{n}', formatDurationClock(seconds))}
        value={value.speed} limits={timeline ? timelineSpeed : SPEED} onChange={speed} />}
      {mode === 'speed' ? (
        <Choices label={t.speed} values={rates.map(n => n / 100 + '×')} selected={rates.indexOf(value.speed)}
          onChange={i => speed(rates[i]!)} />
      ) : (
        <>
          <Slider label={amount} display={value.amount + (id === 'mosaic' ? ' px' : '%')} value={value.amount}
            limits={spec} onChange={amount => onChange({ ...value, amount })} />
          <strong>{choice}</strong>
          <Choices label={choice} values={options} selected={value.option} onChange={option => onChange({ ...value, option })} />
          {timeline && (
            <>
              <div className="flex gap-3">
                {(['countdown', 'celebration'] as const).map(key => (
                  <label key={key} className="flex min-h-11 flex-1 items-center gap-2 text-sm">
                    <input type="checkbox" className="size-4 shrink-0 accent-kit-blue" checked={value[key] !== false}
                      onChange={event => onChange({ ...value, [key]: event.target.checked })} />
                    {hasCues ? t[key] : key === 'countdown' ? t.countdownVisual : t.confettiVisual}
                  </label>
                ))}
              </div>
              <div className="flex gap-3">
                {(['startYear', 'endYear'] as const).map(key => (
                  <YearField key={key} label={t[key]} year={value[key] ?? (key === 'startYear' ? YEAR : YEAR + 1)}
                    onChange={year => onChange({ ...value, [key]: year })} />
                ))}
              </div>
              <a className="block py-2 text-center text-xs text-kit-text-2 underline" href="https://www.threads.com/@ahhbin.thedp/post/DhacdjZiFsB"
                target="_blank" rel="noopener noreferrer">Inspired by @ahhbin.thedp ↗</a>
            </>
          )}
          <div className={css.sheetFoot}>
            <button type="button" disabled={!timeline && selected === 1 && !value.shuffle} onClick={() => onChange({ ...preset(id), music: value.music })}>
              <Icon name="reset" className="size-4.5" />{t.resetEffect}
            </button>
            {spec.shuffle && <button type="button" onClick={() => onChange(reshuffle(id, value))}>
              <Icon name="shuffle" className="size-4.5" />{t.shuffle}
            </button>}
          </div>
        </>
      )}
    </section>
  );
}
