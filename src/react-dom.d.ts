/** `@types/react-dom` is not installed. These are the `react-dom` functions the site calls. */
declare module 'react-dom' {
  import type { ReactNode, ReactPortal } from 'react';
  export function preload(href: string, options: { as: 'font'; type: string; crossOrigin: 'anonymous' }): void;
  export function createPortal(children: ReactNode, container: Element | DocumentFragment, key?: string | null): ReactPortal;
}
