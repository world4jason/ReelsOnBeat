import { untilAborted } from '../core/abort';
import type { AssetLookup, AssetProvider, AssetReq, PhotoId, Tier } from '../templates/contract';
import { exportStillBitmap } from './photo-pipeline';
import { ExportVideoFrameReader } from './export-video-frames';
import { VideoFrameReader } from './video-frames';

/** Decoded large photos and cut-outs kept at once: up to 4 in one frame and 4 prefetched. */
const LARGE_LIMIT = 8;
// A 187-item edit can otherwise retain more than 120 MiB of decoded thumbnails.
const PREVIEW_THUMB_LIMIT = 12;
/** Decoded video frames share one global budget across every uploaded clip. */
const VIDEO_BITMAP_LIMIT = 2;
/** At most two idle video demuxers/decoders are retained between frames. */
const VIDEO_READER_LIMIT = 2;

type SourceVideo = { framing?: { zoom?: number }; videoOriginal?: Blob; videoSamples?: number; videoSeconds?: number };

const keyOf = (id: PhotoId, tier: Tier, sample?: number) =>
  sample === undefined ? `${tier}:${id}` : `V${sample}:${id}`;

/**
 * Decodes still-image tiers and video samples on demand. Preview readers stay small; export
 * readers decode from the retained source at the requested output's short-edge resolution.
 */
export class BitmapCache implements AssetProvider {
  /** A Map iterates in insertion order, so re-inserting on use makes it the LRU list. */
  private entries = new Map<string, Promise<ImageBitmap>>();
  private readers = new Map<PhotoId, { source: Blob; samples: number; seconds: number; reader: VideoFrameReader | ExportVideoFrameReader }>();
  private currentKeys?: ReadonlySet<string>;
  private currentIds?: ReadonlySet<PhotoId>;
  private upcomingKeys = new Set<string>();
  private upcomingIds = new Set<PhotoId>();
  private obsoleteReaders = new Set<PhotoId>();

  constructor(
    private readonly blobOf: (id: PhotoId, tier: Tier, sample?: number) => Blob,
    private readonly sourceOf?: (id: PhotoId) => SourceVideo | undefined,
    private readonly quality?: number,
  ) {}

  private readerFor(id: PhotoId, source: SourceVideo, protectedIds: ReadonlySet<PhotoId>) {
    const video = source.videoOriginal!;
    const samples = source.videoSamples!;
    const seconds = source.videoSeconds!;
    const existing = this.readers.get(id);
    if (existing && existing.source === video && existing.samples === samples && existing.seconds === seconds) {
      this.readers.delete(id);
      this.readers.set(id, existing);
      return existing.reader;
    }
    if (existing) {
      existing.reader.close();
      this.readers.delete(id);
      this.obsoleteReaders.delete(id);
    }
    const reader = this.quality === undefined
      ? new VideoFrameReader(video, samples, seconds)
      : new ExportVideoFrameReader(video, samples, seconds, this.quality);
    this.readers.set(id, { source: video, samples, seconds, reader });
    this.evictReaders(protectedIds);
    return reader;
  }

  private evictReaders(protectedIds: ReadonlySet<PhotoId>) {
    for (const [id, item] of this.readers) {
      if (!this.obsoleteReaders.has(id) || protectedIds.has(id) || item.reader.busy) continue;
      item.reader.close();
      this.readers.delete(id);
      this.obsoleteReaders.delete(id);
    }
    const limit = this.quality === undefined ? VIDEO_READER_LIMIT : 2;
    if (this.readers.size <= limit) return;
    for (const [id, item] of this.readers) {
      if (this.readers.size <= limit) break;
      if (protectedIds.has(id) || item.reader.busy) continue;
      item.reader.close();
      this.readers.delete(id);
      this.obsoleteReaders.delete(id);
    }
  }

  private async load(req: AssetReq, protectedKeys: ReadonlySet<string>, protectedIds: ReadonlySet<PhotoId>, signal?: AbortSignal, prefetch = false) {
    const key = keyOf(req.id, req.tier, req.sample);
    let bitmap = this.entries.get(key);
    if (bitmap) {
      this.entries.delete(key);
    } else {
      const decoding = (async (): Promise<ImageBitmap> => {
        const source = req.sample === undefined ? undefined : this.sourceOf?.(req.id);
        if (source?.videoOriginal && source.videoSamples !== undefined && source.videoSeconds !== undefined) {
          const isUpcoming = prefetch
            ? (sample: number) => this.upcomingKeys.has(keyOf(req.id, req.tier, sample))
            : undefined;
          return this.readerFor(req.id, source, protectedIds).getFrame(req.sample!, signal, isUpcoming);
        }
        const blob = this.blobOf(req.id, req.tier, req.sample);
        if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
        if (this.quality && req.sample === undefined && req.tier !== 'S') {
          return exportStillBitmap(blob, this.quality, this.sourceOf?.(req.id)?.framing?.zoom ?? 1);
        }
        return createImageBitmap(blob);
      })();
      // A failed decode is not kept: the next frame asks again.
      decoding.catch(() => {
        if (this.entries.get(key) === decoding) this.entries.delete(key);
      });
      bitmap = decoding;
    }
    this.entries.set(key, bitmap);
    this.evict(protectedKeys);
    return bitmap;
  }

