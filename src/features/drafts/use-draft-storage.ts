import { useCallback, useEffect, useRef, useState, type Dispatch, type MutableRefObject } from 'react';
import type { Locale } from '../../i18n';
import { LOCAL_DRAFT_ID, deleteLocalDraft, deleteLocalDraftIfVersion, loadLocalDraftInfo, loadProject, saveLocalDraft, type Project, type SavedProject } from '../../storage/history';
import { toProject, type Action, type EditorState } from '../../ui/editor-state';

const SESSION_KEY = 'reelsonbeat-active-editor-session';
const readSession = () => {
  try { return window.sessionStorage.getItem(SESSION_KEY) === '1'; }
  catch { return false; }
};
const writeSession = (active: boolean) => {
  try {
    if (active) window.sessionStorage.setItem(SESSION_KEY, '1');
    else window.sessionStorage.removeItem(SESSION_KEY);
  } catch { /* The visible draft card remains available when storage is blocked. */ }
};

function draftSignature(project: Project): string {
  const sort = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sort);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, sort(item)]));
  };
  return JSON.stringify(sort({ ...project, updatedAt: 0 }));
}

function sameDraftWriteVersion(a: Project, b: Project): boolean {
  return a.id === b.id && a.updatedAt === b.updatedAt && a.locale === b.locale && a.seed === b.seed
    && a.templateId === b.templateId && a.title === b.title && a.subtitle === b.subtitle
    && a.exportQuality === b.exportQuality
    && a.photos.length === b.photos.length && a.photos.every((photo, index) => photo.id === b.photos[index]?.id);
}

function draftProject(snapshot: EditorState, locale: Locale, updatedAt: number) {
  const stableSnapshot = snapshot.importStage === 'usable' && snapshot.incoming.length
    ? { ...snapshot, photos: [...snapshot.photos, ...snapshot.incoming] }
    : snapshot;
  const project = { ...toProject(stableSnapshot, LOCAL_DRAFT_ID, stableSnapshot.videoLocale ?? locale, updatedAt), draft: true };
  return { stableSnapshot, project };
}

type Options = { state: EditorState; dispatch: Dispatch<Action>; locale: Locale; openingRef: MutableRefObject<number> };

