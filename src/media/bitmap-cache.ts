import { untilAborted } from '../core/abort';
import type { AssetLookup, AssetProvider, AssetReq, PhotoId, Tier } from '../templates/contract';

/** Decoded large photos and cut-outs kept at once: up to 4 in one frame and 4 prefetched. */
const LARGE_LIMIT = 8;

const keyOf = (id: PhotoId, tier: Tier, sample?: number) =>
  sample === undefined ? `${tier}:${id}` : `V${sample}:${id}`;

/**
 * Decodes the tiers on demand. Small bitmaps stay until their photo leaves; the others are dropped,
 * oldest use first.
 */
export class BitmapCache implements AssetProvider {
  /** A Map iterates in insertion order, so re-inserting on use makes it the LRU list. */
  private entries = new Map<string, Promise<ImageBitmap>>();

  constructor(private blobOf: (id: PhotoId, tier: Tier, sample?: number) => Blob) {}

  private load({ id, tier, sample }: AssetReq) {
    const key = keyOf(id, tier, sample);
    let bitmap = this.entries.get(key);
    if (bitmap) this.entries.delete(key);
    else {
      const decoding = createImageBitmap(this.blobOf(id, tier, sample));
      // A failed decode is not kept: the next frame asks again.
      decoding.catch(() => {
        if (this.entries.get(key) === decoding) this.entries.delete(key);
      });
      bitmap = decoding;
    }
    this.entries.set(key, bitmap);
    this.evict(sample === undefined ? undefined : id);
    return bitmap;
  }

  private evict(clip?: PhotoId) {
    if (clip) {
      // Three panels can show different instants of the same video.
      const frames = [...this.entries.keys()].filter((key) => key.startsWith('V') && key.endsWith(':' + clip));
      for (const key of frames.slice(0, -3)) this.drop(key);
    }
    const large = [...this.entries.keys()].filter((key) => !key.startsWith('S:') && !key.startsWith('V'));
    for (const key of large.slice(0, -LARGE_LIMIT)) this.drop(key);
  }

  private drop(key: string) {
    void this.entries.get(key)?.then(
      (bitmap) => bitmap.close(),
      () => {},
    );
    this.entries.delete(key);
  }

  /** A decode may never settle, so the wait for it ends with the signal. */
  async ensure(reqs: readonly AssetReq[], signal?: AbortSignal): Promise<AssetLookup> {
    const found = new Map<string, ImageBitmap>();
    const all = Promise.all(reqs.map(async (req) => {
      const bitmap = await this.load(req);
      found.set(keyOf(req.id, req.tier, req.sample), bitmap);
    }));
    try {
      await (signal ? untilAborted(all, signal) : all);
    } catch (error) {
      // A decode given up on is not kept either: the next ask must not wait on it again.
      if (signal?.aborted) {
        for (const { id, tier, sample } of reqs) if (!found.has(keyOf(id, tier, sample))) this.drop(keyOf(id, tier, sample));
      }
      throw error;
    }
    // Single-sample templates use the two-argument lookup. Resolve its default
    // in request order so asynchronous decode order can never change a frame.
    for (const { id, tier, sample } of reqs) {
      if (sample !== undefined && !found.has(keyOf(id, tier))) {
        found.set(keyOf(id, tier), found.get(keyOf(id, tier, sample))!);
      }
    }
    return (id, tier, sample) => found.get(keyOf(id, tier, sample))!;
  }

  prefetch(reqs: readonly AssetReq[]) {
    // A failure surfaces when `ensure` asks for the same photo.
    for (const req of reqs) void this.load(req).catch(() => {});
  }

  /** Closes the bitmaps of every other photo. */
  retain(ids: ReadonlySet<PhotoId>) {
    for (const key of this.entries.keys()) if (!ids.has(key.slice(key.indexOf(':') + 1))) this.drop(key);
  }

  clear() {
    for (const key of this.entries.keys()) this.drop(key);
  }
}
