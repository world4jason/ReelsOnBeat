import { useCallback, useEffect, useMemo, useState } from 'react';
import { STORAGE_NS } from '../../config/storage';
import type { TemplateId } from '../../templates/contract';
import { offered } from '../../templates/registry';

const FAVORITES_KEY = `${STORAGE_NS}.favoriteTemplates`;
const SYNC_EVENT = 'reelsonbeat:favorites-changed';
const validIds = new Set<string>(offered.map((tpl) => tpl.id));

function readStoredFavorites(): TemplateId[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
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
    return [];
  }
}

function writeStoredFavorites(list: readonly TemplateId[]) {
  try {
    window.localStorage.setItem(FAVORITES_KEY, JSON.stringify(list));
  } catch {
    // Private browsing or quota limits still allow in-session starring.
  }
}

/** Persists user-starred templates locally and keeps Home + StoryViewer + Editor in sync. */
export function useFavoriteTemplates() {
  const [favorites, setFavorites] = useState<readonly TemplateId[]>([]);

  useEffect(() => {
    setFavorites(readStoredFavorites());
    const sync = () => setFavorites(readStoredFavorites());
    const onStorage = (event: StorageEvent) => {
      if (event.key === FAVORITES_KEY || event.key === null) sync();
    };
    window.addEventListener(SYNC_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(SYNC_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const favoriteSet = useMemo(() => new Set<TemplateId>(favorites), [favorites]);

  const isFavorite = useCallback((id: TemplateId) => favoriteSet.has(id), [favoriteSet]);

  const toggleFavorite = useCallback((id: TemplateId) => {
    setFavorites((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [id, ...current];
      writeStoredFavorites(next);
      window.dispatchEvent(new Event(SYNC_EVENT));
      return next;
    });
  }, []);

  return {
    favorites,
    favoriteSet,
    count: favorites.length,
    isFavorite,
    toggleFavorite,
  };
}
