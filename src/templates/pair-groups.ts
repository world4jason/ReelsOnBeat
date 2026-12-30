import type { PhotoId } from './contract';

/** Six ordered lists of photo IDs, from January–February to November–December. */
export type PairGroups = readonly (readonly PhotoId[])[];

export function splitPairs(photos: readonly { id: PhotoId }[]): PairGroups {
  const ids = photos.map(photo => photo.id);
  const boundary = (i: number) => Math.floor(i * ids.length / 6);
  return Array.from({ length: 6 }, (_, i) => ids.slice(boundary(i), boundary(i + 1)));
}

export function pairLabel(months: readonly string[], pair: number) {
  return `${months[pair * 2]} – ${months[pair * 2 + 1]}`;
}

/** Ignore damaged preferences without losing the project or any of its photos. */
export function readPairGroups(raw: unknown, photos: readonly { id: PhotoId }[]): PairGroups | undefined {
  if (!Array.isArray(raw) || raw.length !== 6) return;
  const remaining = new Set(photos.map(photo => photo.id));
  for (const group of raw) {
    if (!Array.isArray(group)) return;
    for (const id of group) if (!remaining.delete(id)) return;
  }
  if (!remaining.size) return raw;
}
