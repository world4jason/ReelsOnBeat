import { useState } from 'react';
import type { Dictionary } from '../i18n';

/** For moving to another browser. Where the clipboard is refused, the address is shown to copy by hand. */
export default function CopyLinkButton({ t, className }: { t: Dictionary; className: string }) {
  const [label, setLabel] = useState<string | null>(null);
  return (
    <button
      type="button"
      className={`${className} select-all`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(location.href);
          setLabel(t.copied);
        } catch {
          setLabel(location.href);
        }
      }}
    >
      {label ?? t.copyLink}
    </button>
  );
}
