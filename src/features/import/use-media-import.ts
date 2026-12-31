import { useEffect, useRef, type Dispatch, type MutableRefObject } from 'react';
import { fixedMusicPhotoCount } from '../../templates/fixed-music';
import { mediaLimit } from '../../core/timeline';
import { isRecap } from '../../templates/adjustments';
import { ingestFiles, warmPhotoImport } from '../../media/photo-pipeline';
import { templates } from '../../templates/registry';
import type { TemplateId } from '../../templates/contract';
import type { Action, EditorState, Photo } from '../../ui/editor-state';

type MediaImportOptions = {
  state: EditorState;
  dispatch: Dispatch<Action>;
  openingRef: MutableRefObject<number>;
  onAppended: (appended: boolean) => void;
  onCloseSheet: () => void;
  onResetQuality: () => void;
};

/** Owns file picking, progressive import updates, cancellation, and thumbnail cleanup. */
export function useMediaImport({ state, dispatch, openingRef, onAppended, onCloseSheet, onResetQuality }: MediaImportOptions) {
  const input = useRef<HTMLInputElement>(null);
  const wanted = useRef<TemplateId | undefined>(undefined);
  const replacement = useRef<number | 'all' | null>(null);
  const reading = useRef<AbortController | null>(null);
  const cleanupReading = useRef<(() => void) | null>(null);
  const currentState = useRef(state);
  currentState.current = state;

  useEffect(() => () => {
    reading.current?.abort();
    reading.current = null;
    cleanupReading.current?.();
    cleanupReading.current = null;
  }, []);

  function launchPicker(templateId?: TemplateId) {
    if (state.importStage === 'usable') return;
    wanted.current = templateId;
    replacement.current = null;
    if (input.current) input.current.multiple = true;
    input.current?.click();
    warmPhotoImport();
  }

  function launchReplacement(index?: number) {
    if (state.importStage === 'usable') return;
    wanted.current = undefined;
    replacement.current = index ?? 'all';
    if (input.current) {
      input.current.multiple = index === undefined;
      input.current.click();
    }
  }

  async function addFiles(files: File[], samplePreview = false) {
    if (files.length === 0 || reading.current) return;
    const controller = new AbortController();
    reading.current = controller;
    openingRef.current += 1;
    const target = replacement.current;
    replacement.current = null;
    const replacing = target !== null;
    const progressive = !replacing && state.photos.length === 0 && !samplePreview;
    const updates = new Map<number, Photo>();
    const existingCount = replacing ? 0 : state.photos.length;
    onAppended(existingCount > 0);
    onCloseSheet();
    const [seed] = crypto.getRandomValues(new Uint32Array(1));
    const selected = wanted.current ?? state.templateId;
    // Keep overflow clips available for reordering and deletion. Portal still
    // schedules exactly 27 items and confirms omissions before export.
    const fixedCount = selected === 'portal' && progressive ? undefined : fixedMusicPhotoCount(selected, state.adjustments[selected]?.variant);
    const limit = typeof target === 'number' ? 1 : Math.min(mediaLimit(selected), fixedCount ?? mediaLimit(selected));
    const total = Math.max(0, Math.min(files.length, limit - existingCount));
    if (state.photos.length === 0) onResetQuality();
    let hasReadableAsset = false;
    let hasReadableClip = false;
    const pendingPhotos: Photo[] = [];
    const thumbUrls = new Set<string>();
    let pendingDone = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let deliveredFirstProgress = false;
    let progressClosed = false;
    const clearProgressTimer = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    };
    const flushProgress = () => {
      clearProgressTimer();
      if (pendingDone === 0 || progressClosed) return;
      const done = pendingDone;
      pendingDone = 0;
      const photos = pendingPhotos.splice(0);
      dispatch({ type: 'photosRead', done, photos });
      if (progressive) for (const photo of photos) thumbUrls.delete(photo.thumb);
    };
    const discardProgress = () => {
      if (progressClosed) return;
      progressClosed = true;
      clearProgressTimer();
      pendingPhotos.length = 0;
      for (const thumb of thumbUrls) URL.revokeObjectURL(thumb);
      thumbUrls.clear();
    };
    const cleanup = () => {
      if (progressive) flushProgress();
      discardProgress();
    };
    cleanupReading.current = cleanup;
    dispatch({ type: 'ingestStarted', total, seed: seed!, progressive, templateId: progressive ? selected : undefined });
    try {
      const { failed, truncated, duplicates } = await ingestFiles(files, {
        limit, existingCount, distinct: selected === 'timeline',
        signal: controller.signal,
        onProgress: (done, _total, asset) => {
          if (progressClosed) return;
          if (asset) hasReadableAsset = true;
          if (asset?.videoSamples || asset?.motion?.length) hasReadableClip = true;
          const photo = asset && { ...asset, thumb: URL.createObjectURL(asset.small), caption: '' };
          if (photo) {
            thumbUrls.add(photo.thumb);
            pendingPhotos.push(photo);
            if (replacing) updates.set(typeof target === 'number' ? target : done - 1, photo);
          }
          pendingDone = done;
          if (!deliveredFirstProgress) {
            deliveredFirstProgress = true;
            flushProgress();
          } else if (timer === null) {
            timer = setTimeout(flushProgress, 90);
          }
        },
      });
      // Commit the final progress batch in the same turn as import completion.
      flushProgress();
      const templateId = !replacing && hasReadableAsset
        ? hasReadableClip && selected !== 'timeline' && !isRecap(selected) && !templates[selected].soundtrack
          ? 'portal'
          : selected
        : undefined;
      dispatch({ type: 'ingestFinished', failed: failed.length, truncated, duplicates, templateId, samplePreview, updates: replacing ? updates : undefined });
      for (const index of updates.keys()) {
        const before = state.photos[index];
        if (before) URL.revokeObjectURL(before.thumb);
      }
      progressClosed = true;
      clearProgressTimer();
      thumbUrls.clear();
      if (cleanupReading.current === cleanup) cleanupReading.current = null;
    } catch (error) {
      discardProgress();
      if (cleanupReading.current === cleanup) cleanupReading.current = null;
      if (!controller.signal.aborted) {
        dispatch({ type: 'ingestCancelled' });
        throw error;
      }
    } finally {
      if (reading.current === controller) reading.current = null;
    }
  }

  function cancelReading() {
    reading.current?.abort();
    reading.current = null;
    if (cleanupReading.current) cleanupReading.current();
    else for (const photo of currentState.current.incoming) URL.revokeObjectURL(photo.thumb);
    cleanupReading.current = null;
    dispatch({ type: 'ingestCancelled' });
  }

  function addSampleFiles(files: File[], templateId: TemplateId) {
    replacement.current = null;
    wanted.current = templateId;
    return addFiles(files, true);
  }

  return {
    input,
    launchPicker,
    launchReplacement,
    addFiles,
    addSampleFiles,
    cancelReading,
    isReading: () => reading.current !== null,
  };
}
