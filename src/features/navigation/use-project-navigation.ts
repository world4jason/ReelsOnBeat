import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { EditorState } from '../../ui/editor-state';

export type StudioTab = 'home' | 'guide' | 'media' | 'ai' | 'drafts';

type RouteState = {
  tab: StudioTab;
  importFocused: boolean;
};

const TAB_HASH: Record<StudioTab, string> = {
  home: '',
  guide: '#guide',
  media: '#media',
  ai: '#ai',
  drafts: '#drafts',
};

function parseHash(hash: string): RouteState {
  switch (hash) {
    case '#guide':
    case '#help':
      return { tab: 'guide', importFocused: false };
    case '#media':
      return { tab: 'media', importFocused: false };
    case '#ai':
      return { tab: 'ai', importFocused: false };
    case '#import':
      return { tab: 'drafts', importFocused: true };
    case '#drafts':
      return { tab: 'drafts', importFocused: false };
    default:
      return { tab: 'home', importFocused: false };
  }
}

type Options = {
  state: EditorState;
  openingRef: MutableRefObject<number>;
  onBackAttempt: () => void;
};

/** Owns hash-based studio tabs and the editor's browser Back confirmation. */
export function useProjectNavigation({ state, openingRef, onBackAttempt }: Options) {
  const [ready, setReady] = useState(false);
  const [route, setRoute] = useState<RouteState>({ tab: 'home', importFocused: false });
  const editorUrl = useRef<string | null>(null);
  const keepCompletedProjectEntry = useRef(false);
  const pendingReturnTab = useRef<StudioTab | null>(null);
  const currentStateRef = useRef(state);
  currentStateRef.current = state;
  const backAttemptRef = useRef(onBackAttempt);
  backAttemptRef.current = onBackAttempt;

  useEffect(() => {
    function syncFromLocation() {
      if (currentStateRef.current.phase !== 'home') return;
      openingRef.current += 1;
      setRoute(parseHash(location.hash));
    }
    syncFromLocation();
    window.addEventListener('hashchange', syncFromLocation);
    window.addEventListener('popstate', syncFromLocation);
    setReady(true);
    return () => {
      window.removeEventListener('hashchange', syncFromLocation);
      window.removeEventListener('popstate', syncFromLocation);
    };
  }, [openingRef]);

  useEffect(() => {
    if (state.phase === 'home') keepCompletedProjectEntry.current = false;
    if (state.phase === 'edit' && !state.samplePreview && editorUrl.current === null) {
      editorUrl.current = location.href;
      const previous = window.history.state;
      const marker = { ...(previous && typeof previous === 'object' ? previous : {}), __recapStudioEditor: true };
      window.history.pushState(marker, '', editorUrl.current);
    } else if (state.phase !== 'edit' && state.phase !== 'exporting' && editorUrl.current !== null) {
      // Keep the editor entry during encoding. A failed capability probe may
      // return to edit before history.back() delivers its asynchronous popstate.
      const url = editorUrl.current;
      editorUrl.current = null;
      const targetTab = pendingReturnTab.current;
      pendingReturnTab.current = null;
      const current = window.history.state;
      const keepCompletedEntry = state.phase === 'done' && keepCompletedProjectEntry.current;
      if (!keepCompletedEntry) keepCompletedProjectEntry.current = false;
      if (targetTab !== null) {
        const nextState = current && typeof current === 'object' && '__recapStudioEditor' in current
          ? (() => {
              const { __recapStudioEditor: _marker, ...rest } = current;
              return rest;
            })()
          : current;
        window.history.replaceState(nextState, '', location.pathname + location.search + TAB_HASH[targetTab]);
        setRoute({ tab: targetTab, importFocused: false });
      } else if (current && typeof current === 'object' && '__recapStudioEditor' in current) {
        if (keepCompletedEntry) {
          const { __recapStudioEditor: _marker, ...next } = current;
          window.history.replaceState(next, '', url);
        } else {
          window.history.back();
        }
      }
    } else if (state.phase === 'home' && pendingReturnTab.current !== null) {
      const targetTab = pendingReturnTab.current;
      pendingReturnTab.current = null;
      window.history.replaceState(window.history.state, '', location.pathname + location.search + TAB_HASH[targetTab]);
      setRoute({ tab: targetTab, importFocused: false });
    }
  }, [state.phase, state.samplePreview]);

  useEffect(() => {
    const trapBack = () => {
      const latest = currentStateRef.current;
      if (latest.phase !== 'edit' || latest.samplePreview || editorUrl.current === null) return;
      const previous = window.history.state;
      window.history.pushState(
        { ...(previous && typeof previous === 'object' ? previous : {}), __recapStudioEditor: true },
        '',
        editorUrl.current,
      );
      if (latest.importStage === 'usable') return;
      backAttemptRef.current();
    };
    window.addEventListener('popstate', trapBack);
    return () => window.removeEventListener('popstate', trapBack);
  }, []);

  const openTab = useCallback((tab: StudioTab, options?: { replace?: boolean; importFocused?: boolean }) => {
    const nextHash = options?.importFocused && tab === 'drafts' ? '#import' : TAB_HASH[tab];
    const nextUrl = location.pathname + location.search + nextHash;
    if (options?.replace || location.hash === nextHash) {
      window.history.replaceState(window.history.state, '', nextUrl);
    } else {
      window.history.pushState(null, '', nextUrl);
    }
    setRoute({ tab, importFocused: Boolean(options?.importFocused && tab === 'drafts') });
    window.scrollTo({ top: 0 });
  }, []);

  const clearHashForEditor = useCallback((keepOnComplete = false) => {
    keepCompletedProjectEntry.current = keepOnComplete;
    if (['#guide', '#help', '#media', '#ai', '#import', '#drafts'].includes(location.hash)) {
      window.history.replaceState(window.history.state, '', location.pathname + location.search);
    }
    setRoute({ tab: 'home', importFocused: false });
  }, []);

  const returnToTab = useCallback((tab: StudioTab) => {
    pendingReturnTab.current = tab;
  }, []);

  const leaveProject = useCallback(() => {
    keepCompletedProjectEntry.current = false;
    openTab('home', { replace: true });
  }, [openTab]);

  const leaveProjectForEditor = useCallback(() => {
    clearHashForEditor(true);
  }, [clearHashForEditor]);

  return {
    ready,
    tab: route.tab,
    importFocused: route.importFocused,
    openTab,
    clearHashForEditor,
    returnToTab,
    leaveProject,
    leaveProjectForEditor,
  };
}
