"use client";

import { useCallback, useEffect, useState } from "react";

/**
 * O grupo aberto de uma aba, guardado no endereço (`?grupo=chegada`): o link compartilhado e o F5
 * caem no mesmo lugar. Lê `window.location` num efeito (sem `useSearchParams`, que pediria Suspense
 * no build estático) e grava com `history.replaceState`, que o Next já sincroniza com o roteador.
 */
export function useGroupParam(): readonly [string | null, (id: string | null) => void] {
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    setOpen(new URLSearchParams(window.location.search).get("grupo") || null);
  }, []);

  const change = useCallback((id: string | null) => {
    setOpen(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("grupo", id);
    else url.searchParams.delete("grupo");
    window.history.replaceState(window.history.state, "", url);
  }, []);

  return [open, change] as const;
}
