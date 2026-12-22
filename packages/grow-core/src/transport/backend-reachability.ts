"use client";

import { useEffect, useSyncExternalStore } from "react";

// Set by a terminal network failure, cleared by a backend response or the browser's `online` event.
// Lives outside React so the query client can set it from its cache callbacks.
let unreachable = false;
const listeners = new Set<() => void>();

const setUnreachable = (value: boolean) => {
  if (unreachable === value) return;
  unreachable = value;
  listeners.forEach((listener) => listener());
};

export const markBackendUnreachable = () => setUnreachable(true);
export const markBackendReachable = () => setUnreachable(false);

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useBackendReachable = (): boolean => {
  useEffect(() => {
    window.addEventListener("online", markBackendReachable);
    return () => window.removeEventListener("online", markBackendReachable);
  }, []);
  return useSyncExternalStore(subscribe, () => !unreachable, () => true);
};
