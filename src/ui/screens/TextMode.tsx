import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { graphemes, LIMITS, sanitizeDraft, sanitizeMultiline } from '../../core/text';
import { type Dictionary, fill } from '../../i18n';
import type { Photo } from '../editor-state';
import { EditorSheet } from './EditorSheet';

/**
 * One line of text with a grapheme limit. A textarea, because an input drops pasted newlines where
 * they should become spaces.
 */
function Field({
  label,
  value,
  max,
  autoFocus,
  onChange,
  onDone,
}: {
  label: string;
  value: string;
  max: number;
  autoFocus?: boolean;
  onChange: (value: string) => void;
  onDone: () => void;
}) {
  const field = useRef<HTMLTextAreaElement>(null);
  // Typing carries on after what is already there.
  useEffect(() => {
    const element = field.current!;
    if (autoFocus) element.setSelectionRange(element.value.length, element.value.length);
  }, [autoFocus]);
  function keyDown(event: KeyboardEvent) {
    // Enter and Escape belong to the input method while it is composing.
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' || event.key === 'Escape') {
      event.preventDefault();
      onDone();
    }
  }
  return (
    <div className="mt-3 w-full">
      <div className="mb-2 flex items-center justify-between font-semibold">
        <span>{label}</span>
        <span className="text-xs font-normal text-kit-text-2 tabular-nums">{graphemes(value).length} / {max}</span>
      </div>
      <textarea
        aria-label={label}
        rows={1}
        value={value}
        placeholder={label}
        ref={field}
        autoFocus={autoFocus}
        enterKeyHint="done"
        onKeyDown={keyDown}
        onChange={(event) => {
          const next = event.target.value;
          // Cutting text in the middle of a composition would break it; it is cut when it ends.
          onChange((event.nativeEvent as InputEvent).isComposing ? next : sanitizeDraft(next, max));
        }}
        onCompositionEnd={(event) => onChange(sanitizeDraft(event.currentTarget.value, max))}
        className="field-sizing-content block min-h-11 w-full resize-none rounded-lg bg-kit-surface-2 px-3 py-3 text-base leading-5 text-kit-text caret-kit-blue placeholder:text-kit-text-2"
      />
    </div>
  );
}

export function CaptionMode({
  t,
  photo,
  number,
  onDone,
}: {
  t: Dictionary;
  photo: Photo;
  number: number;
  onDone: (caption: string) => void;
}) {
  const [caption, setCaption] = useState(photo.caption);
  const done = () => onDone(caption);
  return (
    <EditorSheet t={t} label={fill(t.captionHeading, number)} title={fill(t.captionHeading, number)} onDone={done} keyboard>
      <Field
        label={t.captionLabel}
        value={caption}
        max={LIMITS.caption}
        autoFocus
        onChange={setCaption}
        onDone={done}
      />
      <p className="pt-3 text-xs text-kit-text-2">{t.captionNote}</p>
    </EditorSheet>
  );
}

export function TitleMode({
  t,
  fields,
  initialTitle,
  initialSubtitle,
  onDone,
}: {
  t: Dictionary;
  fields?: { title?: string; subtitle?: string };
  initialTitle: string;
  initialSubtitle: string;
  onDone: (title: string, subtitle: string) => void;
}) {
  const [title, setTitle] = useState(initialTitle);
  const [subtitle, setSubtitle] = useState(initialSubtitle);
  const done = () => onDone(title, subtitle);
  return (
    <EditorSheet t={t} label={t.titleHeading} title={t.titleHeading} onDone={done} keyboard>
      {(!fields || fields.title) && <Field
        label={fields?.title ?? t.titleLabel}
        value={title}
        max={LIMITS.title}
        autoFocus
        onChange={setTitle}
        onDone={done}
      />}
      {(!fields || fields.subtitle) && <Field autoFocus={!!fields && !fields.title} label={fields?.subtitle ?? t.subtitleLabel} value={subtitle} max={LIMITS.subtitle} onChange={setSubtitle} onDone={done} />}
    </EditorSheet>
  );
}

