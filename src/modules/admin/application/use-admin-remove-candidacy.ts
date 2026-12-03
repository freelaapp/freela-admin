"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { adminRemoveCandidacy } from "../infrastructure/admin-api";

export function useAdminRemoveCandidacy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      vacancyId,
      candidacyId,
      reason,
    }: {
      vacancyId: string;
      candidacyId: string;
      reason?: string;
    }) => adminRemoveCandidacy(vacancyId, candidacyId, reason),
    // `onSettled` e nao `onSuccess`: recarrega a lista TAMBEM quando falha.
    //
    // A recusa mais comum aqui e 422 "a candidatura nao esta mais ativa" — e ela
    // significa exatamente que a tela esta mostrando um estado que o servidor ja
    // nao tem. Era o pior momento possivel para NAO recarregar: em 19/08/2026
    // uma profissional desistiu as 19:12, a tela seguiu exibindo-a como
    // vinculada, e o botao "Confirmar desvinculo" foi clicado DEZ vezes contra
    // um vinculo que nao existia mais.
    //
    // As reservas também: tirar o titular muda o que a seção Suplentes mostra (o escolhido
    // some de lá). Esta rota não mexe na lista de suplentes.
    //
    // E o detalhe `/operations` do modo operacional: o `principal` dele vem da candidatura
    // aceita. Sem reler, o cartão seguia mostrando a pessoa removida como Titular (com WhatsApp e
    // Ligar) até a releitura de 60 s, em vez de "Vaga sem titular" (revisão de 02/12).
    onSettled: (_data, _error, { vacancyId }) => {
      qc.invalidateQueries({ queryKey: ["admin", "vacancies"] });
      qc.invalidateQueries({ queryKey: ["admin", "vacancy-candidacies"] });
      qc.invalidateQueries({ queryKey: ["admin", "vacancy-reserves", vacancyId] });
      qc.invalidateQueries({ queryKey: ["admin", "vacancy-operations", vacancyId] });
    },
  });
}
