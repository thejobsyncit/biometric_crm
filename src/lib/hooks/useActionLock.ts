"use client";

import { useCallback, useRef, useState } from "react";

/**
 * Prevents duplicate button clicks / double-submissions while an async action is in flight.
 */
export function useActionLock() {
  const inFlightRef = useRef<Set<string>>(new Set());
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const runLocked = useCallback(
    async <T>(key: string, fn: () => Promise<T>): Promise<T | undefined> => {
      if (inFlightRef.current.has(key)) return undefined;
      inFlightRef.current.add(key);
      setBusyKey(key);
      try {
        return await fn();
      } finally {
        inFlightRef.current.delete(key);
        setBusyKey((prev) => (prev === key ? null : prev));
      }
    },
    []
  );

  const isBusy = useCallback((key?: string) => {
    if (!key) return busyKey !== null;
    return busyKey === key;
  }, [busyKey]);

  return { busyKey, isBusy, runLocked };
}
