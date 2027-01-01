import { useEffect, useRef, useState } from 'react';
import type { EditorState } from '../../ui/editor-state';

type Options = {
  phase: EditorState['phase'];
  samplePreview: boolean;
  draftReady: boolean;
  hasDraft: () => boolean;
  draftVersion: string | null;
  draftCheckFailed: boolean;
};

/** Keeps an existing local draft until the user chooses to replace it. */
export function useNewProjectGuard({ phase, samplePreview, draftReady, hasDraft, draftVersion, draftCheckFailed }: Options) {
  const [replaceDraftAction, setReplaceDraftAction] = useState<(() => void) | null>(null);
  const [pendingDraftCheckAction, setPendingDraftCheckAction] = useState<(() => void) | null>(null);
  const draftActionTrigger = useRef<HTMLElement | null>(null);
  const hasDraftRef = useRef(hasDraft);
  hasDraftRef.current = hasDraft;
  const draftVersionRef = useRef(draftVersion);
  draftVersionRef.current = draftVersion;
  const acceptedDraftVersion = useRef<string | null>(null);

  function requestNewProject(run: () => void, trigger?: HTMLElement | null) {
    if (phase !== 'home' && !samplePreview) {
      run();
      return;
    }
    if (!draftReady) {
      draftActionTrigger.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      setPendingDraftCheckAction(() => run);
      return;
    }
    if (!hasDraft() && !draftCheckFailed) {
      run();
      return;
    }
    if (draftVersion && acceptedDraftVersion.current === draftVersion) {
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
    if (hasDraftRef.current() || draftCheckFailed) setReplaceDraftAction(() => action);
    else action();
  }, [draftReady, draftCheckFailed, pendingDraftCheckAction]);

  function cancelReplacement() { setReplaceDraftAction(null); }
  function startNew(dialog?: HTMLDialogElement | null) {
    const action = replaceDraftAction;
    acceptedDraftVersion.current = draftVersionRef.current;
    setReplaceDraftAction(null);
    if (dialog?.open) dialog.close();
    action?.();
  }

  return { replaceDraftAction, draftActionTrigger, requestNewProject, cancelReplacement, startNew };
}
