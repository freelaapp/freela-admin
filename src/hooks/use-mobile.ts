"use client";

import { useSyncExternalStore } from "react";

const MOBILE_BREAKPOINT = 768;
const QUERY = `(max-width: ${MOBILE_BREAKPOINT - 1}px)`;

function subscribe(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const mql = window.matchMedia(QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

const getSnapshot = () =>
  typeof window.matchMedia === "function" && window.innerWidth < MOBILE_BREAKPOINT;

/** `null` = ainda não sei (servidor e primeira pintura). Sem `matchMedia` (testes), `false`. */
export function useIsMobile(): boolean | null {
  return useSyncExternalStore<boolean | null>(subscribe, getSnapshot, () => null);
}
