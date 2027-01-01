import { closestCenter, DndContext, type DragEndEvent, DragOverlay } from '@dnd-kit/core';
import { rectSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type Dictionary, fill } from '../../i18n';
import type { Photo } from '../editor-state';
import Icon from '../Icon';
import PhotoNumber from '../PhotoNumber';
import { EditorSheet } from './EditorSheet';
import PixelInspector from './PixelInspector';
import { usePhotoDrag } from './use-photo-drag';

const IMAGE = 'size-full rounded-sm object-cover [-webkit-touch-callout:none]';

/** How long a deleted photo can be put back. */
const UNDO_MS = 6000;

/** Offers the photo just deleted back. Mounted anew for each delete, so each gets its full time. */
function Offer({ t, onUndo, onExpire }: { t: Dictionary; onUndo: () => void; onExpire: () => void }) {
  useEffect(() => {
    const timer = setTimeout(onExpire, UNDO_MS);
    return () => clearTimeout(timer);
  }, [onExpire]);
  return (
    <div
      data-testid="undo-bar"
      className="pointer-events-auto flex items-center gap-1 rounded-lg border border-kit-line bg-kit-surface py-0.5 pr-1 pl-4 text-sm text-kit-text"
    >
      {t.photoRemoved}
      <span aria-hidden="true">·</span>
      <button type="button" onClick={onUndo} className="focus-inset h-11 px-3 font-semibold text-kit-blue">
        {t.undo}
      </button>
    </div>
  );
}

/** A photo: hold and drag to move it, and where the template draws captions, tap to write one. */
function Tile({
  t,
  photo,
  number,
  onCaption,
  onInspect,
  onRemove,
}: {
  t: Dictionary;
  photo: Photo;
  number: number;
  /** Absent when the template draws no caption. */
  onCaption?: () => void;
  onInspect: () => void;
  /** `focused` is whether the delete button had the focus, which goes with the tile. */
  onRemove: (focused: boolean) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: photo.id });
  return (
    <li
      ref={setNodeRef}
      data-testid="photo-tile"
      data-name={photo.name}
      data-photo-id={photo.id}
      data-caption={photo.caption}
      style={{ transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined, transition }}
      className={`relative aspect-square ${isDragging ? 'rounded-sm border-2 border-dashed border-kit-text-2 *:invisible' : ''}`}
    >
      <button
        type="button"
        onContextMenu={event => event.preventDefault()}
        {...attributes}
        {...listeners}
        aria-label={fill(onCaption ? t.writeCaption : t.photoTile, number)}
        onClick={onCaption}
        className="block size-full touch-manipulation rounded-sm select-none [-webkit-touch-callout:none]"
      >
        {/* oxlint-disable-next-line nextjs/no-img-element -- the photo is a local blob URL, which next/image cannot optimise */}
        <img src={photo.thumb} alt="" draggable={false} className={IMAGE} />
        <span aria-hidden="true" className="pointer-events-none absolute top-1 left-1 grid size-6 place-items-center rounded bg-black/55 text-white">
          <svg width="13" height="13" viewBox="0 0 12 12" fill="currentColor">
            <circle cx="3" cy="2" r="1" /><circle cx="9" cy="2" r="1" />
            <circle cx="3" cy="6" r="1" /><circle cx="9" cy="6" r="1" />
            <circle cx="3" cy="10" r="1" /><circle cx="9" cy="10" r="1" />
          </svg>
        </span>
      </button>
      <PhotoNumber number={number} />
      {(photo.videoOriginal || photo.motion) && (
        <span className="pointer-events-none absolute bottom-1 left-1 rounded-full bg-black/60 p-1 text-white">
          <Icon name="play" filled className="size-3" />
        </span>
      )}
      {onCaption && photo.caption && (
        <span
          data-testid="caption-mark"
          className="pointer-events-none absolute bottom-1 left-1 grid h-4.5 place-items-center rounded-sm bg-white px-1 text-[10px] font-semibold text-black"
        >
          Aa
        </span>
      )}
      <button
        type="button"
        aria-label={`${t.pixelInspect} ${fill(t.photoTile, number)} ${photo.name}`}
        title={t.pixelInspect}
        onClick={event => { event.stopPropagation(); onInspect(); }}
        className="absolute right-0 bottom-0 grid size-11 place-items-center rounded-full"
      >
        <span className="grid size-7 place-items-center rounded-full bg-black/70 text-white">
          <Icon name="image" className="size-3.5" />
        </span>
      </button>
      {/* A 44px hit area around a 22px mark. */}
      <button
        type="button"
        aria-label={fill(photo.videoOriginal || photo.motion ? t.removeMediaItem : t.removePhoto, number)}
        onClick={(event) => onRemove(event.currentTarget === document.activeElement)}
        className="absolute -top-2.5 -right-2.5 grid size-11 place-items-center rounded-full"
      >
        <span className="grid size-5 place-items-center rounded-full bg-black/65 text-white">
          <Icon name="cross" className="size-3 stroke-3" />
        </span>
      </button>
    </li>
  );
}

