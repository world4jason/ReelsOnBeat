import { useState } from 'react';
import type { Dictionary } from '../i18n';

/** Where the clipboard is refused, the text is shown to copy by hand. */
export function CopyButton({ t, label, text, className }: { t: Dictionary; label: string; text: () => string; className: string }) {
  const [state, setState] = useState<{ kind: 'copied' } | { kind: 'manual'; text: string } | null>(null);
  return (
    <>
      <button
        type="button"
        className={className}
        onClick={async () => {
          const value = text();
          try {
            await navigator.clipboard.writeText(value);
            setState({ kind: 'copied' });
          } catch {
            setState({ kind: 'manual', text: value });
          }
        }}
      >
        {state?.kind === 'copied' ? t.copied : label}
      </button>
      {state?.kind === 'manual' && (
        <pre className="mx-3 my-2 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-kit-line bg-kit-surface-2 p-3 text-left text-xs leading-4 text-kit-text select-all">{state.text}</pre>
      )}
    </>
  );
}

/** For moving to another browser. */
export default function CopyLinkButton({ t, className }: { t: Dictionary; className: string }) {
  return <CopyButton t={t} label={t.copyLink} text={() => location.href} className={className} />;
}
