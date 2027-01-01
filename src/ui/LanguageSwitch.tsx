import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { LANGUAGE_KEY } from '../config/storage';
import { LANGUAGE_NAMES, LOCALE_PATH, LOCALES, type Locale } from '../core/locales';
import type { Dictionary } from '../i18n';
import Icon from './Icon';

const row = 'focus-inset flex min-h-11 w-full items-center justify-between gap-4 rounded-lg px-3 hover:bg-white/10 active:bg-white/15';

export default function LanguageSwitch({ t, locale, ready }: { t: Dictionary; locale: Locale; ready: boolean }) {
  const [open, setOpen] = useState(false);
  const nav = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function dismiss(event: Event) {
      if (!nav.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('focusin', dismiss);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('focusin', dismiss);
    };
  }, [open]);

  function choose(next: Locale | null) {
    try {
      if (next) localStorage.setItem(LANGUAGE_KEY, next);
      else localStorage.removeItem(LANGUAGE_KEY);
    } catch {
      // Still navigate when the browser blocks storage.
    }
    setOpen(false);
    if (next === locale) trigger.current?.focus();
    else location.assign((next ? LOCALE_PATH[next] : '/') + location.search + location.hash);
  }

  function navigate(event: KeyboardEvent<HTMLButtonElement>) {
    if (open && event.key === 'Escape') {
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const down = event.key === 'ArrowDown';
    const buttons = Array.from(list.current!.querySelectorAll('button'));
    const at = buttons.indexOf(event.currentTarget);
    const next = down ? buttons[at + 1] ?? buttons[0] : buttons[at - 1] ?? buttons.at(-1);
    setOpen(true);
    requestAnimationFrame(() => next?.focus());
  }

  return (
    <nav ref={nav} aria-label={t.language} className="relative z-20 shrink-0 text-sm font-semibold">
      <button
        ref={trigger}
        disabled={!ready}
        onKeyDown={navigate}
        type="button"
        aria-expanded={open}
        aria-controls="languages"
        className="focus-inset flex h-11 items-center gap-1.5 rounded-lg px-3 hover:bg-white/10 aria-expanded:bg-white/10"
        onClick={() => setOpen(!open)}
      >
        <Icon name="globe" className="size-[18px]" />
        <span className="max-[440px]:sr-only">{LANGUAGE_NAMES[locale]}</span>
        <Icon name="chevronRight" className={`size-3.5 ${open ? '-rotate-90' : 'rotate-90'}`} />
      </button>
      <div
        id="languages"
        ref={list}
        hidden={!open}
        className="absolute top-full right-1 mt-1 max-h-[70dvh] w-max min-w-48 overflow-auto rounded-xl border border-kit-line bg-kit-surface-2 p-1 shadow-xl shadow-black/50"
      >
        {LOCALES.map((id) => (
          <button
            key={id}
            onKeyDown={navigate}
            type="button"
            lang={id}
            aria-current={id === locale ? 'page' : undefined}
            className={row}
            onClick={() => choose(id)}
          >
            {LANGUAGE_NAMES[id]}
            {id === locale && <Icon name="check" className="size-4" />}
          </button>
        ))}
        <div className="mt-1 border-t border-kit-line pt-1">
          <button type="button" onKeyDown={navigate} className={`${row} font-normal text-kit-text-2`} onClick={() => choose(null)}>
            {t.browserLanguage}
          </button>
        </div>
      </div>
    </nav>
  );
}
