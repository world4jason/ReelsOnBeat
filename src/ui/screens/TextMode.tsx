import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { graphemes, LIMITS, sanitizeDraft, sanitizeMultiline } from '../../core/text';
import { type Dictionary, fill } from '../../i18n';
import filmCredits from '../../templates/local/credits-default.json';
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

export function CreditsMode({ t, defaultYear, initialYear, initialSubtitle, initialCredits, originalCredits, onDone, onUpdate, inline = false }: {
  inline?: boolean;
  t: Dictionary;
  initialYear: string;
  defaultYear: string;
  initialSubtitle?: string;
  initialCredits: string;
  originalCredits: string;
  onDone: (year: string, credits: string, subtitle?: string) => void;
  onUpdate?: (year: string, credits: string, subtitle?: string) => void;
}) {
  const [subtitle, setSubtitle] = useState(initialSubtitle);
  const [year, setYear] = useState(initialYear);
  const [credits, setCredits] = useState(initialCredits);
  const initialName = signatureName(initialCredits, originalCredits);
  const [name, setName] = useState(initialName);
  const sourceCredits = useRef(signatureSource(initialCredits, originalCredits, initialName));
  const appliedName = useRef(initialName);
  const done = () => onDone(year, credits, subtitle);
  const changeName = (value: string) => {
    setName(value);
    const replacement = normalizeSignatureName(value);
    const next = replaceSignatureName(sourceCredits.current, replacement, appliedName.current);
    appliedName.current = replacement;
    setCredits(next);
    if (next !== credits) (onUpdate ?? (inline ? onDone : undefined))?.(inline ? initialYear : year, next, subtitle);
  };
  const reset = () => {
    setYear(defaultYear);
    setCredits(originalCredits);
    sourceCredits.current = originalCredits;
    appliedName.current = '';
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
      {(/@Your[\s._-]*Name/iu.test(originalCredits) || originalCredits === filmCredits) && <div className="mt-4 w-full rounded-lg bg-kit-surface-2 p-3">
        <label htmlFor="credits-name" className="mb-2 block font-semibold">{t.creditsNameLabel}</label>
        <input id="credits-name" aria-label={t.creditsNameLabel} placeholder="@Your Name" value={name}
          onChange={(event) => changeName(sanitizeDraft(event.target.value, 80))}
          className="min-h-11 w-full rounded-lg bg-kit-surface px-3 py-2 text-base text-kit-text caret-kit-blue" />
        <p className="pt-2 text-xs text-kit-text-2">{originalCredits === filmCredits ? t.optionalSignatureHint : t.creditsNameHint}</p>
      </div>}
      <details className="mt-4 w-full rounded-lg bg-kit-surface-2 p-3">
        <summary className="cursor-pointer font-semibold">{t.creditsTextLabel}</summary>
        <div className="mt-3 w-full">
          <div className="mb-2 flex items-center justify-between font-semibold">
            <label htmlFor="credits-text" className="sr-only">{t.creditsTextLabel}</label>
            <span className="text-xs font-normal text-kit-text-2 tabular-nums">{graphemes(credits).length} / {LIMITS.credits}</span>
          </div>
          <textarea id="credits-text" aria-label={t.creditsTextLabel} rows={inline ? 6 : 12} value={credits}
            onBlur={() => { if (inline && credits !== initialCredits) onDone(initialYear, credits); }}
            onChange={(event) => {
              const next = sanitizeMultiline(event.target.value);
              sourceCredits.current = signatureSource(next, originalCredits, appliedName.current);
              setCredits(next);
            }}
            className="block w-full resize-y rounded-lg bg-kit-surface px-3 py-3 text-base leading-6 text-kit-text caret-kit-blue" />
        </div>
        <p className="pt-2 text-xs text-kit-text-2">{t.creditsHint}</p>
        <button type="button" onClick={reset}
          className="mt-3 min-h-11 rounded-lg bg-kit-surface px-4 text-sm font-semibold text-kit-text">
          {t.creditsReset}
        </button>
      </details>
    </>
  );
  return inline ? fields : (
    <EditorSheet t={t} label={t.creditsHeading} title={t.creditsHeading} onDone={done} keyboard>
      {fields}
    </EditorSheet>
  );
}

const NAME_PLACEHOLDER = /@Your[\s._-]*Name/iu;

function normalizeSignatureName(input: string): string {
  return input.trim().replace(/^@+/, '').trim();
}

function signatureName(current: string, original: string): string {
  if (!/@Your[\s._-]*Name/iu.test(original) && current.startsWith(`${original}\n\n@`)) {
    const appended = current.slice(original.length + 2);
    if (appended.startsWith('@') && !appended.slice(1).includes('\n')) return normalizeSignatureName(appended);
  }
  const currentLines = current.split('\n');
  const names = new Map<string, number>();
  for (const [index, originalLine] of original.split('\n').entries()) {
    const match = NAME_PLACEHOLDER.exec(originalLine);
    if (!match) continue;
    const line = currentLines[index];
    if (line === undefined || NAME_PLACEHOLDER.test(line)) return '';
    const before = originalLine.slice(0, match.index);
    const after = originalLine.slice(match.index + match[0].length);
    if (!line.startsWith(before) || !line.endsWith(after) || line.length < before.length + after.length + 2) continue;
    const mention = line.slice(before.length, line.length - after.length);
    const candidate = normalizeSignatureName(mention);
    if (mention.startsWith('@') && candidate && !/^Your[\s._-]*Name$/iu.test(candidate)) {
      names.set(candidate, (names.get(candidate) ?? 0) + 1);
    }
  }
  const ranked = [...names].sort((left, right) => right[1] - left[1]);
  return ranked.length && ranked[0]![1] > (ranked[1]?.[1] ?? 0) ? ranked[0]![0] : '';
}

function signatureSource(current: string, original: string, name: string): string {
  if (!name) return current;
  const appended = `\n\n@${name}`;
  if (current.endsWith(appended)) return current.slice(0, -appended.length);
  const currentLines = current.split('\n');
  const originalLines = original.split('\n');
  for (const [index, originalLine] of originalLines.entries()) {
    const match = NAME_PLACEHOLDER.exec(originalLine);
    const line = currentLines[index];
    if (!match || line === undefined || NAME_PLACEHOLDER.test(line)) continue;
    const before = originalLine.slice(0, match.index);
    const after = originalLine.slice(match.index + match[0].length);
    if (!line.startsWith(before) || !line.endsWith(after)) continue;
    const mention = line.slice(before.length, line.length - after.length);
    if (mention === `@${name}`) currentLines[index] = `${before}${match[0]}${after}`;
  }
  return currentLines.join('\n');
}

function replaceSignatureName(source: string, name: string, previousName: string): string {
  const normalized = normalizeSignatureName(name);
  if (/@Your[\s._-]*Name/iu.test(source)) {
    return normalized ? source.replace(/@Your[\s._-]*Name/giu, () => `@${normalized}`) : source;
  }
  const previous = previousName ? `\n\n@${previousName}` : '';
  const base = previous && source.endsWith(previous) ? source.slice(0, -previous.length) : source;
  if (!normalized) return base;
  return `${base.replace(/\s+$/u, '')}\n\n@${normalized}`;
}
