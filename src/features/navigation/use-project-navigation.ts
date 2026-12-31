import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { EditorState } from '../../ui/editor-state';

type Options = {
  state: EditorState;
  openingRef: MutableRefObject<number>;
  onBackAttempt: () => void;
};

/** Owns hash-based project routes and the editor's browser Back confirmation. */
export function useProjectNavigation({ state, openingRef, onBackAttempt }: Options) {
  const [ready, setReady] = useState(false);
  const [projectPage, setProjectPage] = useState('');
  const editorUrl = useRef<string | null>(null);
  const currentStateRef = useRef(state);
  currentStateRef.current = state;
  const backAttemptRef = useRef(onBackAttempt);
  backAttemptRef.current = onBackAttempt;

  useEffect(() => {
    function readHash() {
      openingRef.current += 1;
      setProjectPage(['#ai', '#import'].includes(location.hash) ? location.hash : '');
    }
    readHash();
    window.addEventListener('hashchange', readHash);
    setReady(true);
    return () => window.removeEventListener('hashchange', readHash);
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
      const current = window.history.state;
      if (current && typeof current === 'object' && '__recapStudioEditor' in current) window.history.back();
    }
  }, [state.phase, state.samplePreview]);

  useEffect(() => {
    const trapBack = () => {
      const latest = currentStateRef.current;
      if (latest.phase !== 'edit' || latest.samplePreview || editorUrl.current === null) return;
      const previous = window.history.state;
      window.history.pushState({ ...(previous && typeof previous === 'object' ? previous : {}), __recapStudioEditor: true }, '', editorUrl.current);
      if (latest.importStage === 'usable') return;
      backAttemptRef.current();
    };
    window.addEventListener('popstate', trapBack);
    return () => window.removeEventListener('popstate', trapBack);
  }, []);

  function leaveProject() {
    window.history.replaceState(window.history.state, '', location.pathname + location.search);
    setProjectPage('');
  }

  return { ready, projectPage, leaveProject };
}
