import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react';
import { STORAGE_NS } from '../../config/storage';
import type { TemplateId } from '../../templates/contract';
import { offered } from '../../templates/registry';

const FAVORITES_KEY = `${STORAGE_NS}.favoriteTemplates`;
const validIds = new Set<string>(offered.map((tpl) => tpl.id));
const EMPTY: readonly TemplateId[] = [];
const listeners = new Set<() => void>();

let snapshot: readonly TemplateId[] = EMPTY;
let initialized = false;

function readStoredFavorites(): readonly TemplateId[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return EMPTY;
    const seen = new Set<TemplateId>();
    const list: TemplateId[] = [];
    for (const item of parsed) {
      if (typeof item === 'string' && validIds.has(item) && !seen.has(item as TemplateId)) {
        seen.add(item as TemplateId);
        list.push(item as TemplateId);
      }
    }
    return list;
  } catch {
    return EMPTY;
  }
}

function writeStoredFavorites(list: readonly TemplateId[]) {
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(list));
  } catch {
    // Private browsing or quota limits still allow in-session starring.
  }
}

function notify() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return snapshot;
}

function getServerSnapshot() {
  return EMPTY;
}

function hydrateFromStorage() {
  if (typeof window === 'undefined') return;
  const next = readStoredFavorites();
  initialized = true;
  if (next.length !== snapshot.length || next.some((id, index) => id !== snapshot[index])) {
    snapshot = next;
    notify();
  }
}

function toggleFavoriteInStore(id: TemplateId) {
  if (!initialized && typeof window !== 'undefined') {
    snapshot = readStoredFavorites();
    initialized = true;
  }
  snapshot = snapshot.includes(id) ? snapshot.filter((item) => item !== id) : [id, ...snapshot];
  writeStoredFavorites(snapshot);
  notify();
}

/** Persists user-starred templates locally and keeps Home + StoryViewer in sync without updater side effects. */
export function useFavoriteTemplates() {
  const favorites = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    hydrateFromStorage();
    const onStorage = (event: StorageEvent) => {
      if (event.key === FAVORITES_KEY || event.key === null) hydrateFromStorage();
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const favoriteSet = useMemo(() => new Set<TemplateId>(favorites), [favorites]);
  const isFavorite = useCallback((id: TemplateId) => favoriteSet.has(id), [favoriteSet]);
  const toggleFavorite = useCallback((id: TemplateId) => {
    toggleFavoriteInStore(id);
  }, []);

  return {
    favorites,
    favoriteSet,
    count: favorites.length,
    isFavorite,
    toggleFavorite,
  };
}
