import { useEffect } from 'react';
import { type Dictionary, fill } from '../i18n';
import type { Toast } from './editor-state';
import Icon from './Icon';

const TOAST_MS = 6000;

function Pill({ t, toast, onExpire }: { t: Dictionary; toast: Toast; onExpire: (id: number) => void }) {
  useEffect(() => {
    const timer = setTimeout(() => onExpire(toast.id), TOAST_MS);
    return () => clearTimeout(timer);
  }, [toast.id, onExpire]);
  return (
    <p className="flex items-center gap-1.5 rounded-lg bg-kit-surface px-4 py-3 font-sans text-sm leading-[18px] text-kit-text">
      <Icon name="info" className="size-4 text-kit-blue" />
      {fill(t[toast.kind], toast.count)}
    </p>
  );
}

export default function Toasts({
  t,
  toasts,
  onExpire,
}: {
  t: Dictionary;
  toasts: readonly Toast[];
  onExpire: (id: number) => void;
}) {
  return (
    <div role="status" className="pointer-events-none fixed inset-x-0 top-20 z-30 flex flex-col items-center gap-2">
      {toasts.map((toast) => (
        <Pill key={toast.id} t={t} toast={toast} onExpire={onExpire} />
      ))}
    </div>
  );
}
