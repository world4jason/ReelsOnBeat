import { useCallback, useEffect, useRef, useState, type Dispatch, type MutableRefObject } from 'react';
import type { Locale } from '../../i18n';
import { LOCAL_DRAFT_ID, deleteLocalDraft, loadLocalDraftInfo, loadProject, saveLocalDraft, type Project, type SavedProject } from '../../storage/history';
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
  const draftWritesBlocked = useRef(false);
  const pendingDraftWrites = useRef(0);
  const lastDraftWrite = useRef<{ snapshot: EditorState; write: Promise<void> } | null>(null);
  const currentStateRef = useRef(state);
  currentStateRef.current = state;

  function getDraftBaseline(): Promise<SavedProject | null> {
    if (!draftBaselineLoad.current) draftBaselineLoad.current = loadProject(LOCAL_DRAFT_ID);
    return draftBaselineLoad.current;
  }

  const saveDraft = useCallback((snapshot: EditorState): Promise<void> => {
    if ((!snapshot.photos.length && !snapshot.incoming.length) || draftWritesBlocked.current) return Promise.resolve();
    if (lastDraftWrite.current?.snapshot === snapshot) return lastDraftWrite.current.write;
    const stableSnapshot = snapshot.importStage === 'usable' && snapshot.incoming.length
      ? { ...snapshot, photos: [...snapshot.photos, ...snapshot.incoming] }
      : snapshot;
    const project = { ...toProject(stableSnapshot, LOCAL_DRAFT_ID, stableSnapshot.videoLocale ?? locale, Date.now()), draft: true };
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
      pendingDraftWrites.current -= 1;
      setDraftSaving(pendingDraftWrites.current > 0);
    });
    return write;
  }, [locale]);

  useEffect(() => {
    let live = true;
    const resumeAfterReload = readSession() && !['#ai', '#import'].includes(location.hash);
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

  const previousDraftPhotos = useRef(state.photos);
  useEffect(() => {
    if (state.phase === 'home') previousDraftPhotos.current = state.photos;
    if (state.phase !== 'edit' || !state.photos.length || state.samplePreview) return;
    if (previousDraftPhotos.current !== state.photos) {
      previousDraftPhotos.current = state.photos;
      if (state.importStage !== 'usable') {
        void saveDraft(state).catch(() => {});
        return;
      }
    }
    if (state.importStage === 'usable') return;
    const timer = window.setTimeout(() => { void saveDraft(state).catch(() => {}); }, 900);
    return () => window.clearTimeout(timer);
  }, [state, saveDraft]);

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
    if (enteredExport && !state.samplePreview) void saveDraft(state).catch(() => {});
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

  function removeAfterExport(samplePreview: boolean) {
    if (samplePreview) return;
    void draftQueue.current.then(() => deleteLocalDraft()).then(() => {
      localDraftRef.current = null;
      setLocalDraft(null);
      setDraftCheckFailed(false);
    }, (error: unknown) => {
      console.warn(error);
      setDraftFailed(true);
    });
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
    removeAfterExport,
    saveBeforeLeave,
    discardDraft,
  };
}
