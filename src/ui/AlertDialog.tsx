import { type ReactNode, useEffect, useId, useRef } from 'react';
import { unbroken } from './unbroken';
import css from './screens/editor.module.css';

/** One choice in an alert. */
export const ALERT_ROW = 'focus-inset h-12 border-t border-kit-line text-sm leading-[18px] active:bg-kit-line';

/**
 * A control to send the focus to when the one that had it is gone: the first of `names` that is on the page, marked
 * `data-return`.
 */
export const returnTarget = (...names: string[]) => {
  for (const name of names) {
    const matches = Array.from(document.querySelectorAll<HTMLElement>(`[data-return="${name}"]`));
    const visible = matches.find((node) => node.getClientRects().length > 0);
    if (visible) return visible;
    if (matches[0]) return matches[0];
  }
  return undefined;
};

/**
 * The alert over a dimmed page. A modal `<dialog>`, so the keyboard stays inside it, Escape cancels and the
 * page behind takes no tap. The focus starts on the question, so no choice looks already taken after a tap, and
 * Enter cannot throw anything away; Tab goes to the first button, so put the harmless choice first.
 * Open for as long as it is mounted.
 */
export default function AlertDialog({
  title,
  body,
  home,
  onCancel,
  children,
}: {
  /** A question with what follows from it, «…？…» or «…? …», is shown as two lines: the question, then the body. */
  title: string;
  body?: string;
  /**
   * Where the focus goes when the alert goes, asked then: the button that opened it or, if that has gone, the next
   * one to press. Safari does not focus a tapped button, so the browser cannot do this itself.
   */
  home: () => HTMLElement | null | undefined;
  onCancel: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const question = useRef<HTMLDivElement>(null);
  const back = useRef(home);
  back.current = home;
  const id = useId();
  const asked = title.search(/[？?]/) + 1;
  const heading = asked ? title.slice(0, asked) : title;
  const detail = body ?? (asked ? title.slice(asked).trimStart() : '');
  useEffect(() => {
    dialog.current!.showModal();
    question.current!.focus();
    return () => back.current()?.focus();
  }, []);

  return (
    <dialog
      ref={dialog}
      role="alertdialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={detail ? `${id}-body` : undefined}
      // Escape closes a dialog without a click.
      onClose={onCancel}
      className={css.alert}
    >
      {/* Chinese may break between any two characters. Here it breaks only where the words pause. */}
      <div ref={question} tabIndex={-1} className="quiet-focus px-6 pt-6 pb-5 break-keep wrap-anywhere">
        <h2 id={`${id}-title`} className="text-lg leading-[22px] font-semibold text-balance">
          {heading}
        </h2>
        {detail && (
          <p id={`${id}-body`} className="mt-1.5 text-sm leading-[18px] text-pretty text-kit-text-2">
            {unbroken(detail)}
          </p>
        )}
      </div>
      {children}
    </dialog>
  );
}
