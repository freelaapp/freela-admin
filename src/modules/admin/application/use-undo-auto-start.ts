import { useMutation, useQueryClient } from "@tanstack/react-query";

import { undoAutoStart } from "../infrastructure/vacancy-ops-api";

/**
 * Residual API-6 (lote da reunião de 30/11): o suporte desfaz o início automático pela localização.
 * `onSettled`, e não `onSuccess`: relê a vaga TAMBÉM quando a API recusa (409 "a vaga mudou", 422
 * "o turno acabou"), porque a recusa quer dizer que a tela mostra um estado que o servidor já não
 * tem (o mesmo motivo do `useAdminRemoveCandidacy`). Relê o detalhe, a lista, os candidatos e os
 * suplentes (o "Não chegou" pode ter chamado o suplente).
 */
export function useUndoAutoStart(vacancyId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => undoAutoStart(vacancyId),
    onSettled: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: ["admin", "vacancy-operations", vacancyId] }),
        qc.invalidateQueries({ queryKey: ["admin", "vacancies"] }),
        qc.invalidateQueries({ queryKey: ["admin", "vacancy-candidacies", vacancyId] }),
        qc.invalidateQueries({ queryKey: ["admin", "vacancy-reserves", vacancyId] }),
      ]),
  });
}