export function useDraftStorage({ state, dispatch, locale, openingRef }: Options) {
  const [localDraft, setLocalDraft] = useState<Project | null>(null);
  const localDraftRef = useRef<Project | null>(null);
  const [draftReady, setDraftReady] = useState(false);
  const [draftCheckFailed, setDraftCheckFailed] = useState(false);
  const [draftSaving, setDraftSaving] = useState(false);
  const [draftFailed, setDraftFailed] = useState(false);
  const [draftDiscarding, setDraftDiscarding] = useState(false);
  const [draftDiscardFailed, setDraftDiscardFailed] = useState(false);
  const draftQueue = useRef<Promise<void>>(Promise.resolve());
  const draftBaselineLoad = useRef<Promise<SavedProject | null> | null>(null);
  const draftWriteEpoch = useRef(0);
  const exportCleanupEpoch = useRef(0);
  const draftWritesBlocked = useRef(false);
  const pendingDraftWrites = useRef(0);
  const lastDraftWrite = useRef<{ signature: string; write: Promise<void> } | null>(null);
  const currentStateRef = useRef(state);
  currentStateRef.current = state;

  function getDraftBaseline(): Promise<SavedProject | null> {
    if (!draftBaselineLoad.current) draftBaselineLoad.current = loadProject(LOCAL_DRAFT_ID);
    return draftBaselineLoad.current;
  }

  const saveDraft = useCallback((snapshot: EditorState): Promise<void> => {
    if ((!snapshot.photos.length && !snapshot.incoming.length) || draftWritesBlocked.current) return Promise.resolve();
    const { stableSnapshot, project } = draftProject(snapshot, locale, Date.now());
    const signature = draftSignature(project);
    if (lastDraftWrite.current?.signature === signature) return lastDraftWrite.current.write;
    const epoch = draftWriteEpoch.current;
    const baseline = getDraftBaseline();
    pendingDraftWrites.current += 1;
    setDraftSaving(true);
    setDraftFailed(false);
    setDraftDiscardFailed(false);
    const write = draftQueue.current.catch(() => {}).then(async () => {
      await baseline;
      if (epoch !== draftWriteEpoch.current || draftWritesBlocked.current) return;
      await saveLocalDraft(project, stableSnapshot.photos);
    });
    lastDraftWrite.current = { signature, write };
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
      pendingDraftWrites.current -= 1;
      setDraftSaving(pendingDraftWrites.current > 0);
    });
    return write;
  }, [locale]);

  useEffect(() => {
    let live = true;
    const resumeAfterReload = readSession() && !['#guide', '#help', '#media', '#ai', '#drafts'].includes(location.hash);
    const turn = openingRef.current;
    const load = loadLocalDraftInfo().then(async (project) => {
      if (!resumeAfterReload || project?.locale !== locale) return { project, saved: null };
      const saved = await loadProject(LOCAL_DRAFT_ID);
      return { project: saved?.project ?? null, saved };
    });
    void load.then(({ project, saved }) => {
      if (!live) return;
      localDraftRef.current = project;
      setLocalDraft(project);
      if (saved?.project.draft && turn === openingRef.current) {
        draftBaselineLoad.current = Promise.resolve(saved);
        const photos = saved.photos.map(photo => ({ ...photo, thumb: URL.createObjectURL(photo.small) }));
        dispatch({ type: 'restored', project: saved.project, photos });
      } else if (project?.draft && !draftBaselineLoad.current) {
        // Load a prior draft while the home screen is visible. A new edit can
        // then save immediately without waiting for all of the old media to decode.
        const baseline = loadProject(LOCAL_DRAFT_ID);
        draftBaselineLoad.current = baseline;
        void baseline.catch((error: unknown) => {
          console.warn(error);
          if (live) setDraftFailed(true);
        });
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
  }, [dispatch, locale, openingRef]);

  const clearEmptyDraft = useCallback(async (snapshot: EditorState): Promise<boolean> => {
    if (snapshot.samplePreview) return true;
    try {
      const { project } = draftProject(snapshot, locale, 0);
      const expectedSignature = draftSignature(project);
      const epoch = draftWriteEpoch.current;
      const removal = draftQueue.current.catch(() => {}).then(async () => {
        if (epoch !== draftWriteEpoch.current || draftWritesBlocked.current) return true;
        const current = await loadLocalDraftInfo();
        if (epoch !== draftWriteEpoch.current || draftWritesBlocked.current) return true;
        const known = localDraftRef.current;
        const sameKnownProject = current && known && known.locale === project.locale && known.seed === project.seed
          && sameDraftWriteVersion(current, known);
        const recordToDelete = current && (draftSignature(current) === expectedSignature
          ? current : sameKnownProject ? known : null);
        if (recordToDelete && await deleteLocalDraftIfVersion(recordToDelete)) {
          if (epoch !== draftWriteEpoch.current || draftWritesBlocked.current) return true;
          localDraftRef.current = null;
          setLocalDraft(null);
          setDraftCheckFailed(false);
          draftBaselineLoad.current = Promise.resolve(null);
          const knownSignature = known ? draftSignature(known) : null;
          if (lastDraftWrite.current?.signature === expectedSignature || lastDraftWrite.current?.signature === knownSignature) {
            lastDraftWrite.current = null;
          }
        }
        return true;
      });
      draftQueue.current = removal.then(() => {}, () => {});
      await removal;
      return true;
    } catch (error) {
      console.warn(error);
      setDraftFailed(true);
      return false;
    }
  }, [locale]);

  const previousNonemptyDraft = useRef<EditorState | null>(null);
  useEffect(() => {
    if (state.phase === 'home') {
      previousNonemptyDraft.current = null;
      return;
    }
    if (state.phase !== 'edit' || state.samplePreview) return;
    if (!state.photos.length && !state.incoming.length) {
      const previous = previousNonemptyDraft.current;
      previousNonemptyDraft.current = null;
      if (previous) void clearEmptyDraft(previous).catch(() => {});
      return;
    }
    const previous = previousNonemptyDraft.current;
    previousNonemptyDraft.current = state;
    if (previous && previous.photos !== state.photos) {
      if (state.importStage !== 'usable') {
        void saveDraft(state).catch(() => {});
        return;
      }
    }
    if (state.importStage === 'usable') return;
    void saveDraft(state).catch(() => {});
  }, [state, saveDraft, clearEmptyDraft]);

  useEffect(() => {
    if (state.phase !== 'edit' || state.importStage !== 'usable' || state.samplePreview) return;
    const timer = window.setInterval(() => {
      const latest = currentStateRef.current;
      if (latest.phase === 'edit' && latest.importStage === 'usable' && !latest.samplePreview) {
        void saveDraft(latest).catch(() => {});
      }
    }, 3000);
    return () => window.clearInterval(timer);
  }, [state.phase, state.importStage, state.samplePreview, saveDraft]);

  const previousPhase = useRef(state.phase);
  useEffect(() => {
    const enteredExport = state.phase === 'exporting' && previousPhase.current !== 'exporting';
    previousPhase.current = state.phase;
    const latest = currentStateRef.current;
    if (enteredExport && !latest.samplePreview) void saveDraft(latest).catch(() => {});
  }, [state.phase, saveDraft]);

  useEffect(() => {
    const saveWhenHidden = (event: Event) => {
      const latest = currentStateRef.current;
      const hidden = event.type === 'pagehide' || document.visibilityState === 'hidden';
      if (!draftWritesBlocked.current && hidden && (latest.phase === 'edit' || latest.phase === 'exporting') && (latest.photos.length || latest.incoming.length) && !latest.samplePreview) {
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
    if (state.phase === 'edit' && !state.samplePreview) writeSession(true);
    else if (state.phase === 'done') writeSession(false);
  }, [state.phase, state.samplePreview]);

  function restoreBaseline(saved: SavedProject) {
    draftBaselineLoad.current = Promise.resolve(saved);
  }

  function resetForStartOver() {
    writeSession(false);
    draftWritesBlocked.current = false;
    draftWriteEpoch.current += 1;
    draftBaselineLoad.current = null;
    lastDraftWrite.current = null;
    setDraftDiscarding(false);
    setDraftDiscardFailed(false);
  }

  function invalidateExportCleanup() {
    exportCleanupEpoch.current += 1;
    // An unchanged editor needs a fresh save queued after any cleanup already in flight.
    lastDraftWrite.current = null;
  }

  function exportCleanupToken() {
    return exportCleanupEpoch.current;
  }

  async function removeAfterExport(snapshot: EditorState, cleanupEpoch: number): Promise<boolean> {
    if (snapshot.samplePreview || cleanupEpoch !== exportCleanupEpoch.current) return true;
    try {
      const { project: expected } = draftProject(snapshot, locale, 0);
      const expectedSignature = draftSignature(expected);
      const removal = draftQueue.current.catch(() => {}).then(async () => {
        if (cleanupEpoch !== exportCleanupEpoch.current) return true;
        const current = await loadLocalDraftInfo();
        if (cleanupEpoch !== exportCleanupEpoch.current) return true;
        const currentSignature = current ? draftSignature(current) : null;
        if (currentSignature === expectedSignature) {
          await deleteLocalDraft();
          localDraftRef.current = null;
          setLocalDraft(null);
          setDraftCheckFailed(false);
          draftBaselineLoad.current = Promise.resolve(null);
          const expectedWriteSignature = draftSignature(expected);
          if (lastDraftWrite.current?.signature === expectedWriteSignature) lastDraftWrite.current = null;
        }
        return true;
      });
      draftQueue.current = removal.then(() => {}, () => {});
      await removal;
      return true;
    } catch (error) {
      console.warn(error);
      setDraftFailed(true);
      return false;
    }
  }

  async function saveBeforeLeave(snapshot: EditorState) {
    if (snapshot.samplePreview) return true;
    try {
      await saveDraft(snapshot);
      return true;
    } catch (error) {
      console.warn(error);
      return false;
    }
  }

  async function discardDraft() {
    if (draftDiscarding) return false;
    draftWritesBlocked.current = true;
    const epoch = draftWriteEpoch.current + 1;
    draftWriteEpoch.current = epoch;
    setDraftDiscarding(true);
    setDraftDiscardFailed(false);
    try {
      const baselinePromise = getDraftBaseline();
      await draftQueue.current;
      const baseline = await baselinePromise;
      if (baseline) await saveLocalDraft(baseline.project, baseline.photos);
      else await deleteLocalDraft();
      if (epoch !== draftWriteEpoch.current) return false;
      localDraftRef.current = baseline?.project ?? null;
      setLocalDraft(localDraftRef.current);
      setDraftFailed(false);
      setDraftCheckFailed(false);
      return true;
    } catch (error) {
      console.warn(error);
      setDraftDiscardFailed(true);
      draftWritesBlocked.current = false;
      setDraftDiscarding(false);
      return false;
    }
  }

  async function deleteSavedDraft() {
    if (draftDiscarding) return false;
    const epoch = draftWriteEpoch.current + 1;
    draftWriteEpoch.current = epoch;
    setDraftDiscarding(true);
    setDraftDiscardFailed(false);
    try {
      await draftQueue.current;
      await deleteLocalDraft();
      if (epoch !== draftWriteEpoch.current) return false;
      writeSession(false);
      localDraftRef.current = null;
      setLocalDraft(null);
      draftBaselineLoad.current = Promise.resolve(null);
      lastDraftWrite.current = null;
      setDraftFailed(false);
      setDraftCheckFailed(false);
      setDraftDiscarding(false);
      return true;
    } catch (error) {
      console.warn(error);
      setDraftDiscardFailed(true);
      setDraftDiscarding(false);
      return false;
    }
  }

  return {
    localDraft,
    localDraftRef,
    draftReady,
    draftCheckFailed,
    draftSaving,
    draftFailed,
    draftDiscarding,
    draftDiscardFailed,
    currentStateRef,
    saveDraft,
    restoreBaseline,
    resetForStartOver,
    invalidateExportCleanup,
    exportCleanupToken,
    removeAfterExport,
    saveBeforeLeave,
    discardDraft,
    deleteSavedDraft,
  };
}
