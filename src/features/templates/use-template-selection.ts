import { useCallback, type Dispatch } from 'react';
import type { TemplateId } from '../../templates/contract';
import type { Action } from '../../ui/editor-state';

/** Keeps template switching on the editor reducer's single state transition path. */
export function useTemplateSelection(dispatch: Dispatch<Action>) {
  return useCallback((templateId: TemplateId) => {
    dispatch({ type: 'templateSet', templateId });
  }, [dispatch]);
}
