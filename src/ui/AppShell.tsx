'use client';

import { renderedTimeline } from './screens/timeline-model';
import { mediaUsage } from '../templates/media-usage';
import { editorTemplate } from '../templates/editor-template';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { mediaCapacity } from '../templates/media-capacity';
import { mediaLimit } from '../core/timeline';
import { fixedMusicPhotoCount } from '../templates/fixed-music';
import { dictionaries, type Locale } from '../i18n';
import type { TimelineAudio } from '../media/timeline-audio';
import { BitmapCache } from '../media/bitmap-cache';
import { EncoderError, exportVideo, probeExport } from '../media/exporter';
import { DEFAULT_EXPORT_QUALITY, FALLBACK_EXPORT_QUALITY, type ExportQuality } from '../core/export-size';
import { blobOfTier, ingestFiles, warmPhotoImport } from '../media/photo-pipeline';
import { keepScreenAwake } from '../platform/wake-lock';
import { editorScene } from './editor-scene';
import { isRecap } from '../templates/adjustments';
import { minimumMedia, requiredMedia } from '../templates/media-requirements';
import type { PhotoFraming, TemplateId } from '../templates/contract';
import type { Draft } from '../projects/import';
import { drawsCaption, templates } from '../templates/registry';
import AlertDialog, { ALERT_ROW, returnTarget } from './AlertDialog';
import { editableCopy } from '../templates/local-copy';
import { loadSamples } from './sample-photos';
import { type Photo, buildScene, initialState, reducer, toProject } from './editor-state';
import DoneScreen from './screens/DoneScreen';
import EditorScreen from './screens/EditorScreen';
import { CinemaCopyMode, DEFAULT_CINEMA_COPY } from './screens/CinemaCopyMode';
import { cinemaProfileIndex, cinemaYears } from '../templates/cinema';
import FailedAlert from './screens/FailedAlert';
import HomeScreenSheet from './HomeScreenSheet';
import HistoryList from './screens/HistoryList';
import HomeScreen from './screens/HomeScreen';
import PairSheet from './screens/PairSheet';
import PhotoSheet from './screens/PhotoSheet';
import ProjectScreen from './screens/ProjectScreen';
import PreparingScreen from './screens/PreparingScreen';
import { QuoteFields } from './screens/QuoteFields';
import { CaptionMode, CreditsMode, TitleMode } from './screens/TextMode';
import filmCredits from '../templates/local/credits-default.json';
import endCredits from '../templates/local/end-roll-default.json';
import finaleCredits from '../templates/local/year-finale-default.json';
import altCredits from '../templates/local/year-finale-alt-default.json';
import UnsupportedScreen from './screens/UnsupportedScreen';
import Toasts from './Toasts';
import { useHistory } from './use-history';
import { LOCAL_DRAFT_ID, deleteLocalDraft, loadLocalDraftInfo, loadProject, saveLocalDraft, type Project, type SavedProject } from '../storage/history';

const ACTIVE_EDITOR_SESSION_KEY = 'reelsonbeat-active-editor-session';

