import { useEffect, useRef, type Dispatch, type MutableRefObject } from 'react';
import { fixedPhotoCount } from '../../templates/media-requirements';
import { mediaLimit } from '../../core/timeline';
import { hevcFailureNames, ingestFiles, warmPhotoImport } from '../../media/photo-pipeline';
import { confirmStorageCapacity } from './confirm-storage-capacity';
import type { TemplateId } from '../../templates/contract';
import type { Locale } from '../../i18n';
import type { Action, EditorState, Photo } from '../../ui/editor-state';

type MediaImportOptions = {
  state: EditorState;
  locale: Locale;
  dispatch: Dispatch<Action>;
  openingRef: MutableRefObject<number>;
  onHevcFailure: (names: string[]) => void;
  onAppended: (appended: boolean) => void;
  onCloseSheet: () => void;
  onResetQuality: () => void;
};

/** Owns file picking, progressive import updates, cancellation, and thumbnail cleanup. */
export function useMediaImport({ state, locale, dispatch, openingRef, onHevcFailure, onAppended, onCloseSheet, onResetQuality }: MediaImportOptions) {
  const input = useRef<HTMLInputElement>(null);
  const wanted = useRef<TemplateId | undefined>(undefined);
  const replacement = useRef<number | 'all' | null>(null);
  const replacesTrial = useRef(false);
  const reading = useRef<AbortController | null>(null);
  const preflighting = useRef(false);
  const cleanupReading = useRef<(() => void) | null>(null);
  const currentState = useRef(state);
  currentState.current = state;

  useEffect(() => () => {
    reading.current?.abort();
    reading.current = null;
    cleanupReading.current?.();
    cleanupReading.current = null;
  }, []);

  function launchPicker(templateId?: TemplateId, replaceTrialMedia = false) {
    if (state.importStage === 'usable') return;
    wanted.current = templateId;
    replacement.current = null;
    replacesTrial.current = replaceTrialMedia;
    if (input.current) input.current.multiple = true;
    input.current?.click();
    warmPhotoImport();
  }

  function launchReplacement(index?: number) {
    if (state.importStage === 'usable') return;
    wanted.current = undefined;
    replacement.current = index ?? 'all';
    replacesTrial.current = false;
    if (input.current) {
      input.current.multiple = index === undefined;
      input.current.click();
    }
  }

  async function addFiles(files: File[], samplePreview = false): Promise<boolean> {
    if (files.length === 0 || reading.current || preflighting.current) return false;
    const trialReplacement = state.samplePreview && !samplePreview && replacesTrial.current;
    // A real-media import always leaves trial mode as a complete replacement;
    // it must never leave any built-in sample behind, including batch replace.
    const target = trialReplacement ? null : replacement.current;
    const replacing = target !== null;
    const requestedTemplate = wanted.current;
    const selected = requestedTemplate ?? state.templateId;
    const fixedCount = selected !== 'portal' && (requestedTemplate || state.photos.length > 0)
      ? fixedPhotoCount(selected, state.adjustments[selected]?.variant)
      : undefined;
    const limit = typeof target === 'number' ? 1 : Math.min(mediaLimit(selected), fixedCount ?? mediaLimit(selected));
    const existingCount = replacing || trialReplacement ? 0 : state.photos.length;
    const total = Math.max(0, Math.min(files.length, limit - existingCount));
    preflighting.current = true;
    let confirmed: boolean;
    try {
      confirmed = await confirmStorageCapacity(files.slice(0, total), locale);
    } finally {
      preflighting.current = false;
    }
    if (!confirmed) {
      replacement.current = null;
      wanted.current = undefined;
      replacesTrial.current = false;
      return false;
    }
    const controller = new AbortController();
    reading.current = controller;
    openingRef.current += 1;
    replacement.current = null;
    replacesTrial.current = false;
    const progressive = !replacing && !trialReplacement && state.photos.length === 0 && !samplePreview;
    const updates = new Map<number, Photo>();
    const [seed] = crypto.getRandomValues(new Uint32Array(1));
    wanted.current = undefined;
    onAppended(existingCount > 0);
    onCloseSheet();
    if (state.phase === 'home' && state.photos.length === 0) onResetQuality();
    let hasReadableAsset = false;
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
    dispatch({ type: 'ingestStarted', total, seed: seed!, progressive, templateId: progressive ? requestedTemplate : undefined, locale, trialReplacement });
    try {
      const { failed, truncated, duplicates } = await ingestFiles(files, {
        limit, existingCount, distinct: selected === 'timeline',
        signal: controller.signal,
        onProgress: (done, _total, asset) => {
          if (progressClosed) return;
          if (asset) hasReadableAsset = true;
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
      const templateId = !replacing && hasReadableAsset ? requestedTemplate : undefined;
      const hevc = hevcFailureNames(failed);
      if (hevc.length) onHevcFailure(hevc);
      if (hevc.length && progressive && !hasReadableAsset) {
        // Do not open an empty editor when no video could be decoded.
        dispatch({ type: 'ingestCancelled' });
      } else {
        dispatch({ type: 'ingestFinished', failed: failed.length - hevc.length, truncated, duplicates, templateId, samplePreview, updates: replacing ? updates : undefined });
      }
      if (trialReplacement && hasReadableAsset) {
        for (const photo of state.photos) URL.revokeObjectURL(photo.thumb);
      } else {
        for (const index of updates.keys()) {
          const before = state.photos[index];
          if (before) URL.revokeObjectURL(before.thumb);
        }
      }
      progressClosed = true;
      clearProgressTimer();
      thumbUrls.clear();
      if (cleanupReading.current === cleanup) cleanupReading.current = null;
      return hasReadableAsset;
    } catch (error) {
      discardProgress();
      if (cleanupReading.current === cleanup) cleanupReading.current = null;
      if (!controller.signal.aborted) {
        dispatch({ type: 'ingestCancelled' });
        throw error;
      }
      return false;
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
