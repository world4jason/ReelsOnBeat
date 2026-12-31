import { STORAGE_NS } from '../config/storage';
import { LIMITS, sanitizeLine } from '../core/text';
import { FPS, MAX_PHOTOS } from '../core/timeline';
import { originalStillSource, restoreOriginalStillSource, type PhotoAsset } from '../media/photo-pipeline';
import { readVideoEdit, type PhotoFraming, type VideoEdit } from '../templates/contract';
import { StorageError } from './history';

const DB_NAME = `${STORAGE_NS}.media-library`;
const LIBRARY_ID = 'library';

export type StoredLibraryPhoto = PhotoAsset & { caption: string };

type LibraryItemMeta = {
  id: string;
  name: string;
  width: number;
  height: number;
  caption: string;
  videoSeconds?: number;
  videoEdit?: VideoEdit;
  framing?: PhotoFraming;
};

type LibraryMetaRecord = {
  v: 1;
  id: typeof LIBRARY_ID;
  updatedAt: number;
  items: readonly LibraryItemMeta[];
};

type StoredBytes = ArrayBuffer | Blob;

type AssetRow = {
  photoId: string;
  large: StoredBytes;
  small: StoredBytes;
  cutout?: StoredBytes;
  motion?: StoredBytes[];
  videoOriginal?: StoredBytes;
  videoOriginalType?: string;
  originalStill?: StoredBytes;
  originalStillType?: string;
  videoSamples?: number;
  videoSeconds?: number;
  detail?: Uint8Array;
};

const isText = (value: unknown): value is string => typeof value === 'string';
const isSize = (value: unknown): value is number => Number.isFinite(value) && (value as number) > 0;
const isStoredBytes = (value: unknown): value is StoredBytes => value instanceof Blob || value instanceof ArrayBuffer;
const storedBlob = (bytes: StoredBytes, type: string) => (bytes instanceof Blob ? bytes : new Blob([bytes], { type }));

const failure = (error: unknown) =>
  new StorageError((error as DOMException | null)?.name === 'QuotaExceededError' ? 'quota' : 'failed', error);

const blobStorageUnsupported = (error: unknown) =>
  error instanceof StorageError &&
  error.reason === 'failed' &&
  ['UnknownError', 'NotSupportedError', 'DataCloneError'].includes((error.cause as DOMException | null)?.name ?? '');

function parseMetaItem(value: unknown): LibraryItemMeta | null {
  const { id, name, width, height, caption, framing } = (value ?? {}) as Partial<Record<keyof LibraryItemMeta, unknown>>;
  if (!isText(id) || !isText(name) || !isText(caption) || !isSize(width) || !isSize(height)) return null;
  const videoSeconds = (value as { videoSeconds?: unknown } | null)?.videoSeconds;
  const videoEdit = readVideoEdit(
    (value as { videoEdit?: unknown } | null)?.videoEdit,
    isSize(videoSeconds) ? videoSeconds : undefined,
  );
  const point = framing as { x?: unknown; y?: unknown; zoom?: unknown } | undefined;
  const zoom = typeof point?.zoom === 'number' && Number.isFinite(point.zoom)
    ? Math.max(1, Math.min(5, point.zoom))
    : undefined;
  const parsedFraming =
    point && Number.isFinite(point.x) && Number.isFinite(point.y)
      ? {
          x: Math.max(0, Math.min(1, point.x as number)),
          y: Math.max(0, Math.min(1, point.y as number)),
          ...(zoom !== undefined && { zoom }),
        }
      : undefined;
  return {
    id,
    name,
    width,
    height,
    caption: sanitizeLine(caption, LIMITS.caption),
    ...(isSize(videoSeconds) && { videoSeconds }),
    ...(videoEdit && { videoEdit }),
    ...(parsedFraming && { framing: parsedFraming }),
  };
}

