/** Longest text of each kind, in graphemes (an emoji counts as one). */
export const LIMITS = { title: 16, subtitle: 24, caption: 20, credits: 6000 } as const;

// Made on first use: at load time it would break the page before it can say the browser is too old.
let segmenter: Intl.Segmenter | undefined;

export const graphemes = (text: string): string[] =>
  Array.from((segmenter ??= new Intl.Segmenter()).segment(text), (part) => part.segment);

/** Control and format characters. The joiner and the tag characters stay: emoji are built from them. */
const INVISIBLE = /(?![\u200d\u{e0020}-\u{e007f}])[\p{Cc}\p{Cf}]/gu;

/**
 * What a text field may hold while someone types: one line, no control characters, within the limit.
 * Spaces at the ends stay, or the next word could not be typed.
 */
export function sanitizeDraft(input: string, max: number): string {
  const line = input
    .normalize('NFC')
    .replace(/\r\n|[\n\r\t\v\f\u0085\u2028\u2029]/g, ' ')
    .replace(INVISIBLE, '');
  return graphemes(line).slice(0, max).join('');
}

/** The text as it is stored and drawn. Applying it twice changes nothing. */
export function sanitizeLine(input: string, max: number): string {
  const line = sanitizeDraft(input, Infinity).replace(/\s+/g, ' ').trim();
  return graphemes(line).slice(0, max).join('').trim();
}

/** A complete end card may contain many lines and intentionally blank lines. */
export function sanitizeMultiline(input: string, max: number = LIMITS.credits): string {
  const block = input.normalize('NFC').replace(/\r\n?/g, '\n').replace(/(?!\n)[\p{Cc}\p{Cf}]/gu, '');
  return graphemes(block).slice(0, max).join('');
}
