import { useState } from 'react';
import type { Dictionary } from '../i18n';
import { INSTAGRAM } from '../config/brand';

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

export function DiagnosticActions({ t, text }: { t: Dictionary; text: string }) {
  const [state, setState] = useState<'report' | 'copied' | 'manual' | null>(null);
  const instagramUrl = `https://ig.me/m/${INSTAGRAM}`;

  async function copy(report: boolean) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      setState('manual');
      return;
    }
    setState(report ? 'report' : 'copied');
    // Keep a direct link available even when the browser suppresses the new tab.
    if (report) window.open(instagramUrl, '_blank', 'noopener,noreferrer');
  }

  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="min-h-10 font-semibold text-kit-blue" onClick={() => void copy(true)}>{t.failedReport}</button>
        <button type="button" className="min-h-10 underline" onClick={() => void copy(false)}>{state === 'copied' ? t.copied : t.failedCopyDetails}</button>
      </div>
      {(state === 'manual' || state === 'report') && (
        <div className="pb-2">
          <p role="status">{state === 'manual' ? t.reportManual : t.reportCopied}</p>
          {state === 'manual' && (
            <pre className="my-2 max-h-24 overflow-auto whitespace-pre-wrap break-all rounded-lg border border-kit-line p-2 text-left select-all">{text}</pre>
          )}
          <a href={instagramUrl} target="_blank" rel="noopener noreferrer" className="inline-block py-2 underline">{t.failedReportOpen}</a>
        </div>
      )}
    </div>
  );
}