function parseMetaRecord(value: unknown): LibraryMetaRecord | null {
  const record = (value ?? {}) as Partial<Record<keyof LibraryMetaRecord, unknown>>;
  if (record.v !== 1 || record.id !== LIBRARY_ID || !Number.isFinite(record.updatedAt) || !Array.isArray(record.items)) {
    return null;
  }
  const seen = new Set<string>();
  const items: LibraryItemMeta[] = [];
  for (const raw of record.items) {
    const parsed = parseMetaItem(raw);
    if (!parsed || seen.has(parsed.id)) continue;
    seen.add(parsed.id);
    items.push(parsed);
    if (items.length >= MAX_PHOTOS) break;
  }
  return { v: 1, id: LIBRARY_ID, updatedAt: record.updatedAt as number, items };
}

function rowFor(asset: PhotoAsset): AssetRow {
  const { id, large, small, cutout, motion, videoOriginal, videoSamples, videoSeconds, detail } = asset;
  const originalStill = originalStillSource(asset);
  return {
    photoId: id,
    detail,
    ...(videoSeconds !== undefined && { videoSeconds }),
    ...(videoSamples !== undefined && { videoSamples }),
    large,
    small,
    ...(motion && { motion }),
    ...(videoOriginal && { videoOriginal }),
    ...(originalStill && { originalStill, originalStillType: originalStill.type }),
    ...(cutout && { cutout }),
  };
}

function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('meta', { keyPath: 'id' });
      request.result.createObjectStore('assets', { keyPath: 'photoId' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }).catch((error: unknown) => {
    throw new StorageError('unavailable', error);
  });
}

async function transact<T>(
  mode: IDBTransactionMode,
  run: (meta: IDBObjectStore, assets: IDBObjectStore) => () => T,
): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(['meta', 'assets'], mode);
      try {
        const answer = run(tx.objectStore('meta'), tx.objectStore('assets'));
        tx.oncomplete = () => resolve(answer());
        tx.onabort = () => reject(failure(tx.error));
      } catch (error) {
        tx.abort();
        reject(failure(error));
      }
    });
  } finally {
    db.close();
  }
}

let mediaBlobSupport: Promise<boolean> | undefined;
function canStoreMediaBlob() {
  return (mediaBlobSupport ??= transact('readwrite', (_meta, assets) => {
    const key = `__probe__${crypto.randomUUID()}`;
    const probe = assets.put({ photoId: key, probe: new Blob(['1']) });
    probe.onsuccess = () => {
      assets.delete(key);
    };
    return () => true;
  }).catch((error) => {
    if (blobStorageUnsupported(error)) return false;
    mediaBlobSupport = undefined;
    throw error;
  }));
}

function existingAssetIds(): Promise<Set<string>> {
  return transact('readonly', (_meta, assets) => {
    const request = assets.getAllKeys();
    return () => new Set(request.result.flatMap((key) => (typeof key === 'string' ? [key] : [])));
  });
}

/** Loads the persisted media pool in the user's chosen order. */
export function loadMediaLibrary(): Promise<StoredLibraryPhoto[]> {
  return transact('readonly', (meta, assets) => {
    const record = meta.get(LIBRARY_ID);
    const rows = assets.getAll();
    return () => {
      const parsed = parseMetaRecord(record.result);
      if (!parsed || parsed.items.length === 0) return [];
      const byId = new Map((rows.result as AssetRow[]).map((row) => [row.photoId, row]));
      const loaded: StoredLibraryPhoto[] = [];
      for (const item of parsed.items) {
        const row = byId.get(item.id);
        if (!(row && isStoredBytes(row.large) && isStoredBytes(row.small))) continue;
        const videoSeconds = isSize(item.videoSeconds)
          ? item.videoSeconds
          : isSize(row.videoSeconds)
            ? row.videoSeconds
            : isSize(row.videoSamples)
              ? row.videoSamples / FPS
              : Array.isArray(row.motion) && row.motion.length
                ? row.motion.length / FPS
                : undefined;
        const asset: StoredLibraryPhoto = {
          ...item,
          large: storedBlob(row.large, 'image/jpeg'),
          small: storedBlob(row.small, 'image/jpeg'),
          ...(Array.isArray(row.motion) && { motion: row.motion.map((frame) => storedBlob(frame, 'image/jpeg')) }),
          ...(isStoredBytes(row.videoOriginal) && {
            videoOriginal: storedBlob(row.videoOriginal, row.videoOriginalType || 'video/mp4'),
          }),
          ...(isSize(row.videoSamples) && { videoSamples: Math.max(1, Math.floor(row.videoSamples)) }),
          ...(videoSeconds !== undefined && { videoSeconds }),
          ...(row.detail instanceof Uint8Array && { detail: row.detail }),
          ...(isStoredBytes(row.cutout) && { cutout: storedBlob(row.cutout, 'image/png') }),
        };
        if (isStoredBytes(row.originalStill)) {
          restoreOriginalStillSource(asset, storedBlob(row.originalStill, row.originalStillType || 'image/jpeg'));
        }
        loaded.push(asset);
      }
      return loaded;
    };
  });
}

