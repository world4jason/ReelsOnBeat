import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { EditorState } from '../../ui/editor-state';

export type StudioTab = 'home' | 'guide' | 'media' | 'ai' | 'drafts';

const TAB_HASH: Record<StudioTab, string> = {
  home: '',
  guide: '#guide',
  media: '#media',
  ai: '#ai',
  drafts: '#drafts',
};

function parseHash(hash: string): StudioTab {
  switch (hash) {
    case '#guide':
    case '#help':
      return 'guide';
    case '#media':
      return 'media';
    case '#ai':
      return 'ai';
    case '#drafts':
      return 'drafts';
    default:
      return 'home';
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
  const [tab, setTab] = useState<StudioTab>('home');
  const editorUrl = useRef<string | null>(null);
  const pendingReturnTab = useRef<StudioTab | null>(null);
  const currentStateRef = useRef(state);
  currentStateRef.current = state;
  const backAttemptRef = useRef(onBackAttempt);
  backAttemptRef.current = onBackAttempt;

  useEffect(() => {
    function syncFromLocation() {
      if (currentStateRef.current.phase !== 'home') return;
      openingRef.current += 1;
      setTab(parseHash(location.hash));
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
    if (state.phase === 'edit' && !state.samplePreview && editorUrl.current === null) {
      editorUrl.current = location.href;
      const previous = window.history.state;
      const marker = { ...(previous && typeof previous === 'object' ? previous : {}), __recapStudioEditor: true };
      window.history.pushState(marker, '', editorUrl.current);
    } else if (state.phase !== 'edit' && state.phase !== 'exporting' && editorUrl.current !== null) {
      // Keep the editor entry during encoding. A failed capability probe may
      // return to edit before history.back() delivers its asynchronous popstate.
      editorUrl.current = null;
      const targetTab = pendingReturnTab.current;
      pendingReturnTab.current = null;
      const current = window.history.state;
      if (targetTab !== null) {
        const nextState = current && typeof current === 'object' && '__recapStudioEditor' in current
          ? (() => {
              const { __recapStudioEditor: _marker, ...rest } = current;
              return rest;
            })()
          : current;
        window.history.replaceState(nextState, '', location.pathname + location.search + TAB_HASH[targetTab]);
        setTab(targetTab);
      } else if (current && typeof current === 'object' && '__recapStudioEditor' in current) {
        window.history.back();
      }
    } else if (state.phase === 'home' && pendingReturnTab.current !== null) {
      const targetTab = pendingReturnTab.current;
      pendingReturnTab.current = null;
      window.history.replaceState(window.history.state, '', location.pathname + location.search + TAB_HASH[targetTab]);
      setTab(targetTab);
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

  const openTab = useCallback((nextTab: StudioTab, options?: { replace?: boolean }) => {
    const nextHash = TAB_HASH[nextTab];
    const nextUrl = location.pathname + location.search + nextHash;
    if (options?.replace || location.hash === nextHash) {
      window.history.replaceState(window.history.state, '', nextUrl);
    } else {
      window.history.pushState(null, '', nextUrl);
    }
    setTab(nextTab);
    window.scrollTo({ top: 0 });
  }, []);

  const clearHashForEditor = useCallback(() => {
    if (['#guide', '#help', '#media', '#ai', '#drafts'].includes(location.hash)) {
      window.history.replaceState(window.history.state, '', location.pathname + location.search);
    }
    setTab('home');
  }, []);

  const returnToTab = useCallback((nextTab: StudioTab) => {
    pendingReturnTab.current = nextTab;
  }, []);

  const leaveProject = useCallback(() => {
    openTab('home', { replace: true });
  }, [openTab]);

  return {
    ready,
    tab,
    openTab,
    clearHashForEditor,
    returnToTab,
    leaveProject,
  };
}
