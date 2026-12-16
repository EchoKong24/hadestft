import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "hades-favorite-comps";

export function readFavoriteIds(storage?: Pick<Storage, "getItem"> | null): string[] {
  const store = storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
  if (!store) return [];
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return [...new Set(parsed.filter((v): v is string => typeof v === "string" && v.length > 0))];
  } catch {
    return [];
  }
}

export function writeFavoriteIds(ids: readonly string[], storage?: Pick<Storage, "setItem"> | null): void {
  const store = storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
  if (!store) return;
  try {
    store.setItem(STORAGE_KEY, JSON.stringify([...new Set(ids)]));
  } catch {
    // Private browsing or quota limits can reject storage writes.
  }
}

export function toggleFavoriteId(ids: readonly string[], id: string): string[] {
  if (!id) return [...ids];
  return ids.includes(id) ? ids.filter((item) => item !== id) : [id, ...ids];
}

export function useFavorites() {
  const [ids, setIds] = useState<string[]>(() => readFavoriteIds());

  useEffect(() => {
    writeFavoriteIds(ids);
  }, [ids]);

  const toggle = useCallback((id: string) => {
    setIds((cur) => toggleFavoriteId(cur, id));
  }, []);

  const clear = useCallback(() => {
    setIds([]);
  }, []);

  const isFavorite = useCallback((id: string) => ids.includes(id), [ids]);

  return { ids, isFavorite, toggle, clear };
}
