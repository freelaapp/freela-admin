"use client";

import { useCallback } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { findAdminVacancy, type VacancyItem } from "../infrastructure/admin-api";

// O prefixo ["admin", "vacancies"] é o que as ações da vaga invalidam: a avulsa relê junto.
const chaveDaVaga = (id: string) => ["admin", "vacancies", "por-id", id];

/**
 * Uma vaga que não está na lista carregada (de outro período ou de outro consultor). `ultima` = a
 * última linha mostrada, que vale até a resposta chegar se for a da mesma vaga.
 */
export function useAdminVacancyById(id: string | null, ultima?: VacancyItem) {
  return useQuery({
    queryKey: chaveDaVaga(id ?? ""),
    queryFn: () => findAdminVacancy(id!),
    enabled: !!id,
    placeholderData: ultima?.id === id ? ultima : undefined,
    staleTime: 30000,
    retry: 1,
  });
}

/** Procura uma vaga pelo id ou código e a deixa pronta para o `useAdminVacancyById`. */
export function useFindAdminVacancy() {
  const queryClient = useQueryClient();
  return useCallback(
    async (idOuCodigo: string): Promise<VacancyItem | null> => {
      const vaga = await findAdminVacancy(idOuCodigo);
      if (vaga) queryClient.setQueryData(chaveDaVaga(vaga.id), vaga);
      return vaga;
    },
    [queryClient],
  );
}
