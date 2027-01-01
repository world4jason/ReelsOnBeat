import { type ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { Dictionary } from '../../i18n';
import css from './editor.module.css';

export function dismissSheet(node: HTMLElement | null, finish: () => void) {
  if (!node || node.inert) return;
  node.inert = true;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    finish();
    return;
  }
  const exit = node.animate([{ transform: 'translateY(100%)' }], {
    duration: 150, easing: 'ease-out', fill: 'forwards',
  });
  exit.onfinish = finish;
  exit.oncancel = finish;
}

export function SheetHeader({ t, title, doneLabel, doneClassName, onDone, onCancel, onSwipeClose }: {
  t: Dictionary; title: ReactNode; doneLabel?: string; doneClassName?: string; onDone: () => void; onCancel?: () => void; onSwipeClose?: () => void;
}) {
  const start = useRef<number | null>(null);
  const done = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!done.current?.closest('[role="dialog"]')?.contains(document.activeElement)) {
      done.current?.focus({ preventScroll: true });
    }
  }, []);
  return (
    <div className={css.sheetHead}
      onPointerDown={e => {
        if (!(e.target as Element).closest('button')) {
          start.current = e.clientY;
          e.currentTarget.setPointerCapture(e.pointerId);
        }
      }}
      onPointerCancel={() => { start.current = null; }}
      onPointerUp={e => {
        if (start.current !== null && e.clientY - start.current > 55) (onSwipeClose ?? onDone)();
        start.current = null;
      }}>
      {onCancel ? <button type="button" onClick={onCancel}>{t.cancel}</button> : <span />}
      <h2>{title}</h2>
      <button ref={done} type="button" onClick={onDone} className={doneClassName}>{doneLabel ?? t.sheetDone}</button>
    </div>
  );
}

/** The existing editor is paused and inert underneath this panel. */
export function EditorSheet({ t, title, label, doneLabel, doneClassName, covered, onDone, onCancel, onSwipeClose, children, keyboard = false, centered = false }: {
  t: Dictionary; title: ReactNode; label: string; covered?: boolean; onDone: () => void;
  doneClassName?: string;
  children: ReactNode; keyboard?: boolean; centered?: boolean; onCancel?: () => void; onSwipeClose?: () => void; doneLabel?: string;
}) {
  const backdrop = useRef<HTMLDivElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const close = () => dismissSheet(sheet.current, onDone);
  const cancel = () => dismissSheet(sheet.current, onCancel ?? onDone);
  useEffect(() => {
    if (covered) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.isComposing && !e.defaultPrevented) cancel();
    };
    window.addEventListener('keydown', escape);
    return () => window.removeEventListener('keydown', escape);
  });
  useEffect(() => {
    // Keep Done and both inputs above the on-screen keyboard on mobile Safari.
    const viewport = window.visualViewport;
    const layer = backdrop.current;
    if (!keyboard || !viewport || !layer) return;
    const align = () => {
      layer.style.left = viewport.offsetLeft + 'px';
      layer.style.top = viewport.offsetTop + 'px';
      layer.style.width = viewport.width + 'px';
      layer.style.height = viewport.height + 'px';
      layer.style.right = 'auto';
      layer.style.bottom = 'auto';
    };
    align();
    viewport.addEventListener('resize', align);
    viewport.addEventListener('scroll', align);
    return () => {
      viewport.removeEventListener('resize', align);
      viewport.removeEventListener('scroll', align);
      layer.style.left = '';
      layer.style.top = '';
      layer.style.width = '';
      layer.style.height = '';
      layer.style.right = '';
      layer.style.bottom = '';
    };
  }, [keyboard]);
  const content = (
    <div ref={backdrop} className={css.backdrop} data-centered={centered || undefined} inert={covered} aria-hidden={covered || undefined}>
      <div ref={sheet} role="dialog" aria-modal="true" aria-label={label}
        className={css.sheet} data-keyboard={keyboard || undefined}>
        <SheetHeader t={t} title={title} doneLabel={doneLabel} doneClassName={doneClassName} onDone={close} onCancel={onCancel && cancel}
          onSwipeClose={onSwipeClose ? () => dismissSheet(sheet.current, onSwipeClose) : undefined} />
        {children}
      </div>
    </div>
  );
  return typeof document === 'undefined' ? content : createPortal(content, document.body);
}
