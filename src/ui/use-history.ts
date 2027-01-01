import { useCallback, useEffect, useRef, useState } from 'react';
import type { Locale } from '../i18n';
import type { ExportQuality } from '../core/export-size';
import {
  deleteProject,
  type ListedProject,
  listProjects,
  loadProject,
  saveProject,
  StorageError,
} from '../storage/history';
import { type EditorState, toProject } from './editor-state';

/** The history as the screens see it. No failure here ever reaches the export. */
export function useHistory(atHome: boolean) {
  const [projects, setProjects] = useState<readonly ListedProject[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const [openFailed, setOpenFailed] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  /** Records that turned out to be damaged when opened. Hidden like the others, and kept. */
  const damaged = useRef(new Set<string>());
  /** Why the video just made was not kept. */
  const [notSaved, setNotSaved] = useState<StorageError['reason'] | null>(null);

  const refresh = useCallback(
    () =>
      listProjects().then(
        (listed) => setProjects(listed.filter((project) => !damaged.current.has(project.id))),
        (error: unknown) => {
          console.warn(error);
          setUnavailable(true);
        },
      ),
    [],
  );

  useEffect(() => {
    if (atHome) void refresh();
    else {
      setOpenFailed(false);
      setDeleteFailed(false);
    }
  }, [atHome, refresh]);

  /** Keeps the video just made from `state` as the record `id`. */
  const save = async (
    state: EditorState,
    id: string,
    locale: Locale,
    output?: { seconds: number; bytes: number; quality: ExportQuality },
  ): Promise<boolean> => {
    setNotSaved(null);
    try {
      const project = toProject(state, id, locale, Date.now());
      const first = await saveProject({
        ...project,
        ...(output && { exportQuality: output.quality, outputSeconds: output.seconds, outputBytes: output.bytes }),
      }, state.photos);
      // Asked once, with the first video: keeps the browser from clearing it when space runs low.
      if (first) void navigator.storage?.persist?.().catch(() => {});
      // The home page may already be on screen.
      void refresh();
      return true;
    } catch (error) {
      console.warn(error);
      setNotSaved(error instanceof StorageError ? error.reason : 'failed');
      return false;
    }
  };

  const load = async (id: string) => {
    setOpenFailed(false);
    setDeleteFailed(false);
    try {
      const saved = await loadProject(id);
      if (!saved) {
        setOpenFailed(true);
        damaged.current.add(id);
        await refresh();
      }
      return saved;
    } catch (error) {
      console.warn(error);
      setOpenFailed(true);
      return null;
    }
  };

  const remove = async (id: string) => {
    setOpenFailed(false);
    setDeleteFailed(false);
    try {
      await deleteProject(id);
    } catch (error) {
      console.warn(error);
      setDeleteFailed(true);
    }
    await refresh();
  };

  return { projects, unavailable, openFailed, deleteFailed, notSaved, save, load, remove };
}
