import { closestCenter, DndContext, type DragEndEvent } from '@dnd-kit/core';
import { arrayMove, horizontalListSortingStrategy, SortableContext, useSortable } from '@dnd-kit/sortable';
import { useState } from 'react';
import { type Dictionary, fill } from '../../i18n';
import { type PairGroups, pairLabel, splitPairs } from '../../templates/pair-groups';
import type { Photo } from '../editor-state';
import Icon from '../Icon';
import PhotoNumber from '../PhotoNumber';
import css from './editor.module.css';
import { EditorSheet } from './EditorSheet';
import { usePhotoDrag } from './use-photo-drag';

function Thumb({ photo }: { photo: Photo }) {
  // oxlint-disable-next-line nextjs/no-img-element -- a thumbnail from a local object URL
  return <img src={photo.thumb} alt="" draggable={false} className="size-full rounded-md object-cover [-webkit-touch-callout:none]" />;
}

function OrderedPhoto({ t, photo, number, final }: { t: Dictionary; photo: Photo; number: number; final: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: photo.id });
  return (
    <li ref={setNodeRef} className="relative size-20 shrink-0"
      style={{ transform: transform ? `translate3d(${transform.x}px, 0, 0)` : undefined, transition, zIndex: isDragging ? 1 : 0 }}>
      <button type="button" {...attributes} {...listeners}
        aria-label={fill(t.photoTile, number) + (final ? ' · ' + t.pairFinal : '')}
        className="size-full touch-manipulation rounded-md select-none">
        <Thumb photo={photo} />
        <PhotoNumber number={number} />
        {final && <span className="absolute inset-x-0 bottom-0 rounded-b-md bg-black/70 text-xs font-semibold text-white">
          {t.pairFinal}
        </span>}
      </button>
    </li>
  );
}

export default function PairSheet({ t, photos, initial, onDone, onCancel }: {
  t: Dictionary; photos: readonly Photo[]; initial?: PairGroups;
  onDone: (groups?: PairGroups) => void; onCancel: () => void;
}) {
  const [draft, setDraft] = useState(initial);
  const groups = draft ?? splitPairs(photos);
  const empty = groups.findIndex(group => !group.length);
  const [selected, select] = useState(Math.max(0, empty));
  const ids = groups[selected]!;
  const { grid, sensors, accessibility } = usePhotoDrag(t, ids);
  const months = t.monthNames.split(' ');
  const label = (i: number) => pairLabel(months, i);
  const byId = new Map(photos.map(photo => [photo.id, photo]));

  function moveHere(id: string) {
    setDraft(groups.map((group, i) => i === selected ? [...group, id] : group.filter(item => item !== id)));
    // Reveal the new final photo without scrolling away from the source thumbnails.
    requestAnimationFrame(() => grid.current?.scrollTo(grid.current.scrollWidth, 0));
  }

  function reorder({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const order = arrayMove([...ids], ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
    setDraft(groups.map((group, i) => i === selected ? order : group));
  }

  return (
    <EditorSheet t={t} label={t.pairGroups} title={t.pairGroups} onDone={() => onDone(draft)} onCancel={onCancel}>
      <div className={css.pairBody}>
        <div className="grid grid-cols-2 gap-1.5">
          {groups.map((group, i) => {
            const last = group.at(-1);
            return (
              <button key={i} type="button" aria-pressed={selected === i}
                onClick={() => { select(i); grid.current?.scrollTo(0, 0); }}
                className="flex items-center gap-2 rounded-lg bg-kit-surface-2 p-1.5 text-left aria-pressed:ring-2 aria-pressed:ring-kit-blue aria-pressed:ring-inset">
                <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-md">
                  {last ? <Thumb photo={byId.get(last)!} /> : <Icon name="plus" className="size-5 text-kit-blue" />}
                </span>
                <span className="text-xs font-semibold">
                  {label(i)}
                  <span className={last ? 'block font-normal text-kit-text-2' : 'block text-kit-blue'}>
                    {last ? fill(t.photoCount, group.length) : t.addPhotos}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="sticky top-0 z-10 bg-kit-surface pb-2">
          <div className="flex items-center justify-between gap-2">
            <strong>{label(selected)}</strong>
            <button type="button" className="text-sm font-semibold text-kit-blue" onClick={() => setDraft(undefined)}>
              {t.pairReset}
            </button>
          </div>
          {empty >= 0 && <output className="mb-2 block text-sm text-kit-blue">{t.pairMissing}</output>}
          <DndContext id="pair-order" sensors={sensors} accessibility={accessibility} collisionDetection={closestCenter} onDragEnd={reorder}>
            <SortableContext items={[...ids]} strategy={horizontalListSortingStrategy}>
              <ol ref={grid} aria-label={label(selected)} className="flex gap-1.5 overflow-x-auto">
                {ids.map((id, i) => {
                  const photo = byId.get(id)!;
                  return <OrderedPhoto key={id} t={t} photo={photo} number={photos.indexOf(photo) + 1} final={i === ids.length - 1} />;
                })}
              </ol>
            </SortableContext>
          </DndContext>
        </div>
        {!!ids.length && <p className="text-xs text-kit-text-2">{t.pairOrder}</p>}
        <h3 className="mt-4 mb-2 font-semibold">{t.pairMove}</h3>
        <div className="grid grid-cols-4 gap-1.5">
          {photos.map((photo, i) => {
            const source = groups.findIndex(group => group.includes(photo.id));
            return (
              <button type="button" key={photo.id} disabled={source === selected} onClick={() => moveHere(photo.id)}
                aria-label={fill(t.pairMovePhoto, i + 1) + ' · ' + label(source)}
                className="relative aspect-square rounded-md disabled:opacity-40">
                <Thumb photo={photo} />
                <PhotoNumber number={i + 1} />
                {source === selected && <span className="absolute inset-0 grid place-items-center rounded-md bg-black/40 text-white"><Icon name="check" /></span>}
              </button>
            );
          })}
        </div>
      </div>
    </EditorSheet>
  );
}
