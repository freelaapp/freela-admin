"use client";

import { useEffect, useState } from "react";

/** O valor depois de `delayMs` sem mudar (espera a pessoa parar de digitar). */
export function useDebounced<T>(value: T, delayMs = 400): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}
