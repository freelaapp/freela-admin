"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  adminAcceptCandidacy,
  adminConfirmCandidacy,
  adminConfirmPrestartByPhone,
  adminReinstateCandidacy,
  adminRestoreCandidacy,
  getVacancyCandidacies,
  type SupportAuthorizationBody,
} from "../infrastructure/admin-api";

export function useVacancyCandidacies(vacancyId: string | null) {
  return useQuery({
    queryKey: ["admin", "vacancy-candidacies", vacancyId],
    queryFn: () => getVacancyCandidacies(vacancyId as string),
    enabled: !!vacancyId,
    staleTime: 30000,
  });
}

/**
 * Confirma a presença do freelancer pelo painel.
 *
 * Invalida a lista da PRÓPRIA vaga: sem isso o cartão continuaria mostrando
 * "aguardando confirmação" depois de confirmar, e o operador clicaria de novo.
 */
export function useConfirmCandidacy(vacancyId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (candidacyId: string) => adminConfirmCandidacy(candidacyId),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["admin", "vacancy-candidacies", vacancyId],
      });
    },
  });
}

/**
 * "Confirmar por telefone" da confirmação do dia. Recarrega a vaga aberta no
 * modal (se houver) e o painel "Confirmação do dia".
 */
export function useConfirmPrestartByPhone(vacancyId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (candidacyId: string) => adminConfirmPrestartByPhone(candidacyId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "vacancy-candidacies", vacancyId] });
      queryClient.invalidateQueries({ queryKey: ["admin", "prestart-checks"] });
    },
  });
}

/**
 * Coloca na vaga um candidato PENDENTE, no lugar do contratante.
 *
 * Invalida a lista de vagas junto com a da própria vaga: o aceite pode FECHAR
 * a vaga, então a tabela atrás do modal fica errada se não recarregar.
 */
export function useAcceptCandidacy(vacancyId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    // K9: o id sozinho é o pedido de sempre; com `authorization` é o reenvio depois do 422
    // SUPPORT_AUTHORIZATION_REQUIRED, com quem da empresa autorizou.
    mutationFn: (input: string | { candidacyId: string; authorization?: SupportAuthorizationBody }) =>
      typeof input === "string"
        ? adminAcceptCandidacy(input)
        : adminAcceptCandidacy(input.candidacyId, input.authorization),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "vacancy-candidacies", vacancyId] });
      queryClient.invalidateQueries({ queryKey: ["admin", "vacancies"] });
    },
  });
}

/**
 * Recoloca na vaga quem foi desalocado por não confirmar no link.
 *
 * Invalida a lista de vagas junto com a da própria vaga: a operação FECHA a
 * vaga de volta, então a tabela atrás do modal fica errada se não recarregar.
 */
export function useReinstateCandidacy(vacancyId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (candidacyId: string) => adminReinstateCandidacy(candidacyId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "vacancy-candidacies", vacancyId] });
      queryClient.invalidateQueries({ queryKey: ["admin", "vacancies"] });
    },
  });
}

/**
 * "Voltar para candidatos": recusado/não selecionado volta a PENDENTE. Só a lista
 * da própria vaga muda (a vaga continua aberta), mas a tabela de vagas conta
 * candidatos — recarrega as duas.
 */
export function useRestoreCandidacy(vacancyId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (candidacyId: string) => adminRestoreCandidacy(candidacyId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin", "vacancy-candidacies", vacancyId] });
      queryClient.invalidateQueries({ queryKey: ["admin", "vacancies"] });
    },
  });
}
