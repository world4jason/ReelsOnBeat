import { useState } from 'react';
import { LIMITS, sanitizeDraft, sanitizeMultiline } from '../../core/text';
import { CINEMA_COPY_LIMIT, CINEMA_DESCRIPTION_LIMIT, type CinemaCopy } from '../../templates/contract';
import { EditorSheet } from './EditorSheet';
import type { Dictionary } from '../../i18n';

export const DEFAULT_CINEMA_COPY: CinemaCopy = {
  profileHeading: "Who's watching?",
  title: '',
  description: '',
  episode: '',
};

export function CinemaCopyFields({ t, value, titlePlaceholder, disabled, onChange }: {
  t: Dictionary;
  value: CinemaCopy;
  titlePlaceholder: string;
  disabled?: boolean;
  onChange: (value: CinemaCopy) => void;
}) {
  const set = (key: keyof CinemaCopy, next: string) => onChange({ ...value, [key]: next });
  return <div className="mt-3 grid gap-3">
    <label className="grid gap-1.5 text-sm font-medium text-kit-text-2">
      <span>{t.fieldProfiles}</span>
      <input aria-label={t.fieldProfiles} type="text" value={value.profileHeading} maxLength={CINEMA_COPY_LIMIT}
        disabled={disabled} onChange={event => set('profileHeading', sanitizeDraft(event.target.value, CINEMA_COPY_LIMIT))}
        className="min-h-11 w-full rounded-lg bg-kit-surface-2 px-3 text-base font-normal text-kit-text" />
    </label>
    <label className="grid gap-1.5 text-sm font-medium text-kit-text-2">
      <span>{t.fieldMovie}</span>
      <input aria-label={t.fieldMovie} type="text" value={value.title} placeholder={titlePlaceholder} maxLength={CINEMA_COPY_LIMIT}
        disabled={disabled} onChange={event => set('title', sanitizeDraft(event.target.value, CINEMA_COPY_LIMIT))}
        className="min-h-11 w-full rounded-lg bg-kit-surface-2 px-3 text-base font-normal text-kit-text placeholder:text-kit-text-2" />
    </label>
    <label className="grid gap-1.5 text-sm font-medium text-kit-text-2">
      <span>{t.fieldSynopsis}</span>
      <textarea aria-label={t.fieldSynopsis} rows={3} value={value.description} maxLength={CINEMA_DESCRIPTION_LIMIT} placeholder="All the little things, the people and the places that made this year ours."
        disabled={disabled} onChange={event => set('description', sanitizeMultiline(event.target.value, CINEMA_DESCRIPTION_LIMIT))}
        className="min-h-20 w-full resize-y rounded-lg bg-kit-surface-2 px-3 py-2 text-base font-normal leading-5 text-kit-text placeholder:text-kit-text-2" />
    </label>
    <label className="grid gap-1.5 text-sm font-medium text-kit-text-2">
      <span>{t.fieldEpisode}</span>
      <input aria-label={t.fieldEpisode} type="text" value={value.episode} placeholder={'S1:E1 “Moment”'} maxLength={CINEMA_COPY_LIMIT}
        disabled={disabled} onChange={event => set('episode', sanitizeDraft(event.target.value, CINEMA_COPY_LIMIT))}
        className="min-h-11 w-full rounded-lg bg-kit-surface-2 px-3 text-base font-normal text-kit-text placeholder:text-kit-text-2" />
    </label>
  </div>;
}

export function CinemaCopyMode({ t, initialYear, initialSubtitle, initialCopy, onDone }: {
  t: Dictionary;
  initialYear: string;
  initialSubtitle: string;
  initialCopy: CinemaCopy;
  onDone: (year: string, subtitle: string, copy: CinemaCopy) => void;
}) {
  const [year, setYear] = useState(initialYear);
  const [subtitle, setSubtitle] = useState(initialSubtitle);
  const [copy, setCopy] = useState(initialCopy);
  const done = () => onDone(year, subtitle, copy);
  return <EditorSheet t={t} label={t.titleHeading} title={t.titleHeading} onDone={done} keyboard>
    <label className="mt-3 grid w-full gap-1.5 text-sm font-semibold">
      <span>{t.fieldReviewYear}</span>
      <select aria-label={t.fieldReviewYear} value={year} onChange={event => setYear(event.target.value)}
        className="min-h-11 w-full rounded-lg bg-kit-surface-2 px-3 text-base text-kit-text">
        {[2023, 2024, 2025, 2026].map(value => <option key={value} value={String(value)}>{value}</option>)}
      </select>
    </label>
    <label className="mt-3 grid w-full gap-1.5 text-sm font-semibold">
      <span>{t.subtitleLabel}</span>
      <input aria-label={t.subtitleLabel} value={subtitle} maxLength={LIMITS.subtitle}
        onChange={event => setSubtitle(sanitizeDraft(event.target.value, LIMITS.subtitle))}
        className="min-h-11 w-full rounded-lg bg-kit-surface-2 px-3 text-base font-normal text-kit-text" />
    </label>
    <CinemaCopyFields t={t} value={copy}
      titlePlaceholder={/^\d{4}$/u.test(year.trim()) ? `${year.trim()} RECAP` : year}
      onChange={setCopy} />
  </EditorSheet>;
}
