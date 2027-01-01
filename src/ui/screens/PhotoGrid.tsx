import { closestCenter, DndContext, DragOverlay, type DragEndEvent } from '@dnd-kit/core';
import { rectSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable';
import { useMemo, useState } from 'react';
import { FPS } from '../../core/timeline';
import { type Dictionary, fill } from '../../i18n';
import type { Photo } from '../editor-state';
import Icon from '../Icon';
import { renderedTimeline, type VideoSlotHint } from './timeline-model';
import { usePhotoDrag } from './use-photo-drag';
import css from './photo-grid.module.css';

type PhotoGridProps = {
  samplePreview: boolean;
  t: Dictionary;
  photos: readonly Photo[];
  included: ReadonlySet<number>;
  minimum: number;
  lockAtMinimum: boolean;
  disabled: boolean;
  onReplace: (index?: number) => void;
  onReorder: (from: string, to: string) => void;
  onRemove: (id: string) => void;
  onFrame: (id: string) => void;
  onAdd: () => void;
  canAdd: boolean;
  spans: ReturnType<typeof renderedTimeline>;
  videoHints: ReadonlyMap<string, VideoSlotHint>;
};

type PhotoTileProps = {
  photo: Photo;
  index: number;
  duration: number;
  included: boolean;
  removable: boolean;
  disabled: boolean;
  t: Dictionary;
  videoHint?: VideoSlotHint;
  onReplace: (index?: number) => void;
  onRemove: (id: string) => void;
  onFrame: (id: string) => void;
};

function PhotoTile({ photo, index, duration, included, removable, disabled, t, videoHint, onReplace, onRemove, onFrame }: PhotoTileProps) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: photo.id,
    disabled,
  });
  const label = fill(t.photoTile, index + 1);
  const hintText = videoHint?.kind === 'trimmed'
    ? t.videoTrimmedHint.replace('{seconds}', videoHint.seconds)
    : videoHint?.kind === 'freeze' ? t.videoFreezeHint : undefined;
  const replaceLabel = fill(photo.videoOriginal || photo.motion ? t.replaceMediaItem : t.replacePhoto, index + 1);

  return (
    <article
      ref={setNodeRef}
      className={`${css.tile}${isDragging ? ` ${css.tileDragging}` : ''}`}
      style={{
        transform: transform ? `translate3d(${transform.x}px, ${transform.y}px, 0)` : undefined,
        transition,
      }}
      data-photo-index={index}
      data-omitted={!included || undefined}
    >
      <button
        type="button"
        className={css.replace}
        {...attributes}
        {...listeners}
        disabled={disabled}
        onClick={() => onReplace(index)}
        onContextMenu={event => event.preventDefault()}
        aria-label={`${replaceLabel}${included && hintText ? `. ${hintText}` : ''}`}
        title={t.replaceDragHelp}
      >
        {/* oxlint-disable-next-line nextjs/no-img-element -- the shell owns these local blob thumbnails. */}
        <img className={css.thumbnail} draggable={false} src={photo.thumb} alt="" />
        <span className={css.metadata}>
          <span className={css.dragHandle} aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 12 12" fill="currentColor" aria-hidden="true">
              <circle cx="3" cy="2" r="1" /><circle cx="9" cy="2" r="1" />
              <circle cx="3" cy="6" r="1" /><circle cx="9" cy="6" r="1" />
              <circle cx="3" cy="10" r="1" /><circle cx="9" cy="10" r="1" />
            </svg>
          </span>
          <span className={css.number}>{index + 1}</span>
          {(photo.videoOriginal || photo.motion) && <Icon name="play" filled className="mr-1 size-3" />}
        </span>
        {included
          ? <span className={css.duration}>{duration.toFixed(1)}s</span>
          : <span className={css.omitted}>{t.notIncluded}</span>}
        {included && hintText && <span className={css.videoHint} data-testid="video-timing-hint" data-kind={videoHint?.kind} title={hintText}>{hintText}</span>}
      </button>

      <button
        type="button"
        className={css.frame}
        disabled={disabled}
        onClick={() => onFrame(photo.id)}
        aria-label={t.adjustComposition.replace("{label}", label)}
        title={t.compositionTitle}
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14M10 14l4-4" />
        </svg>
      </button>

      {removable && (
        <button
          type="button"
          className={css.remove}
          disabled={disabled}
          onClick={() => onRemove(photo.id)}
          aria-label={fill(photo.videoOriginal || photo.motion ? t.removeMediaItem : t.removePhoto, index + 1)}
          title={t.delete}
        >
          <Icon name="cross" className="size-4" />
        </button>
      )}
    </article>
  );
}