export function CreditsMode({ t, defaultYear, initialYear, initialSubtitle, initialCredits, originalCredits, onDone, inline = false }: {
  inline?: boolean;
  t: Dictionary;
  initialYear: string;
  defaultYear: string;
  initialSubtitle?: string;
  initialCredits: string;
  originalCredits: string;
  onDone: (year: string, credits: string, subtitle?: string) => void;
}) {
  const [subtitle, setSubtitle] = useState(initialSubtitle);
  const [year, setYear] = useState(initialYear);
  const [credits, setCredits] = useState(initialCredits);
  const [name, setName] = useState('');
  const done = () => onDone(year, credits, subtitle);
  const applyName = () => {
    const replacement = name.trim();
    if (!replacement) return;
    const next = credits.replace(/@Your ?Name/g, () => replacement);
    setCredits(next);
    if (inline) onDone(initialYear, next);
  };
  const reset = () => {
    setYear(defaultYear);
    setCredits(originalCredits);
    setName('');
    if (inline) onDone(defaultYear, originalCredits);
  };
  const fields = (
    <>
      {!inline && <div className="mt-3 w-full">
        <label htmlFor="credits-year" className="mb-2 block font-semibold">{t.creditsYear}</label>
        <input id="credits-year" aria-label={t.creditsYear} inputMode="numeric" maxLength={LIMITS.title}
          value={year} onChange={(event) => setYear(sanitizeDraft(event.target.value, LIMITS.title))}
          className="block min-h-11 w-full rounded-lg bg-kit-surface-2 px-3 py-3 text-base leading-5 text-kit-text caret-kit-blue" />
      </div>}
      {!inline && subtitle !== undefined && <Field autoFocus={false} label={t.subtitleLabel}
        value={subtitle} max={LIMITS.subtitle} onChange={setSubtitle} onDone={done} />}
      {/@Your ?Name/.test(originalCredits) && <div className="mt-4 w-full rounded-lg bg-kit-surface-2 p-3">
        <label htmlFor="credits-name" className="mb-2 block font-semibold">{t.creditsNameLabel}</label>
        <div className="flex gap-2">
          <input id="credits-name" aria-label={t.creditsNameLabel} value={name}
            onChange={(event) => setName(sanitizeDraft(event.target.value, 80))}
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); applyName(); } }}
            className="min-h-11 min-w-0 flex-1 rounded-lg bg-kit-surface-2 px-3 py-2 text-base text-kit-text caret-kit-blue" />
          <button type="button" onClick={applyName}
            className="min-h-11 rounded-lg bg-kit-surface px-3 text-sm font-semibold text-kit-blue">
            {t.creditsReplaceName}
          </button>
        </div>
      </div>}
      <div className="mt-4 w-full">
        <div className="mb-2 flex items-center justify-between font-semibold">
          <label htmlFor="credits-text">{t.creditsTextLabel}</label>
          <span className="text-xs font-normal text-kit-text-2 tabular-nums">{graphemes(credits).length} / {LIMITS.credits}</span>
        </div>
        <textarea id="credits-text" aria-label={t.creditsTextLabel} rows={inline ? 6 : 12} value={credits}
          onBlur={() => { if (inline && credits !== initialCredits) onDone(initialYear, credits); }}
          onChange={(event) => setCredits(sanitizeMultiline(event.target.value))}
          className="block w-full resize-y rounded-lg bg-kit-surface-2 px-3 py-3 text-base leading-6 text-kit-text caret-kit-blue" />
      </div>
      <p className="pt-2 text-xs text-kit-text-2">{t.creditsHint}</p>
      <button type="button" onClick={reset}
        className="mt-3 min-h-11 rounded-lg bg-kit-surface-2 px-4 text-sm font-semibold text-kit-text">
        {t.creditsReset}
      </button>
    </>
  );
  return inline ? fields : (
    <EditorSheet t={t} label={t.creditsHeading} title={t.creditsHeading} onDone={done} keyboard>
      {fields}
    </EditorSheet>
  );
}