/** Saves the pool order and only writes newly added blobs while removing deleted ones. */
export async function saveMediaLibrary(items: readonly StoredLibraryPhoto[]): Promise<void> {
  const trimmed = items.slice(0, MAX_PHOTOS);
  const existing = await existingAssetIds();
  const newRows = trimmed.filter((item) => !existing.has(item.id)).map(rowFor);
  const metaRecord: LibraryMetaRecord = {
    v: 1,
    id: LIBRARY_ID,
    updatedAt: Date.now(),
    items: trimmed.map(({ id, name, width, height, caption, videoSeconds, videoEdit, framing }) => ({
      id,
      name,
      width,
      height,
      caption,
      ...(videoSeconds !== undefined && { videoSeconds }),
      ...(videoEdit && { videoEdit }),
      ...(framing && { framing }),
    })),
  };

  let writeFailure: StorageError | undefined;
  const commit = (records: AssetRow[]) =>
    transact('readwrite', (meta, assets) => {
      meta.put(metaRecord);
      const keysReq = assets.getAllKeys();
      keysReq.onerror = () => {
        try {
          keysReq.transaction?.abort();
        } catch {
          /* already complete */
        }
      };
      keysReq.onsuccess = () => {
        try {
          const wanted = new Set(trimmed.map((item) => item.id));
          const present = new Set<string>();
          for (const key of keysReq.result) {
            if (typeof key !== 'string') continue;
            present.add(key);
            if (!wanted.has(key)) assets.delete(key);
          }
          for (const row of records) {
            if (!present.has(row.photoId)) assets.put(row);
          }
        } catch (error) {
          writeFailure = failure(error);
          try {
            keysReq.transaction?.abort();
          } catch {
            /* already complete */
          }
        }
      };
      return () => {};
    });

  if (!newRows.length) {
    await commit(newRows);
    return;
  }
  if (await canStoreMediaBlob()) {
    try {
      await commit(newRows);
      return;
    } catch (error) {
      if (!blobStorageUnsupported(writeFailure ?? error)) throw writeFailure ?? error;
      mediaBlobSupport = Promise.resolve(false);
    }
  }
  const bytes = (value: StoredBytes) => (value instanceof Blob ? value.arrayBuffer() : value);
  for (const row of newRows) {
    const originalStillSharesLarge = row.originalStill === row.large;
    const large = await bytes(row.large);
    row.small = row.small === row.large ? large : await bytes(row.small);
    row.large = large;
    if (row.motion) row.motion = await Promise.all(row.motion.map(bytes));
    if (row.cutout) row.cutout = await bytes(row.cutout);
    if (row.videoOriginal instanceof Blob) {
      row.videoOriginalType = row.videoOriginal.type;
      row.videoOriginal = await row.videoOriginal.arrayBuffer();
    }
    if (row.originalStill) row.originalStill = originalStillSharesLarge ? large : await bytes(row.originalStill);
  }
  await commit(newRows);
}

export function clearMediaLibrary(): Promise<void> {
  return transact('readwrite', (meta, assets) => {
    meta.delete(LIBRARY_ID);
    assets.clear();
    return () => {};
  });
}