  private evict(protectedKeys: ReadonlySet<string> = new Set()) {
    let videos = 0;
    for (const [key] of this.entries) if (key.startsWith('V')) videos++;
    for (const [key] of this.entries) {
      // Export bitmaps can be 32 MiB each. Keep the current and next
      // sample, plus any simultaneous layers requested by the template.
      if (videos <= (this.quality === undefined ? VIDEO_BITMAP_LIMIT : 2)) break;
      if (!key.startsWith('V') || protectedKeys.has(key)) continue;
      this.drop(key);
      videos--;
    }
    if (this.quality === undefined && this.entries.size > PREVIEW_THUMB_LIMIT) {
      const thumbs = [...this.entries.keys()].filter(key => key.startsWith('S:'));
      let excess = thumbs.length - PREVIEW_THUMB_LIMIT;
      for (const key of thumbs) {
        if (excess <= 0) break;
        if (protectedKeys.has(key)) continue;
        this.drop(key);
        excess--;
      }
    }
    const large = [...this.entries.keys()].filter((key) => !key.startsWith('S:') && !key.startsWith('V'));
    for (const key of large.slice(0, Math.max(0, large.length - LARGE_LIMIT))) {
      if (!protectedKeys.has(key)) this.drop(key);
    }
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
    const currentKeys = new Set(reqs.map(({ id, tier, sample }) => keyOf(id, tier, sample)));
    const currentIds = new Set(reqs.filter(({ id, sample }) => sample !== undefined && !!this.sourceOf?.(id)?.videoOriginal).map(({ id }) => id));
    this.currentKeys = currentKeys;
    this.currentIds = currentIds;
    // Keep a prefetch alive until it becomes current or the next draw replaces it.
    const protectedKeys = new Set([...currentKeys, ...this.upcomingKeys]);
    const protectedIds = new Set([...currentIds, ...this.upcomingIds]);
    const all = Promise.all(reqs.map(async (req) => {
      const bitmap = await this.load(req, protectedKeys, protectedIds, signal);
      found.set(keyOf(req.id, req.tier, req.sample), bitmap);
    }));
    void all.finally(() => this.evictReaders(protectedIds)).catch(() => {});
    try {
      await (signal ? untilAborted(all, signal) : all);
    } catch (error) {
      // A decode given up on is not kept: the next ask must not wait on it again.
      if (signal?.aborted) {
        for (const { id, tier, sample } of reqs) if (!found.has(keyOf(id, tier, sample))) this.drop(keyOf(id, tier, sample));
      }
      throw error;
    } finally {
      this.evict(protectedKeys);
      this.evictReaders(protectedIds);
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
    this.upcomingKeys = new Set(reqs.map(({ id, tier, sample }) => keyOf(id, tier, sample)));
    this.upcomingIds = new Set(reqs.map(({ id }) => id));
    const protectedKeys = new Set([...(this.currentKeys ?? []), ...this.upcomingKeys]);
    const protectedIds = new Set([...(this.currentIds ?? []), ...this.upcomingIds]);
    // A whole prefetch window may contain multiple samples from one source.
    // Keep the batch together, while letting a later window replace stale work.
    const preview = this.quality === undefined;
    // Called after drawing: release stale large stills and video frames, plus
    // idle decoders outside the current and prefetched window. Small images
    // can be reused across cuts within the thumbnail budget.
    for (const key of this.entries.keys()) {
      if (!key.startsWith('S:') && !protectedKeys.has(key)) this.drop(key);
    }
    for (const [id, item] of this.readers) {
      if (protectedIds.has(id) || item.reader.busy) continue;
      item.reader.close();
      this.readers.delete(id);
      this.obsoleteReaders.delete(id);
    }
    for (const req of reqs) void this.load(req, protectedKeys, protectedIds, undefined, preview)
      .finally(() => this.evictReaders(protectedIds)).catch(() => {});
  }

  /** Closes the bitmaps of every other photo. */
  retain(ids: ReadonlySet<PhotoId>) {
    const idInKey = (key: string) => key.slice(key.indexOf(':') + 1);
    for (const key of this.entries.keys()) if (!ids.has(idInKey(key))) this.drop(key);
    this.currentKeys = new Set([...(this.currentKeys ?? [])].filter((key) => ids.has(idInKey(key))));
    this.upcomingKeys = new Set([...this.upcomingKeys].filter((key) => ids.has(idInKey(key))));
    this.currentIds = new Set([...(this.currentIds ?? [])].filter((id) => ids.has(id)));
    this.upcomingIds = new Set([...this.upcomingIds].filter((id) => ids.has(id)));
    for (const id of this.readers.keys()) if (!ids.has(id)) this.obsoleteReaders.add(id);
    this.evictReaders(new Set());
  }

  clear() {
    for (const key of this.entries.keys()) this.drop(key);
    for (const item of this.readers.values()) item.reader.close();
    this.currentKeys = this.currentIds = undefined;
    this.upcomingKeys.clear();
    this.upcomingIds.clear();
    this.readers.clear();
    this.obsoleteReaders.clear();
  }
}
