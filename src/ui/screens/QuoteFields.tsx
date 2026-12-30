import { useState } from 'react';
import type { Dictionary } from '../../i18n';
import original from '../../templates/local/keep-smiling-default.json';
import { sanitizeMultiline } from '../../core/text';
import { EditorSheet } from './EditorSheet';

const translated = [
  '🗣️：你打了這麼久的板球，|從中學到了什麼？|❤️',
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
    <p className="my-2 text-xs leading-5 text-kit-text-2">每行對應一張照片，第一行是開場。用 | 在同一張內換行，留空就不顯示。第 9 張起可自行加寫。</p>
    <textarea aria-label="逐張字幕" rows={inline ? 6 : 10} value={draft}
      onChange={event => setDraft(sanitizeMultiline(event.target.value))}
      onBlur={() => { if (inline && draft !== (initial ?? original)) onDone(draft); }}
      className="block w-full resize-y rounded-lg bg-kit-surface-2 p-3 text-sm leading-6 text-kit-text" />
    <div className="mt-2 flex gap-2">
      <button type="button" className="rounded-lg bg-kit-surface-2 px-3 py-2 text-xs" onClick={() => update(translated)}>套用中文</button>
      <button type="button" className="rounded-lg bg-kit-surface-2 px-3 py-2 text-xs" onClick={() => update(original)}>還原原文</button>
    </div>
  </>;
  return inline ? fields : <EditorSheet t={t} label="逐張字幕" title="逐張字幕" onDone={() => onDone(draft)} keyboard>{fields}</EditorSheet>;
}
