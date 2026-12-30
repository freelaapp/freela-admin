import { useEffect } from "react";

/** O nome da aba do navegador enquanto esta tela está aberta. Ao sair, volta o de antes. */
export function useTabTitle(title: string) {
  useEffect(() => {
    const before = document.title;
    document.title = title;
    return () => {
      document.title = before;
    };
  }, [title]);
}