function LiftedTile({ photo, index, duration, included, t, videoHint }: {
  photo: Photo;
  index: number;
  duration: number;
  included: boolean;
  t: Dictionary;
  videoHint?: VideoSlotHint;
}) {
  const hintText = videoHint?.kind === 'trimmed'
    ? t.videoTrimmedHint.replace('{seconds}', videoHint.seconds)
    : videoHint?.kind === 'freeze' ? t.videoFreezeHint : undefined;
  return (
    <div className={css.liftedTile} aria-hidden="true" data-omitted={!included || undefined}>
      {/* oxlint-disable-next-line nextjs/no-img-element -- already decoded local thumbnail. */}
      <img src={photo.thumb} alt="" draggable={false} />
      <span className={css.metadata}>
        <span className={css.number}>{index + 1}</span>
          {(photo.videoOriginal || photo.motion) && <Icon name="play" filled className="mr-1 size-3" />}
      </span>
      {included ? <span className={css.duration}>{duration.toFixed(1)}s</span> : <span className={css.omitted}>{t.notIncluded}</span>}
      {included && hintText && <span className={css.videoHint} data-kind={videoHint?.kind}>{hintText}</span>}
    </div>
  );
}

export default function PhotoGrid({ t, samplePreview, photos, included, minimum, lockAtMinimum, disabled, onReplace, onReorder, onRemove, onFrame, onAdd, canAdd, spans, videoHints }: PhotoGridProps) {
  const [dragging, setDragging] = useState<string | null>(null);
  const ids = useMemo(() => photos.map(photo => photo.id), [photos]);
  const durations = useMemo(() => {
    const totals = new Map<string, number>();
    for (const span of spans) totals.set(span.id, (totals.get(span.id) ?? 0) + span.end - span.start);
    return totals;
  }, [spans]);
  const { grid, sensors, accessibility } = usePhotoDrag<HTMLUListElement>(t, ids);
  const held = photos.find(photo => photo.id === dragging);
  const vacancies = Math.max(0, minimum - photos.length);

  function drop({ active, over }: DragEndEvent) {
    setDragging(null);
    if (over && active.id !== over.id) onReorder(String(active.id), String(over.id));
  }

  return (
    <DndContext
      id="photo-grid"
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={({ active }) => setDragging(String(active.id))}
      onDragEnd={drop}
      onDragCancel={() => setDragging(null)}
      accessibility={accessibility}
    >
      {(spans.length > durations.size || spans.some(span => span.lane > 0)) && (
        <p className={css.durationHint}>{t.mediaDurationNote}</p>
      )}
      <p className={css.guidance}>{t.reorderHint} · {samplePreview ? t.trialMediaHint : t.batchReplaceHelp}</p>
      <ul ref={grid} className={css.grid} aria-label={t.photos}>
        <SortableContext items={ids} strategy={rectSortingStrategy}>
          {photos.map((photo, index) => (
            <li className={css.sortableItem} key={photo.id}>
              <PhotoTile
                photo={photo}
                index={index}
                duration={(durations.get(photo.id) ?? 0) / FPS}
                included={included.has(index)}
                videoHint={videoHints.get(photo.id)}
                removable={!lockAtMinimum || photos.length > minimum}
                disabled={disabled}
                t={t}
                onReplace={onReplace}
                onRemove={onRemove}
                onFrame={onFrame}
              />
            </li>
          ))}
        </SortableContext>

        {Array.from({ length: vacancies }, (_, offset) => {
          const number = photos.length + offset + 1;
          return (
            <li key={`vacancy-${number}`} className={css.sortableItem}>
              <button
                type="button"
                className={css.vacancy}
                disabled={disabled || !canAdd}
                onClick={onAdd}
                data-empty-slot={number}
                aria-label={t.fillSlot.replace("{n}", String(number))}
                title={t.addPhotos}
              >
                <span className={css.vacancyNumber}>{number}</span>
                <Icon name="plus" className={css.vacancyIcon} />
              </button>
            </li>
          );
        })}

        {canAdd && (
          <li className={css.sortableItem}>
            <button
              type="button"
              className={css.addTile}
              disabled={disabled}
              onClick={onAdd}
              aria-label={t.addPhotos}
              title={t.addPhotos}
            >
              <Icon name="plus" className={css.addIcon} />
              <span>{t.addPhotos}</span>
            </button>
          </li>
        )}
      </ul>

      <DragOverlay>
        {held && (
          <LiftedTile
            photo={held}
            index={photos.indexOf(held)}
            duration={(durations.get(held.id) ?? 0) / FPS}
            included={included.has(photos.indexOf(held))}
            videoHint={videoHints.get(held.id)}
            t={t}
          />
        )}
      </DragOverlay>
    </DndContext>
  );
}