function readActiveEditorSession() {
  try {
    return window.sessionStorage.getItem(ACTIVE_EDITOR_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function writeActiveEditorSession(active: boolean) {
  try {
    if (active) window.sessionStorage.setItem(ACTIVE_EDITOR_SESSION_KEY, '1');
    else window.sessionStorage.removeItem(ACTIVE_EDITOR_SESSION_KEY);
  } catch {
    // The visible draft card remains available if this browser blocks session storage.
  }
}

export default function AppShell({ locale }: { locale: Locale }) {
  const t = dictionaries[locale];
  const [state, dispatch] = useReducer(reducer, initialState);
  const [ready, setReady] = useState(false);
  const [projectPage, setProjectPage] = useState('');
  const [swapped, setSwapped] = useState(false);
  const [pairsOpen, setPairsOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [captionId, setCaptionId] = useState<string | null>(null);
  const [localAudio, setLocalAudio] = useState<TimelineAudio>();
  const [titleOpen, setTitleOpen] = useState(false);
  const [localDraft, setLocalDraft] = useState<Project | null>(null);
  const localDraftRef = useRef<Project | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [draftCheckFailed, setDraftCheckFailed] = useState(false);
  const [draftSaving, setDraftSaving] = useState(false);
  const [draftFailed, setDraftFailed] = useState(false);
  const [draftDiscarding, setDraftDiscarding] = useState(false);
  const [draftDiscardFailed, setDraftDiscardFailed] = useState(false);
  const [exportQuality, setExportQuality] = useState<ExportQuality>(DEFAULT_EXPORT_QUALITY);
  const [replaceDraftAction, setReplaceDraftAction] = useState<(() => void) | null>(null);
  const [pendingDraftCheckAction, setPendingDraftCheckAction] = useState<(() => void) | null>(null);
  const draftActionTrigger = useRef<HTMLElement | null>(null);
  const draftQueue = useRef<Promise<void>>(Promise.resolve());
  const draftBaselineLoad = useRef<Promise<SavedProject | null> | null>(null);
  const draftWriteEpoch = useRef(0);
  const draftWritesBlocked = useRef(false);
  const pendingDraftWrites = useRef(0);
  /** The close button, while the question it asks is up. */
  const [partialExport, setPartialExport] = useState<{
    quality: ExportQuality; used: number; trigger: HTMLElement | null;
  } | null>(null);
  const [leaving, setLeaving] = useState<{ trigger: HTMLElement | null } | null>(null);
  const leavingRef = useRef(leaving);
  /** The template of the card the picker was opened from. */
  const [appended, setAppended] = useState(false);
  const wanted = useRef<TemplateId>(undefined);
  const input = useRef<HTMLInputElement>(null);
  const replacement = useRef<number | 'all' | null>(null);
  const reading = useRef<AbortController | null>(null);
  const cleanupReading = useRef<(() => void) | null>(null);
  const exporting = useRef<AbortController | null>(null);
  const lastQuality = useRef<ExportQuality>(DEFAULT_EXPORT_QUALITY);
  /** Counts the wishes to open something, so that a record read too late is dropped. */
  const opening = useRef(0);
  const inProject = state.phase === 'home' && !!projectPage;
  const history = useHistory(state.phase === 'home' && !inProject);
  const url = state.result?.url;
  const { templateId, subtitle, credits, photos, seed, pairGroups, cinemaCopy } = state;
  const removalMinimum = minimumMedia(templateId, state.adjustments[templateId]?.cameraPace, state.adjustments[templateId]?.variant);
  const alternate = templateId === 'year-finale' && state.adjustments[templateId]?.variant === 1;
  const defaultYear = templateId === 'year-finale' && !alternate ? '2027' : '2026';
  const title = state.title ?? (templateId === 'year-finale' ? defaultYear : null);
  const creditsDefault = templateId === 'year-finale' ? (alternate ? altCredits : finaleCredits)
    : templateId === 'end-roll' ? endCredits : templateId === 'credits' ? filmCredits : undefined;
  const videoLocale = state.videoLocale ?? locale;
  const scene = useMemo(
    () => ({
      ...buildScene({ templateId, title, subtitle, credits, photos, seed, pairGroups, cinemaCopy }, videoLocale),
      localAudio: templateId === 'timeline' ? localAudio : undefined,
      musicDisabled: state.musicDisabled,
    }),
    [templateId, title, subtitle, credits, photos, seed, pairGroups, cinemaCopy, videoLocale, localAudio, state.musicDisabled],
  );
  const captioned = photos.findIndex((photo) => photo.id === captionId);
  const removed = state.removed?.photo;
  const kept = useRef(photos);
  kept.current = photos;
  const currentState = useRef(state);
  currentState.current = state;
  leavingRef.current = leaving;

  function getDraftBaseline(): Promise<SavedProject | null> {
    if (!draftBaselineLoad.current) {
      draftBaselineLoad.current = loadProject(LOCAL_DRAFT_ID);
    }
    return draftBaselineLoad.current;
  }

  const lastDraftWrite = useRef<{ snapshot: typeof state; write: Promise<void> } | null>(null);
  const saveDraft = useCallback((snapshot: typeof state): Promise<void> => {
    if ((snapshot.photos.length === 0 && snapshot.incoming.length === 0) || draftWritesBlocked.current) return Promise.resolve();
    // A single trip to the background can fire both visibilitychange and pagehide.
    if (lastDraftWrite.current?.snapshot === snapshot) return lastDraftWrite.current.write;
    // If the page is backgrounded while a progressive import is still running, keep the assets already decoded.
    const stableSnapshot = snapshot.importStage === 'usable' && snapshot.incoming.length
      ? { ...snapshot, photos: [...snapshot.photos, ...snapshot.incoming] }
      : snapshot;
    const project = { ...toProject(stableSnapshot, LOCAL_DRAFT_ID, stableSnapshot.videoLocale ?? locale, Date.now()), draft: true };
    const epoch = draftWriteEpoch.current;
    const baseline = getDraftBaseline();
    pendingDraftWrites.current++;
    setDraftSaving(true);
    setDraftFailed(false);
    setDraftDiscardFailed(false);
    const write = draftQueue.current.catch(() => {}).then(async () => {
      await baseline;
      if (epoch !== draftWriteEpoch.current || draftWritesBlocked.current) return;
      await saveLocalDraft(project, stableSnapshot.photos);
    });
    lastDraftWrite.current = { snapshot, write };
    draftQueue.current = write.catch(() => {
      if (lastDraftWrite.current?.write === write) lastDraftWrite.current = null;
    });
    void write.then(() => {
      if (epoch === draftWriteEpoch.current && !draftWritesBlocked.current) {
        localDraftRef.current = project;
        setLocalDraft(project);
        setDraftCheckFailed(false);
      }
    }, () => {
      if (epoch === draftWriteEpoch.current && !draftWritesBlocked.current) setDraftFailed(true);
    }).finally(() => {
      pendingDraftWrites.current--;
      setDraftSaving(pendingDraftWrites.current > 0);
    });
    return write;
  }, [locale]);

  useEffect(() => {
    function readHash() {
      opening.current++;
      setProjectPage(['#ai', '#import'].includes(location.hash) ? location.hash : '');
    }
    readHash();
    window.addEventListener('hashchange', readHash);
    setReady(true);
    return () => {
      window.removeEventListener('hashchange', readHash);
      reading.current?.abort();
      reading.current = null;
      cleanupReading.current?.();
      cleanupReading.current = null;
      exporting.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (url) return () => URL.revokeObjectURL(url);
  }, [url]);
  useEffect(() => {
    let live = true;
    const resumeAfterReload = readActiveEditorSession() && !['#ai', '#import'].includes(location.hash);
    const turn = opening.current;
    const load = resumeAfterReload
      ? loadProject(LOCAL_DRAFT_ID).then(saved => ({ project: saved?.project ?? null, saved }))
      : loadLocalDraftInfo().then(project => ({ project, saved: null }));
    void load.then(({ project, saved }) => {
      if (!live) return;
      localDraftRef.current = project;
      setLocalDraft(project);
      if (saved?.project.draft && turn === opening.current) {
        draftBaselineLoad.current = Promise.resolve(saved);
        const restored = saved.photos.map(photo => ({ ...photo, thumb: URL.createObjectURL(photo.small) }));
        dispatch({ type: 'restored', project: saved.project, photos: restored });
      }
      setDraftReady(true);
    }).catch((error: unknown) => {
      console.warn(error);
      if (live) {
        setDraftCheckFailed(true);
        setDraftFailed(true);
        setDraftReady(true);
      }
    });
    return () => { live = false; };
  }, []);
  const previousDraftPhotos = useRef(state.photos);
  useEffect(() => {
    if (state.phase === 'home') previousDraftPhotos.current = state.photos;
    if (state.phase !== 'edit' || state.photos.length === 0 || state.samplePreview || state.importStage === 'usable') return;
    // Save discrete media changes immediately, including completed imports and applied crops.
    if (previousDraftPhotos.current !== state.photos) {
      previousDraftPhotos.current = state.photos;
      void saveDraft(state).catch(() => {});
      return;
    }
    const timer = window.setTimeout(() => { void saveDraft(state).catch(() => {}); }, 900);
    return () => window.clearTimeout(timer);
  }, [state, saveDraft]);
  useEffect(() => {
    const saveWhenHidden = (event: Event) => {
      const latest = currentState.current;
      const hidden = event.type === 'pagehide' || document.visibilityState === 'hidden';
      if (!draftWritesBlocked.current && hidden && (latest.phase === 'edit' || latest.phase === 'exporting') && (latest.photos.length > 0 || latest.incoming.length > 0) && !latest.samplePreview) {
        void saveDraft(latest).catch(() => {});
      }
    };
    document.addEventListener('visibilitychange', saveWhenHidden);
    window.addEventListener('pagehide', saveWhenHidden);
    return () => {
      document.removeEventListener('visibilitychange', saveWhenHidden);
      window.removeEventListener('pagehide', saveWhenHidden);
    };
  }, [saveDraft]);
  useEffect(() => {
    if (state.phase === 'edit' && !state.samplePreview) writeActiveEditorSession(true);
    else if (state.phase === 'done') writeActiveEditorSession(false);
  }, [state.phase, state.samplePreview]);

  // A browser Back should ask the same question as the editor's back button.
  const editorUrl = useRef<string | null>(null);
  useEffect(() => {
    if (state.phase === 'edit' && !state.samplePreview && editorUrl.current === null) {
      editorUrl.current = location.href;
      const previous = window.history.state;
      const marker = { ...(previous && typeof previous === 'object' ? previous : {}), __recapStudioEditor: true };
      window.history.pushState(marker, '', editorUrl.current);
    } else if (state.phase !== 'edit' && editorUrl.current !== null) {
      editorUrl.current = null;
      const current = window.history.state;
      if (current && typeof current === 'object' && '__recapStudioEditor' in current) window.history.back();
    }
  }, [state.phase, state.samplePreview]);
  useEffect(() => {
    const trapBack = () => {
      const latest = currentState.current;
      if (latest.phase !== 'edit' || latest.samplePreview || editorUrl.current === null) return;
      const previous = window.history.state;
      window.history.pushState({ ...(previous && typeof previous === 'object' ? previous : {}), __recapStudioEditor: true }, '', editorUrl.current);
      if (latest.importStage === 'usable') return;
      if (!leavingRef.current) setLeaving({ trigger: null });
    };
    window.addEventListener('popstate', trapBack);
    return () => window.removeEventListener('popstate', trapBack);
  }, []);
  // A deleted photo's thumbnail lives for as long as the photo can be put back, and no longer.
  useEffect(() => {
    if (removed)
      return () => {
        if (!kept.current.some((photo) => photo.id === removed.id)) URL.revokeObjectURL(removed.thumb);
      };
  }, [removed]);

  // Preflight: find out before any photo is picked whether this browser can make the video.
  useEffect(() => {
    let live = true;
    // Keep the three-frame colour encode/decode out of import and playback.
    // exportVideo runs detectFullRange before the first real encode.
    void probeExport().then((probe) => {
      if (!live) return;
      if (!probe.ok) dispatch({ type: 'unsupported', reason: probe.reason });
    });
    return () => {
      live = false;
    };
  }, []);

  function leaveProject() {
    window.history.replaceState(window.history.state, '', location.pathname + location.search);
    setProjectPage('');
  }

  function requestNewProject(run: () => void, trigger?: HTMLElement | null) {
    if (state.phase !== 'home' && !state.samplePreview) {
      run();
      return;
    }
    if (!draftReady) {
      draftActionTrigger.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      setPendingDraftCheckAction(() => run);
      return;
    }
    if (!localDraftRef.current && !draftCheckFailed) {
      run();
      return;
    }
    draftActionTrigger.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
    setReplaceDraftAction(() => run);
  }

  useEffect(() => {
    const action = pendingDraftCheckAction;
    if (!draftReady || !action) return;
    setPendingDraftCheckAction(null);
    if (localDraftRef.current || draftCheckFailed) setReplaceDraftAction(() => action);
    else action();
  }, [draftReady, draftCheckFailed, pendingDraftCheckAction]);

  function launchPicker(templateId?: TemplateId) {
    if (state.importStage === 'usable') return;
    wanted.current = templateId;
    replacement.current = null;
    if (input.current) input.current.multiple = true;
    input.current?.click();
    warmPhotoImport();
  }
  function openPicker(templateId?: TemplateId) {
    requestNewProject(() => launchPicker(templateId));
  }
  const pick = () => openPicker();
  function launchReplacement(index?: number) {
    if (state.importStage === 'usable') return;
    wanted.current = undefined;
    replacement.current = index ?? 'all';
    if (input.current) {
      input.current.multiple = index === undefined;
      input.current.click();
    }
  }
  function replace(index?: number) {
    requestNewProject(() => launchReplacement(index));
  }

  async function trySamples(id: TemplateId) {
    const turn = ++opening.current;
    const samples = await loadSamples();
    if (turn !== opening.current || reading.current) return;
    replacement.current = null;
    wanted.current = id;
    await addFiles(Array.from(samples, ([name, blob]) => new File([blob], name + '.webp', { type: blob.type })), true);
  }
  const expireToast = useCallback((id: number) => dispatch({ type: 'toastExpired', id }), []);
  const dropRemoval = useCallback(() => dispatch({ type: 'removalDropped' }), []);

  function closeSheet() {
    setSheetOpen(false);
    dropRemoval();
  }

  async function addFiles(files: File[], samplePreview = false) {
    if (files.length === 0 || reading.current) return;
    const controller = new AbortController();
    reading.current = controller;
    opening.current++;
    const target = replacement.current;
    replacement.current = null;
    const replacing = target !== null;
    const progressive = !replacing && state.photos.length === 0 && !samplePreview;
    const updates = new Map<number, Photo>();
    const existingCount = replacing ? 0 : state.photos.length;
    setAppended(existingCount > 0);
    setSheetOpen(false);
    const [seed] = crypto.getRandomValues(new Uint32Array(1));
    const selected = wanted.current ?? state.templateId;
    const fixedCount = fixedMusicPhotoCount(selected, state.adjustments[selected]?.variant);
    const limit = typeof target === 'number' ? 1 : Math.min(mediaLimit(selected), fixedCount ?? mediaLimit(selected));
    const total = Math.max(0, Math.min(files.length, limit - existingCount));
    if (state.photos.length === 0) setExportQuality(DEFAULT_EXPORT_QUALITY);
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
      if (progressive) {
        for (const photo of photos) thumbUrls.delete(photo.thumb);
      }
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
      // Completion is committed in the same turn as the final progress batch.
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

  async function make(quality: ExportQuality = DEFAULT_EXPORT_QUALITY, confirmed = false) {
    // A second tap can arrive before the button is gone.
    const value = state.adjustments[templateId];
    const outputScene = editorScene(scene, value);
    if (exporting.current || state.importStage === 'usable' || state.photos.length < requiredMedia(outputScene, state.samplePreview)) return;
    if (templateId === 'pairs' && pairGroups?.some(group => !group.length)) {
      setPairsOpen(true);
      return;
    }
    const tpl = editorTemplate(templates[scene.templateId], outputScene);
    if (!confirmed) {
      const { used } = mediaUsage(tpl, outputScene, renderedTimeline(tpl, outputScene));
      if (used < photos.length) {
        setPartialExport({ quality, used, trigger: document.activeElement instanceof HTMLElement ? document.activeElement : null });
        return;
      }
    }
    const controller = new AbortController();
    lastQuality.current = quality;
    exporting.current = controller;
    setSheetOpen(false);
    dispatch({ type: 'exportStarted' });

    const allowSleep = keepScreenAwake();
    let wasHidden = document.visibilityState === 'hidden';
    const watch = () => {
      wasHidden ||= document.visibilityState === 'hidden';
    };
    document.addEventListener('visibilitychange', watch);

    const byId = new Map(state.photos.map((photo) => [photo.id, photo]));
    const assets = new BitmapCache(
      (id, tier, sample) => blobOfTier(byId.get(id)!, tier, sample, true),
      (id) => byId.get(id),
      quality,
    );
    let tidied = false;
    const tidy = () => {
      if (tidied) return;
      tidied = true;
      assets.clear();
      allowSleep();
      document.removeEventListener('visibilitychange', watch);
    };
    // At once on cancel: a job stuck on something that never settles must not keep the screen awake.
    controller.signal.addEventListener('abort', tidy, { once: true });
    try {
      const outcome = await exportVideo({
        scene: outputScene,
        tpl,
        assets,
        signal: controller.signal,
        quality,
        // The last 5% belongs to writing the file.
        onProgress: (done, total) => {
          if (!controller.signal.aborted) {
            dispatch({ type: 'exportProgressed', percent: Math.floor((done / total) * 95) });
          }
        },
      });
      // A cancelled job has already left the screen.
      if (controller.signal.aborted) return;
      if (outcome.kind === 'ok') {
        if (outcome.poster) {
          const poster = new Image();
          poster.src = outcome.poster;
          try {
            await poster.decode();
          } catch {
            // The video remains the authoritative preview if this browser cannot decode the poster.
          }
        }
        const result = {
          blob: outcome.blob,
          url: URL.createObjectURL(outcome.blob),
          seconds: outcome.durationSec,
          quality: outcome.quality,
          poster: outcome.poster,
          audioIncluded: outcome.audioIncluded,
        };
        const projectId = state.projectId && state.projectId !== LOCAL_DRAFT_ID ? state.projectId : crypto.randomUUID();
        dispatch({ type: 'exportSucceeded', result, projectId });
        // Not awaited, and after the video is on screen: a full or broken store cannot cost the user the video.
        history.save(state, projectId, videoLocale);
        if (!state.samplePreview) {
          void draftQueue.current.then(() => deleteLocalDraft()).then(() => {
            localDraftRef.current = null;
            setLocalDraft(null);
            setDraftCheckFailed(false);
          }, (error: unknown) => {
            console.warn(error);
            setDraftFailed(true);
          });
        }
      } else if (outcome.kind === 'unsupported') {
        if (quality > FALLBACK_EXPORT_QUALITY && outcome.reason === 'no-avc') dispatch({ type: 'exportFailed', failure: 'quality' });
        else dispatch({ type: 'unsupported', reason: outcome.reason });
      }
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error(error);
      const stalled = error instanceof EncoderError && error.stalled;
      dispatch({ type: 'exportFailed', failure: !stalled ? 'error' : wasHidden ? 'restart' : 'stalled' });
    } finally {
      tidy();
      if (exporting.current === controller) exporting.current = null;
    }
  }

  /** Leaves the screen at once; the job winds down on its own, even if the encoder hangs. */
  function cancelExport() {
    exporting.current?.abort();
    exporting.current = null;
    dispatch({ type: 'exportCancelled' });
  }

  function startOver() {
    writeActiveEditorSession(false);
    draftWritesBlocked.current = false;
    draftWriteEpoch.current++;
    draftBaselineLoad.current = null;
    lastDraftWrite.current = null;
    setDraftDiscarding(false);
    setDraftDiscardFailed(false);
    setAppended(false);
    setExportQuality(DEFAULT_EXPORT_QUALITY);
    setLocalAudio(undefined);
    for (const photo of state.photos) URL.revokeObjectURL(photo.thumb);
    dispatch({ type: 'startedOver' });
  }

  async function resumeDraft() {
    const turn = ++opening.current;
    const saved = await history.load(LOCAL_DRAFT_ID);
    if (!saved || turn !== opening.current) return;
    draftBaselineLoad.current = Promise.resolve(saved);
    const restored = saved.photos.map((photo) => ({ ...photo, thumb: URL.createObjectURL(photo.small) }));
    dispatch({ type: 'restored', project: saved.project, photos: restored });
  }

  async function leaveEditor() {
    if (!state.samplePreview) {
      try { await saveDraft(state); } catch (error) {
        console.warn(error);
        return;
      }
    }
    setLeaving(null);
    startOver();
  }

  async function discardEditor() {
    if (draftDiscarding) return;
    draftWritesBlocked.current = true;
    const epoch = ++draftWriteEpoch.current;
    setDraftDiscarding(true);
    setDraftDiscardFailed(false);
    try {
      const baselinePromise = getDraftBaseline();
      await draftQueue.current;
      const baseline = await baselinePromise;
      if (baseline) await saveLocalDraft(baseline.project, baseline.photos);
      else await deleteLocalDraft();
      if (epoch !== draftWriteEpoch.current) return;
      localDraftRef.current = baseline?.project ?? null;
      setLocalDraft(localDraftRef.current);
      setDraftFailed(false);
      setDraftCheckFailed(false);
      setLeaving(null);
      startOver();
    } catch (error) {
      console.warn(error);
      setDraftDiscardFailed(true);
      draftWritesBlocked.current = false;
      setDraftDiscarding(false);
    }
  }

  async function reopenSavedProject(id: string) {
    const turn = ++opening.current;
    const saved = await history.load(id);
    // Asked before any thumbnail URL is made: a record that is not shown must leave none behind.
    if (!saved || turn !== opening.current) return;
    const restored = saved.photos.map((photo) => ({ ...photo, thumb: URL.createObjectURL(photo.small) }));
    dispatch({ type: 'restored', project: saved.project, photos: restored });
  }

  function reopen(id: string) {
    requestNewProject(() => { void reopenSavedProject(id); });
  }

  function importProject(draft: Draft) {
    requestNewProject(() => {
      const photos = draft.photos.map(asset => ({ ...asset, thumb: URL.createObjectURL(asset.small) }));
      dispatch({ type: 'imported', draft, photos });
      leaveProject();
    });
  }

  // Photos being added count after the ones already there.
  const before = state.photos.length;
  // The first screen is there at once; only one that replaces another fades in.
  if (!swapped && state.phase !== 'home') setSwapped(true);

  return (
    <main lang={locale} data-swapped={swapped || undefined}
      data-import-state={state.importStage === 'none' ? undefined : state.importStage}
      data-import-progress-done={state.importStage === 'usable' ? state.progress.done : undefined}
      data-import-progress-total={state.importStage === 'usable' ? state.progress.total : undefined}>
      {ready && !inProject && (
        <input
          ref={input}
          type="file"
          accept="image/*,video/*"
          multiple
          tabIndex={-1}
          aria-hidden="true"
          className="sr-only"
          onChange={(event) => {
            const files = Array.from(event.target.files ?? []);
            // Cleared, so picking the same files again still fires.
            event.target.value = '';
            void addFiles(files);
          }}
        />
      )}

      {state.unsupported ? (
        <UnsupportedScreen t={t} reason={state.unsupported} />
      ) : (
        <>
          {inProject && (
            <ProjectScreen key={projectPage} locale={locale} importing={projectPage === '#import'}
              onCancel={leaveProject} onDone={importProject} />
          )}
          {state.phase === 'home' && !projectPage && (
            <HomeScreen
              t={t}
              locale={locale}
              ready={ready && draftReady}
              onPick={openPicker}
              onSamples={trySamples}
              draft={localDraft}
              onResumeDraft={resumeDraft}
              draftSaving={draftSaving}
              draftFailed={draftFailed}
              history={
                history.projects.length > 0 && (
                  <HistoryList t={t} locale={locale} projects={history.projects} onOpen={reopen} onDelete={history.remove} />
                )
              }
              notice={
                history.unavailable
                  ? t.historyUnavailable
                  : history.openFailed
                    ? t.historyOpenFailed
                    : history.deleteFailed
                      ? t.historyDeleteFailed
                      : null
              }
            />
          )}
          {state.phase === 'preparing' && (
            <PreparingScreen
              t={t}
              photos={[...state.photos, ...state.incoming]}
              done={before + state.progress.done}
              total={before + state.progress.total}
              onCancel={cancelReading}
            />
          )}
          {(state.phase === 'edit' || state.phase === 'exporting') && (
            <EditorScreen
              locale={locale}
              t={t}
              photos={photos}
              quality={exportQuality}
              onQualityChange={setExportQuality}
              appended={appended}
              samplePreview={state.samplePreview}
              importing={state.importStage === 'usable'}
              importProgress={state.importStage === 'usable' ? state.progress : null}
              onCancelImport={cancelReading}
              scene={scene}
              onAudio={setLocalAudio}
              adjustments={state.adjustments}
              musicDisabled={state.musicDisabled}
              onMusicDisabled={(disabled) => dispatch({ type: 'musicDisabledSet', disabled })}
              onAdjust={(value) => dispatch({ type: 'adjusted', value })}
              covered={sheetOpen || pairsOpen || titleOpen || leaving !== null || partialExport !== null || state.failure !== null}
              percent={state.phase === 'exporting' ? state.percent : null}
              onAdd={pick}
              onReplace={replace}
              onReorder={(from, to) => dispatch({ type: 'reordered', from, to })}
              deletionMinimum={removalMinimum}
              onRemove={(id) => dispatch({ type: 'removed', id })}
              removedId={state.removed?.photo.id ?? null}
              onUndoRemoval={() => dispatch({ type: 'removalUndone' })}
              onRemovalExpire={dropRemoval}
              onOpenPairs={() => setPairsOpen(true)}
              onFramePhoto={(id, framing: PhotoFraming) => dispatch({ type: 'framingSet', id, framing })}
              onOpenPhotos={() => setSheetOpen(true)}
              onSetText={(title, subtitle) => dispatch({ type: 'textSet', title, subtitle })}
              onSetCinemaCopy={value => dispatch({ type: 'cinemaCopySet', value })}
              onEditTitle={() => setTitleOpen(true)}
              creditsEditor={templateId === 'keep-smiling' && !titleOpen ? (
                <QuoteFields t={t} inline initial={scene.credits}
                  onDone={text => dispatch({ type: 'creditsSet', title: scene.title, credits: text })} />
              ) : creditsDefault !== undefined && !titleOpen ? (
                <CreditsMode key={defaultYear} inline t={t} defaultYear={defaultYear} initialYear={scene.title}
                  initialCredits={scene.credits ?? creditsDefault} originalCredits={creditsDefault}
                  onDone={(year, nextCredits) => dispatch({ type: 'creditsSet', title: year, credits: nextCredits })} />
              ) : undefined}
              onSelectCinemaYear={(year) => {
                if (year !== scene.title) dispatch({ type: 'textSet', title: year, subtitle: scene.subtitle });
              }}
              onTemplate={(templateId) => dispatch({ type: 'templateSet', templateId })}
              onClose={button => state.importStage === 'usable' ? undefined : state.samplePreview ? startOver() : setLeaving({ trigger: button })}
              onMake={make}
              onCancel={cancelExport}
            />
          )}
          {state.phase === 'edit' && pairsOpen && (
            <PairSheet t={t} photos={photos} initial={pairGroups}
              onCancel={() => setPairsOpen(false)}
              onDone={groups => {
                dispatch({ type: 'pairsSet', groups });
                setPairsOpen(false);
              }} />
          )}
          {state.phase === 'edit' && sheetOpen && (
            <PhotoSheet
              limit={mediaCapacity(templateId, state.adjustments[templateId])}
              t={t}
              photos={photos}
              covered={captioned >= 0}
              onAdd={pick}
              onReorder={(from, to) => dispatch({ type: 'reordered', from, to })}
              onCaption={drawsCaption(state.templateId) ? setCaptionId : undefined}
              minimum={removalMinimum}
              onRemove={(id) => dispatch({ type: 'removed', id })}
              offer={state.removed?.photo.id ?? null}
              onUndo={() => dispatch({ type: 'removalUndone' })}
              onExpire={dropRemoval}
              onClose={closeSheet}
            />
          )}
          {state.phase === 'edit' && sheetOpen && captioned >= 0 && (
            <CaptionMode
              t={t}
              photo={photos[captioned]!}
              number={captioned + 1}
              onDone={(caption) => {
                dispatch({ type: 'captionSet', id: photos[captioned]!.id, caption });
                setCaptionId(null);
              }}
            />
          )}
          {state.phase === 'edit' && titleOpen && (
            templateId === 'cinema' ? (
              <CinemaCopyMode t={t} initialYear={String(cinemaYears[cinemaProfileIndex(scene.title)])} initialSubtitle={scene.subtitle}
                initialCopy={scene.cinemaCopy ?? {
                  ...DEFAULT_CINEMA_COPY,
                  title: /^\d{4}$/u.test(scene.title.trim()) ? '' : scene.title,
                }}
                onDone={(year, nextSubtitle, nextCopy) => {
                  if (year !== scene.title || nextSubtitle !== scene.subtitle) {
                    dispatch({ type: 'textSet', title: year, subtitle: nextSubtitle });
                  }
                  dispatch({ type: 'cinemaCopySet', value: nextCopy });
                  setTitleOpen(false);
                }} />
            ) : templateId === 'keep-smiling' ? (
              <QuoteFields t={t} initial={scene.credits} onDone={text => {
                dispatch({ type: 'creditsSet', title: scene.title, credits: text });
                setTitleOpen(false);
              }} />
            ) : creditsDefault !== undefined ? (
              <CreditsMode t={t} defaultYear={defaultYear} initialYear={scene.title} initialCredits={scene.credits ?? creditsDefault} originalCredits={creditsDefault}
                initialSubtitle={templateId === 'year-finale' ? scene.subtitle : undefined}
                onUpdate={(year, nextCredits, nextSubtitle) => {
                  if (nextSubtitle !== undefined && nextSubtitle !== scene.subtitle) {
                    dispatch({ type: 'textSet', title: year, subtitle: nextSubtitle });
                  }
                  if (year !== scene.title || nextCredits !== (scene.credits ?? creditsDefault)) {
                    dispatch({ type: 'creditsSet', title: year, credits: nextCredits });
                  }
                }}
                onDone={(year, nextCredits, nextSubtitle) => {
                  if (nextSubtitle !== undefined && nextSubtitle !== scene.subtitle) {
                    dispatch({ type: 'textSet', title: year, subtitle: nextSubtitle });
                  }
                  if (year !== scene.title || nextCredits !== (scene.credits ?? creditsDefault)) {
                    dispatch({ type: 'creditsSet', title: year, credits: nextCredits });
                  }
                  setTitleOpen(false);
                }} />
            ) : (
              <TitleMode
                fields={editableCopy[templateId]}
                t={t}
                initialTitle={scene.title}
                initialSubtitle={scene.subtitle}
                onDone={(nextTitle, nextSubtitle) => {
                  // Unchanged words stay the language's own.
                  if (nextTitle !== scene.title || nextSubtitle !== scene.subtitle) {
                    dispatch({ type: 'textSet', title: nextTitle, subtitle: nextSubtitle });
                  }
                  setTitleOpen(false);
                }}
              />
            )
          )}
          {state.phase === 'done' && state.result && (
            <DoneScreen
              t={t}
              result={state.result}
              hasVideo={photos.some(photo => !!(photo.videoOriginal || photo.motion))}
              soundtrack={state.musicDisabled || !state.result.audioIncluded ? 'none' : scene.localAudio ? 'local' : state.adjustments[scene.templateId]?.music && state.adjustments[scene.templateId]?.music !== 'original' ? 'music' : isRecap(scene.templateId) && templates[scene.templateId].soundtrack ? 'recap' : templates[scene.templateId].soundtrack ? 'music' : undefined}
              notice={
                history.notSaved && (history.notSaved === 'quota' ? t.historyNotSavedFull : t.historyNotSaved)
              }
              onBack={() => dispatch({ type: 'resultClosed' })}
              onStartOver={startOver}
            />
          )}
          {state.failure && (
            <FailedAlert
              t={t}
              failure={state.failure}
              onRetry={() => make(state.failure === 'quality' ? FALLBACK_EXPORT_QUALITY : lastQuality.current)}
              onClose={() => dispatch({ type: 'failureDismissed' })}
            />
          )}
          {state.phase === 'edit' && partialExport && (
            <AlertDialog
              title={`有 ${photos.length - partialExport.used} 個素材未排入`}
              body={`目前片長與節奏只排入 ${partialExport.used}／${photos.length} 個素材。你可以返回調整順序或刪除素材，原始素材都會保留。`}
              home={() => partialExport.trigger}
              onCancel={() => setPartialExport(null)}
            >
              <div className="grid">
                <button type="button" className={ALERT_ROW} onClick={() => setPartialExport(null)}>返回調整</button>
                <button type="button" className={ALERT_ROW} onClick={() => {
                  setPartialExport(null);
                  void make(partialExport.quality, true);
                }}>只匯出已排入的 {partialExport.used} 個素材</button>
              </div>
            </AlertDialog>
          )}
          {state.phase === 'edit' && leaving && (
            <AlertDialog
              title={t.confirmDiscard}
              // Cancelled, the close button. Left, the home page's pick button.
              home={() => (leaving.trigger?.isConnected ? leaving.trigger : returnTarget('pick'))}
              onCancel={() => setLeaving(null)}
            >
              <div className="grid">
                {draftFailed && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger">{t.draftSaveFailed}</p>}
                {draftDiscardFailed && <p role="alert" className="rounded-lg bg-danger/10 p-3 text-sm text-danger">{t.draftDiscardFailed}</p>}
                <button type="button" disabled={draftDiscarding} onClick={() => { void discardEditor(); }} className={`${ALERT_ROW} font-bold text-danger`}>
                  {draftDiscarding ? t.draftDiscarding : t.leaveWithoutSaving}
                </button>
                <button type="button" disabled={draftSaving || draftDiscarding} onClick={() => { void leaveEditor(); }} className={`${ALERT_ROW} font-bold`}>
                  {draftSaving ? t.draftSaving : t.saveDraftAndLeave}
                </button>
                <button type="button" disabled={draftDiscarding} onClick={() => setLeaving(null)} className={ALERT_ROW}>
                  {t.continueEditing}
                </button>
              </div>
            </AlertDialog>
          )}
          {replaceDraftAction && (
            <AlertDialog
              title={draftCheckFailed ? t.draftCheckTitle : t.replaceDraftTitle}
              body={draftCheckFailed ? t.draftCheckBody : t.replaceDraftBody}
              home={() => (draftActionTrigger.current?.isConnected ? draftActionTrigger.current : returnTarget('pick'))}
              onCancel={() => setReplaceDraftAction(null)}
            >
              <div className="grid">
                <button type="button" className={ALERT_ROW} onClick={() => setReplaceDraftAction(null)}>{t.keepDraft}</button>
                <button type="button" className={`${ALERT_ROW} font-bold`} onClick={() => {
                  const action = replaceDraftAction;
                  setReplaceDraftAction(null);
                  if (action) action();
                }}>{t.startNew}</button>
              </div>
            </AlertDialog>
          )}
          {!inProject && <HomeScreenSheet t={t} phase={state.phase} />}
          <Toasts t={t} toasts={state.toasts} onExpire={expireToast} />
        </>
      )}
    </main>
  );
}
