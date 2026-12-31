import { useEffect, useState } from 'react';
import type { Dictionary } from '../../i18n';
import { originalStillSource, type PhotoAsset } from '../../media/photo-pipeline';

export default function PixelInspector({ t, photos }: { t: Dictionary; photos: readonly PhotoAsset[] }) {
  const [open, setOpen] = useState(false);
  const [selectedId, setSelectedId] = useState(photos[0]?.id ?? '');
  const asset = photos.find(photo => photo.id === selectedId) ?? photos[0];
  const source = asset ? asset.videoOriginal ?? originalStillSource(asset) ?? asset.large : undefined;
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!open || !source) { setUrl(null); return; }
    const current = URL.createObjectURL(source);
    setUrl(current);
    return () => URL.revokeObjectURL(current);
  }, [open, source]);
  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [open]);
  if (!asset) return null;

  return <>
    <button type="button" onClick={() => setOpen(true)} className="mx-auto mt-1 rounded-full border border-kit-line px-3 py-1 text-xs font-semibold text-kit-text-2 hover:bg-kit-surface">
      {t.pixelInspect}
    </button>
    {open && url && <dialog open aria-modal="true" aria-label={t.pixelInspect} className="fixed inset-0 z-[100] m-0 flex h-dvh w-screen max-w-none flex-col border-0 bg-black/90 p-3 text-white">
      <header className="flex shrink-0 items-center gap-3 pb-3">
        <div className="min-w-0 flex-1"><strong className="block truncate text-sm">{asset.name}</strong><span className="text-xs text-white/70">{asset.width} × {asset.height} · 100%</span></div>
        {photos.length > 1 && <select aria-label={t.photos} value={asset.id} onChange={event => setSelectedId(event.currentTarget.value)} className="max-w-[45%] rounded-md bg-zinc-800 px-2 py-2 text-xs text-white">
          {photos.map((photo, index) => <option key={photo.id} value={photo.id}>{index + 1}. {photo.name}</option>)}
        </select>}
        <button type="button" autoFocus onClick={() => setOpen(false)} className="grid size-10 shrink-0 place-items-center rounded-full bg-white/15 text-xl" aria-label={t.cancel}>×</button>
      </header>
      <p className="shrink-0 pb-2 text-xs text-white/70">{t.pixelInspectDescription}</p>
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain bg-zinc-950">
        {asset.videoOriginal
          ? <video src={url} controls muted playsInline preload="metadata" style={{ width: asset.width, height: asset.height, maxWidth: 'none', maxHeight: 'none' }} />
          // oxlint-disable-next-line nextjs/no-img-element -- Inspect the original local Blob without resizing.
          : <>
            {/* oxlint-disable-next-line nextjs/no-img-element -- Local original media stays at native pixel size for inspection. */}
            <img src={url} alt={asset.name} style={{ maxWidth: 'none', maxHeight: 'none' }} />
          </>}
      </div>
    </dialog>}
  </>;
}
