import { useEffect, useRef, useState } from 'react';
import { originalStillSource, type PhotoAsset } from '../../media/photo-pipeline';
import Icon from '../Icon';
import css from './pixel-inspector.module.css';

export type PixelInspectorCopy = {
  title: string;
  fit: string;
  sourceSize: string;
  zoom: string;
  previous: string;
  next: string;
  close: string;
  itemNumber: (current: number, total: number) => string;
};

export default function PixelInspector({
  photos,
  initialPhotoId,
  copy,
  onClose,
}: {
  photos: readonly PhotoAsset[];
  initialPhotoId: string;
  copy: PixelInspectorCopy;
  onClose: () => void;
}) {
  const [selectedId, setSelectedId] = useState(initialPhotoId);
  const [url, setUrl] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'fit' | 'source' | 'zoom'>('fit');
  const [zoom, setZoom] = useState(100);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const asset = photos.find(photo => photo.id === selectedId) ?? photos[0];
  const source = asset ? asset.videoOriginal ?? originalStillSource(asset) ?? asset.large : undefined;
  const index = asset ? photos.findIndex(photo => photo.id === asset.id) : -1;

  useEffect(() => {
    if (!source) { setUrl(null); return; }
    const current = URL.createObjectURL(source);
    setUrl(current);
    setNaturalSize(null);
    return () => URL.revokeObjectURL(current);
  }, [source]);

  useEffect(() => {
    if (!url) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const closeOnCancel = (event: Event) => {
      event.preventDefault();
      onClose();
    };
    dialog.addEventListener('cancel', closeOnCancel);
    return () => {
      dialog.removeEventListener('cancel', closeOnCancel);
      if (dialog.open) dialog.close();
    };
  }, [onClose, url]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        onClose();
        return;
      }
      if (event.target instanceof HTMLInputElement && event.target.type === 'range') return;
      if (event.key === 'ArrowLeft' && photos.length > 1) {
        event.preventDefault();
        setSelectedId(photos[(index - 1 + photos.length) % photos.length]!.id);
        setViewMode('fit');
      }
      if (event.key === 'ArrowRight' && photos.length > 1) {
        event.preventDefault();
        setSelectedId(photos[(index + 1) % photos.length]!.id);
        setViewMode('fit');
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [index, onClose, photos]);

  if (!asset || !url) return null;
  const dimensions = naturalSize ?? { width: asset.width, height: asset.height };
  const scaledSize = {
    width: Math.round(dimensions.width * zoom / 100),
    height: Math.round(dimensions.height * zoom / 100),
  };

  function moveSelection(delta: number) {
    if (photos.length < 2) return;
    setSelectedId(photos[(index + delta + photos.length) % photos.length]!.id);
    setViewMode('fit');
  }

  return (
    <dialog ref={dialogRef} aria-modal="true" aria-label={copy.title} className={css.dialog}>
      <header className={css.header}>
        <button type="button" className={css.navButton} onClick={() => moveSelection(-1)} disabled={photos.length < 2} aria-label={copy.previous}>
          <Icon name="chevronLeft" className="size-5" />
        </button>
        <div className={css.heading}>
          <strong>{copy.title}</strong>
          <span className={css.fileName} title={asset.name}>{asset.name}</span>
          <span className={css.metadata}>{copy.itemNumber(index + 1, photos.length)} · {dimensions.width} × {dimensions.height}</span>
        </div>
        <button type="button" className={css.navButton} onClick={() => moveSelection(1)} disabled={photos.length < 2} aria-label={copy.next}>
          <Icon name="chevronRight" className="size-5" />
        </button>
        <button type="button" autoFocus className={css.closeButton} onClick={onClose} aria-label={copy.close}>
          <Icon name="cross" className="size-5" />
        </button>
      </header>

      <div className={css.stage}>
        <div className={`${css.mediaViewport} ${viewMode === 'fit' ? css.fitViewport : ''}`}>
          {asset.videoOriginal ? (
            <video
              key={asset.id}
              src={url}
              controls
              muted
              playsInline
              preload="metadata"
              className={viewMode === 'fit' ? css.fitMedia : css.scaledMedia}
              style={viewMode === 'fit' ? undefined : { width: scaledSize.width, height: scaledSize.height }}
              onLoadedMetadata={event => setNaturalSize({ width: event.currentTarget.videoWidth || asset.width, height: event.currentTarget.videoHeight || asset.height })}
            />
          ) : (
            // oxlint-disable-next-line nextjs/no-img-element -- View local original media without a remote request.
            <img
              key={asset.id}
              src={url}
              alt={asset.name}
              draggable={false}
              className={viewMode === 'fit' ? css.fitMedia : css.scaledMedia}
              style={viewMode === 'fit' ? undefined : { width: scaledSize.width, height: scaledSize.height }}
              onLoad={event => setNaturalSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            />
          )}
        </div>
      </div>

      <footer className={css.footer}>
        <div className={css.zoomControls}>
          <button type="button" className={`${css.modeButton} ${viewMode === 'fit' ? css.modeButtonActive : ''}`} onClick={() => setViewMode('fit')} aria-pressed={viewMode === 'fit'}>
            {copy.fit}
          </button>
          <button type="button" className={`${css.modeButton} ${viewMode === 'source' ? css.modeButtonActive : ''}`} onClick={() => { setZoom(100); setViewMode('source'); }} aria-pressed={viewMode === 'source'}>
            {copy.sourceSize}
          </button>
          <label className={css.sliderLabel}>
            <span>{copy.zoom}</span>
            <input
              type="range"
              min="25"
              max="400"
              step="5"
              value={viewMode === 'source' ? 100 : zoom}
              onChange={event => { setZoom(Number(event.currentTarget.value)); setViewMode('zoom'); }}
              aria-label={copy.zoom}
            />
            <output>{viewMode === 'fit' ? copy.fit : `${viewMode === 'source' ? 100 : zoom}%`}</output>
          </label>
        </div>
      </footer>
    </dialog>
  );
}
