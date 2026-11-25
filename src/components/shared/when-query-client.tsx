"use client";

import { useContext, type ReactNode } from "react";
import { QueryClientContext } from "@tanstack/react-query";

/**
 * Só renderiza os filhos quando há um `QueryClientProvider` acima.
 *
 * Risco trabalhista, F4 (E7): as peças novas que leem a API entram em telas antigas cujo teste monta a
 * página SEM provider (ex.: `empresas/_tests/page.test.tsx`). No app o provider está sempre no layout,
 * então isto nunca esconde nada de verdade; nos testes antigos, a peça nova simplesmente não aparece
 * e a regressão do estado de hoje continua valendo sem editar o teste.
 */
export function WhenQueryClient({ children }: { children: ReactNode }) {
  const client = useContext(QueryClientContext);
  if (!client) return null;
  return <>{children}</>;
}
