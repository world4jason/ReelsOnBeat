const PATHS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1z',
  search: 'M10.8 18a7.2 7.2 0 1 1 0-14.4 7.2 7.2 0 0 1 0 14.4ZM16 16l5 5',
  book: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H12v17H6.5A2.5 2.5 0 0 0 4 22zM20 5.5A2.5 2.5 0 0 0 17.5 3H12v17h5.5A2.5 2.5 0 0 1 20 22z',
  sparkle: 'M10 3c1 6 2 8 8 9-6 1-7 3-8 9-1-6-2-8-8-9 6-1 7-3 8-9ZM19 2v5m-2.5-2.5h5M20 17v4m-2-2h4',
  copy: 'M9 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2ZM16 5V4a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2',
  folder: 'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18',
  tune: 'M3 6h5m4 0h9M3 12h11m4 0h3M3 18h4m4 0h10M8 6a2 2 0 1 0 4 0a2 2 0 1 0-4 0M14 12a2 2 0 1 0 4 0a2 2 0 1 0-4 0M7 18a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  speed: 'M3 18a10 10 0 1 1 18 0H3ZM12 15l5-7M6 11l1 1M11 7v1',
  shuffle: 'M3 6h2c6 0 7 12 12 12h4m-3-3 3 3-3 3M3 18h2q2 0 4-3m5-6q2-3 4-3h3m-3-3 3 3-3 3',
  reset: 'M3 9l5-5M3 9l5 5M4 9h10a6 6 0 1 1 0 12h-4',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z',
  check: 'M4 12l5 5L20 6',
  image: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM21 15l-5-5L5 21',
  play: 'M7 4.5l12 7.5-12 7.5z',
  save: 'M12 4v11M7 10.5l5 5 5-5M5 20h14',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M6 11h12a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1z',
  plus: 'M12 5v14M5 12h14',
  squares: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  cross: 'M6 6l12 12M18 6L6 18',
  chevronLeft: 'M15 5l-7 7 7 7',
  chevronRight: 'M9 5l7 7-7 7',
  share: 'M12 15V4M8 7.5L12 3.5l4 4M8 11H6a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-2',
  sound: 'M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12',
  muted: 'M11 5 6 9H3v6h3l5 4zM16 10l5 5M16 15l5-5',
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v5M12 8h.01',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.5 9.25a2.5 2.5 0 0 1 4.86.82c0 1.68-2.36 2.13-2.36 3.43M12 17h.01',
  star: 'M12 3.2l2.72 5.51 6.08.88-4.4 4.29 1.04 6.06L12 17.08l-5.44 2.86 1.04-6.06-4.4-4.29 6.08-.88z',
  bin: 'M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6.5 7l1 12a1 1 0 0 0 1 1h7a1 1 0 0 0 1-1l1-12M10 11v5M14 11v5',
};

export default function Icon({
  name,
  className = 'size-6',
  filled = false,
}: {
  name: keyof typeof PATHS;
  className?: string;
  /** Solid, in the text's colour, rather than an outline. */
  filled?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      data-icon={name}
      viewBox="0 0 24 24"
      className={`shrink-0 ${filled ? 'fill-current' : 'fill-none'} stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round] ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
