"use client";

import { useEffect, useState } from "react";

/** O relógio da tela anda sozinho entre as atualizações ("esperando há X", "hoje às 14h05"). */
export function useNow(intervalMs: number): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
