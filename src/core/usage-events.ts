/** `open`: a template shown in the editor. `export`: a finished video. */
export const USAGE_EVENTS = ['open', 'export'] as const;
export type UsageEvent = (typeof USAGE_EVENTS)[number];
