import { useState } from 'react';
import type { Dictionary } from '../../i18n';
import original from '../../templates/local/keep-smiling-default.json';
import { sanitizeMultiline } from '../../core/text';
import { EditorSheet } from './EditorSheet';

const translated = [
  '「去做那些讓你快樂的事。」',
  '「永遠別忘了微笑」', '「沒有什麼不可能」', '「尊重」', '「年齡只是個數字」',
  '「只要有 1% 的機會，|就要付出 100% 的努力」', '「放下過去」', '「不是每個傳奇，|都能捧起獎盃」',
].join('\n');

export function QuoteFields({ t, initial, inline, onDone }: {
  t: Dictionary; initial?: string; inline?: boolean; onDone: (value: string) => void;
}) {
  const [draft, setDraft] = useState(initial ?? original);
  const update = (value: string) => {
    setDraft(value);
    if (inline) onDone(value);
  };
  const fields = <>
    <p className="my-2 text-xs leading-5 text-kit-text-2">{t.quoteInstructions}</p>
    <textarea aria-label={t.perPhotoCaptions} rows={inline ? 6 : 10} value={draft}
      onChange={event => setDraft(sanitizeMultiline(event.target.value))}
      onBlur={() => { if (inline && draft !== (initial ?? original)) onDone(draft); }}
      className="block w-full resize-y rounded-lg bg-kit-surface-2 p-3 text-sm leading-6 text-kit-text" />
    <div className="mt-2 flex gap-2">
      <button type="button" className="rounded-lg bg-kit-surface-2 px-3 py-2 text-xs" onClick={() => update(translated)}>{t.applyChinese}</button>
      <button type="button" className="rounded-lg bg-kit-surface-2 px-3 py-2 text-xs" onClick={() => update(original)}>{t.restoreOriginal}</button>
    </div>
  </>;
  return inline ? fields : <EditorSheet t={t} label={t.perPhotoCaptions} title={t.perPhotoCaptions} onDone={() => onDone(draft)} keyboard>{fields}</EditorSheet>;
}