export default function PhotoSheet({
  t,
  photos,
  limit,
  rangeHint,
  covered,
  onAdd,
  onReorder,
  onCaption,
  onRemove,
  offer,
  onUndo,
  onExpire,
  onClose,
}: {
  t: Dictionary;
  photos: readonly Photo[];
  limit: number;
  rangeHint: string;
  covered: boolean;
  onAdd: () => void;
  onReorder: (from: string, to: string) => void;
  /** Absent when the template draws no caption. */
  onCaption?: (id: string) => void;
  onRemove: (id: string) => void;
  /** The id of the deleted photo that can still be put back. */
  offer: string | null;
  onUndo: () => void;
  onExpire: () => void;
  onClose: () => void;
}) {
  const [dragging, setDragging] = useState<string | null>(null);
  const [inspectId, setInspectId] = useState<string | null>(null);
  const closeInspector = useCallback(() => setInspectId(null), []);
  const { grid, sensors, accessibility } = usePhotoDrag(t, photos.map(photo => photo.id));
  const status = useRef<HTMLDivElement>(null);
  /** Where in the grid the last photo was deleted from, which is where an undo puts it back. */
  const deletedAt = useRef(0);
  /** A place in the grid to focus, once the control that had the focus is gone. */
  const landing = useRef<number>(null);
  useEffect(() => {
    const at = landing.current;
    if (at === null) return;
    landing.current = null;
    const tiles = grid.current!.querySelectorAll<HTMLElement>('[data-testid="photo-tile"] > button:first-of-type');
    // With no photo left, the add tile.
    (tiles[Math.min(at, tiles.length - 1)] ?? grid.current!.querySelector('button'))?.focus();
  }, [photos, offer, grid]);
  // Stable, so that a render does not give the offer its time again.
  const expire = useCallback(() => {
    if (status.current!.contains(document.activeElement)) landing.current = deletedAt.current;
    onExpire();
  }, [onExpire]);
  const held = photos.find((photo) => photo.id === dragging);

  function drop({ active, over }: DragEndEvent) {
    setDragging(null);
    if (over) onReorder(String(active.id), String(over.id));
  }

  return (
    <EditorSheet t={t} label={t.photos} covered={covered} onDone={onClose}
      title={<>{t.photos}<span className="ml-1.5 text-sm font-normal text-kit-text-2 tabular-nums">{fill(t.sheetCount, photos.length)}</span></>}>
      <p className="pt-2 text-sm text-kit-text-2">{onCaption ? t.sheetHint : t.sheetHintPlain}</p>
      <p className="pt-1 text-sm text-kit-text-2">{rangeHint}</p>
      <p className="pt-1 text-sm text-kit-text-2">{t.videoPickHint}</p>
      <DndContext
        id="photos"
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragStart={({ active }) => setDragging(String(active.id))}
        onDragEnd={drop}
        onDragCancel={() => setDragging(null)}
        accessibility={accessibility}
      >
        {/* While a photo is on offer, the last row can be scrolled clear of the bar. */}
        <ol
          ref={grid}
          className={`focus-inset grid min-h-0 flex-1 grid-cols-4 content-start gap-1 overflow-y-auto pt-2.5 ${offer ? 'pb-20' : 'pb-8'}`}
        >
          {photos.length < limit && (
            <li className="aspect-square">
              <button
                type="button"
                onClick={onAdd}
                className="flex size-full flex-col items-center justify-center gap-1 rounded-sm bg-kit-surface-2 text-xs font-semibold text-kit-text"
              >
                <Icon name="plus" />
                {t.addPhotos}
              </button>
            </li>
          )}
          <SortableContext items={photos.map((photo) => photo.id)} strategy={rectSortingStrategy}>
            {photos.map((photo, i) => (
              <Tile
                key={photo.id}
                t={t}
                photo={photo}
                number={i + 1}
                onCaption={onCaption && (() => onCaption(photo.id))}
                onInspect={() => setInspectId(photo.id)}
                onRemove={(focused) => {
                  deletedAt.current = i;
                  if (focused) landing.current = i;
                  onRemove(photo.id);
                }}
              />
            ))}
          </SortableContext>
        </ol>
        <DragOverlay>
          {held && (
            <div data-testid="lifted" className="size-full rounded-sm ring-2 ring-white">
              {/* oxlint-disable-next-line nextjs/no-img-element -- the photo is a local blob URL, which next/image cannot optimise */}
              <img src={held.thumb} alt="" className={IMAGE} />
              <PhotoNumber number={photos.indexOf(held) + 1} />
            </div>
          )}
        </DragOverlay>
      </DndContext>
      {/* Always there, so that what appears in it is announced. */}
      <div ref={status} role="status" className="pointer-events-none absolute inset-x-0 bottom-4 flex justify-center">
        {offer && (
          <Offer
            key={offer}
            t={t}
            onUndo={() => {
              // The photo comes back to the focus, however the button was pressed.
              landing.current = deletedAt.current;
              onUndo();
            }}
            onExpire={expire}
          />
        )}
      </div>
      {inspectId && (
        <PixelInspector
          photos={photos}
          initialPhotoId={inspectId}
          copy={{
            title: t.pixelViewerTitle,
            fit: t.pixelViewerFit,
            sourceSize: t.pixelViewerSourceSize,
            zoom: t.zoom,
            previous: t.pixelViewerPrevious,
            next: t.pixelViewerNext,
            close: t.close,
            itemNumber: (current, total) => `${current} / ${total}`,
          }}
          onClose={closeInspector}
        />
      )}
    </EditorSheet>
  );
}
