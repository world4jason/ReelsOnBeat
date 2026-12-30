/** `@types/react-dom` is not installed. This is the one function of `react-dom` the site calls. */
declare module 'react-dom' {
  export function preload(href: string, options: { as: 'font'; type: string; crossOrigin: 'anonymous' }): void;
}
