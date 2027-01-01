import { useCallback, useEffect, useRef, useState } from 'react';
import { MAX_PHOTOS } from '../../core/timeline';
import { hevcFailureNames, ingestFiles, warmPhotoImport } from '../../media/photo-pipeline';
import { StorageError } from '../../storage/history';
import { clearMediaLibrary, loadMediaLibrary, saveMediaLibrary } from '../../storage/media-library';
import type { Photo } from '../../ui/editor-state';

export type MediaLibraryNotice = {
  id: number;
  kind: 'unreadable' | 'truncated';
  count: number;
};

/** Owns the device-local media library independent of any single project draft. */
export function useMediaLibrary(onHevcFailure: (names: string[]) => void) {
  const [items, setItems] = useState<readonly Photo[]>([]);
  const [ready, setReady] = useState(false);
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<StorageError['reason'] | null>(null);
  const [notice, setNotice] = useState<MediaLibraryNotice | null>(null);
  const [removed, setRemoved] = useState<{ photo: Photo; index: number } | null>(null);

  const itemsRef = useRef<readonly Photo[]>(items);
  itemsRef.current = items;
  const removedRef = useRef<{ photo: Photo; index: number } | null>(removed);
  removedRef.current = removed;
  const reading = useRef<AbortController | null>(null);
  const saveQueue = useRef<Promise<void>>(Promise.resolve());
  const writeEpoch = useRef(0);
  const nextNoticeId = useRef(1);

  const persist = useCallback((next: readonly Photo[]) => {
    const epoch = ++writeEpoch.current;
    saveQueue.current = saveQueue.current
      .catch(() => {})
      .then(async () => {
        if (epoch !== writeEpoch.current) return;
        await saveMediaLibrary(next);
        if (epoch === writeEpoch.current) setError(null);
      })
      .catch((err: unknown) => {
        console.warn(err);
        if (epoch === writeEpoch.current) {
          setError(err instanceof StorageError ? err.reason : 'failed');
        }
      });
  }, []);

  useEffect(() => {
    let live = true;
    void loadMediaLibrary()
      .then((loaded) => {
        if (!live) return;
        const hydrated: Photo[] = loaded.map((asset) => ({
          ...asset,
          thumb: URL.createObjectURL(asset.small),
        }));
        itemsRef.current = hydrated;
        setItems(hydrated);
        setReady(true);
      })
      .catch((err: unknown) => {
        console.warn(err);
        if (!live) return;
        setError(err instanceof StorageError ? err.reason : 'unavailable');
        setReady(true);
      });
    return () => {
      live = false;
      reading.current?.abort();
      reading.current = null;
      for (const item of itemsRef.current) URL.revokeObjectURL(item.thumb);
      if (removedRef.current) URL.revokeObjectURL(removedRef.current.photo.thumb);
    };
  }, []);

  useEffect(() => {
    if (!removed) return;
    const removedPhoto = removed.photo;
    return () => {
      if (!itemsRef.current.some((item) => item.id === removedPhoto.id)) {
        URL.revokeObjectURL(removedPhoto.thumb);
      }
    };
  }, [removed]);

  const addFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0 || reading.current) return;
      const existingCount = itemsRef.current.length;
      if (existingCount >= MAX_PHOTOS) {
        setNotice({ id: nextNoticeId.current++, kind: 'truncated', count: MAX_PHOTOS });
        return;
      }
      const controller = new AbortController();
      reading.current = controller;
      setImporting(true);
      setNotice(null);
      setRemoved(null);
      const total = Math.min(files.length, MAX_PHOTOS - existingCount);
      setProgress({ done: 0, total });
      warmPhotoImport();

      const pending: Photo[] = [];
      let pendingDone = 0;
      let timer: ReturnType<typeof setTimeout> | null = null;
      let closed = false;

      const flush = () => {
        if (timer !== null) clearTimeout(timer);
        timer = null;
        if (closed || (pendingDone === 0 && pending.length === 0)) return;
        const done = pendingDone;
        pendingDone = 0;
        const batch = pending.splice(0);
        if (batch.length > 0) {
          const next = [...itemsRef.current, ...batch];
          itemsRef.current = next;
          setItems(next);
        }
        if (done > 0) setProgress({ done, total });
      };

      try {
        const { failed, truncated } = await ingestFiles(files, {
          limit: MAX_PHOTOS,
          existingCount,
          distinct: false,
          signal: controller.signal,
          onProgress: (done, _total, asset) => {
            if (closed) return;
            if (asset) {
              pending.push({ ...asset, thumb: URL.createObjectURL(asset.small), caption: '' });
            }
            pendingDone = done;
            if (timer === null) timer = setTimeout(flush, 80);
          },
        });
        flush();
        closed = true;
        persist(itemsRef.current);
        const hevc = hevcFailureNames(failed);
        if (hevc.length) onHevcFailure(hevc);
        if (failed.length > hevc.length) {
          setNotice({ id: nextNoticeId.current++, kind: 'unreadable', count: failed.length - hevc.length });
        } else if (truncated > 0) {
          setNotice({ id: nextNoticeId.current++, kind: 'truncated', count: MAX_PHOTOS });
        }
      } catch (err) {
        flush();
        closed = true;
        if (itemsRef.current.length > existingCount) persist(itemsRef.current);
        if (!controller.signal.aborted) console.warn(err);
      } finally {
        if (timer !== null) clearTimeout(timer);
        if (reading.current === controller) {
          reading.current = null;
          setImporting(false);
          setProgress(null);
        }
      }
    },
    [persist, onHevcFailure],
  );

  const cancelImport = useCallback(() => {
    reading.current?.abort();
    reading.current = null;
    setImporting(false);
    setProgress(null);
  }, []);

  const reorder = useCallback(
    (fromId: string, toId: string) => {
      const current = itemsRef.current;
      const from = current.findIndex((item) => item.id === fromId);
      const to = current.findIndex((item) => item.id === toId);
      if (from < 0 || to < 0 || from === to) return;
      const next = [...current];
      next.splice(to, 0, ...next.splice(from, 1));
      itemsRef.current = next;
      setItems(next);
      persist(next);
    },
    [persist],
  );

  const moveBy = useCallback(
    (id: string, delta: -1 | 1) => {
      const current = itemsRef.current;
      const from = current.findIndex((item) => item.id === id);
      const to = from + delta;
      if (from < 0 || to < 0 || to >= current.length) return;
      const next = [...current];
      next.splice(to, 0, ...next.splice(from, 1));
      itemsRef.current = next;
      setItems(next);
      persist(next);
    },
    [persist],
  );

  const remove = useCallback(
    (id: string) => {
      const current = itemsRef.current;
      const index = current.findIndex((item) => item.id === id);
      if (index < 0) return;
      const photo = current[index]!;
      const next = current.filter((item) => item.id !== id);
      itemsRef.current = next;
      setItems(next);
      setRemoved({ photo, index });
      persist(next);
    },
    [persist],
  );

  const undoRemove = useCallback(() => {
    const entry = removedRef.current;
    if (!entry) return;
    const next = [...itemsRef.current];
    next.splice(Math.min(entry.index, next.length), 0, entry.photo);
    itemsRef.current = next;
    setItems(next);
    setRemoved(null);
    persist(next);
  }, [persist]);

  const expireRemoval = useCallback(() => {
    setRemoved(null);
  }, []);

  const dismissNotice = useCallback(() => {
    setNotice(null);
  }, []);

  const clearAll = useCallback(() => {
    reading.current?.abort();
    reading.current = null;
    setImporting(false);
    setProgress(null);
    for (const item of itemsRef.current) URL.revokeObjectURL(item.thumb);
    itemsRef.current = [];
    setItems([]);
    setRemoved(null);
    setNotice(null);
    const epoch = ++writeEpoch.current;
    saveQueue.current = saveQueue.current
      .catch(() => {})
      .then(async () => {
        if (epoch !== writeEpoch.current) return;
        await clearMediaLibrary();
        if (epoch === writeEpoch.current) setError(null);
      })
      .catch((err: unknown) => {
        console.warn(err);
        if (epoch === writeEpoch.current) setError(err instanceof StorageError ? err.reason : 'failed');
      });
  }, []);

  /** Produces fresh thumbnail URLs owned independently by an editor session. */
  const cloneForEditor = useCallback((): Photo[] => {
    return itemsRef.current.map((item) => ({
      ...item,
      thumb: URL.createObjectURL(item.small),
    }));
  }, []);

  return {
    items,
    ready,
    importing,
    progress,
    error,
    notice,
    removed,
    addFiles,
    cancelImport,
    reorder,
    moveBy,
    remove,
    undoRemove,
    expireRemoval,
    dismissNotice,
    clearAll,
    cloneForEditor,
  };
}
