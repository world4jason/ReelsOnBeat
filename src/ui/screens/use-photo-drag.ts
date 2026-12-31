import { type DndContextProps, KeyboardSensor, MouseSensor, TouchSensor, type UniqueIdentifier, useSensor, useSensors } from '@dnd-kit/core';
import { sortableKeyboardCoordinates } from '@dnd-kit/sortable';
import { useLayoutEffect, useRef } from 'react';
import { type Dictionary, fill } from '../../i18n';

export function usePhotoDrag<T extends HTMLElement = HTMLOListElement>(t: Dictionary, ids: readonly string[]) {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // A delay, so a swipe still scrolls the grid.
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    // Enter is left to the button, where it opens the caption.
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space', 'Enter'] },
    }),
  );
  const grid = useRef<T>(null);
  // The drag sensors measure tile positions at pointer-down. Only enable the
  // grid once its sheet has stopped moving, immediately with reduced motion.
  useLayoutEffect(() => {
    const tiles = grid.current;
    if (!tiles) return;
    const entrance = tiles.closest('[role="dialog"]')?.getAnimations() ?? [];
    if (!entrance.length) return;
    tiles.inert = true;
    tiles.setAttribute('aria-hidden', 'true');
    void Promise.allSettled(entrance.map(animation => animation.finished)).then(() => {
      tiles.inert = false;
      tiles.removeAttribute('aria-hidden');
    });
  }, []);
  const numberOf = (id: UniqueIdentifier) => ids.indexOf(String(id)) + 1;
  const accessibility: DndContextProps['accessibility'] = {
    screenReaderInstructions: { draggable: t.dragHelp },
    announcements: {
      onDragStart: ({ active }) => fill(t.dragStart, numberOf(active.id)),
      onDragOver: ({ over }) => (over ? fill(t.dragOver, numberOf(over.id)) : undefined),
      onDragEnd: ({ over }) => (over ? fill(t.dragEnd, numberOf(over.id)) : t.dragCancel),
      onDragCancel: () => t.dragCancel,
    },
  };
  return { grid, sensors, accessibility };
}
