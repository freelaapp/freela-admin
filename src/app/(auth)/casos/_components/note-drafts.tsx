"use client";

import { createContext, useContext, useState } from "react";

/**
 * O que foi digitado na nota e ainda não foi guardado, por caso. Mora no layout da Central, que não
 * remonta ao trocar de caso. Só na memória: nunca no endereço nem no navegador.
 */
const NoteDrafts = createContext<Map<string, string> | null>(null);

export function NoteDraftsProvider({ children }: { children: React.ReactNode }) {
  const [drafts] = useState(() => new Map<string, string>());
  return <NoteDrafts.Provider value={drafts}>{children}</NoteDrafts.Provider>;
}

export const useNoteDrafts = () => useContext(NoteDrafts);
