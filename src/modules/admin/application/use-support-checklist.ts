"use client";

import { useCallback, useMemo } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";

import {
  getSupportChecklist,
  tickSupportAction,
  tickSupportActions,
  untickSupportAction,
  type ChecklistTickDto,
  type VacancyModule,
} from "../infrastructure/support-checklist-api";
import { readByGroups, useKnownRows, vacancyIdGroups, type GroupedRows } from "./vacancy-id-groups";

/**
 * O checklist do suporte, agora compartilhado por TODO o time (era `localStorage`
 * por navegador). Um `useQuery` só para o painel inteiro — o banner, o card e a
 * gaveta leem o mesmo cache — com escrita otimista para o tique responder na hora
 * como respondia offline. O Modo Painel recarrega as VAGAS a cada 60 s, mas o
 * checklist não tem recarga por tempo: o tique dado em outra máquina aparece
 * quando a janela volta ao foco, quando a tela é montada de novo ou quando muda o
 * conjunto de vagas (a leitura vale 30 s).
 */

export interface ChecklistTick {
  at: string;
  by: string | null;
}

export interface SupportChecklist {
  /** Ações ticadas de uma vaga, por id de ação. */
  feitasDaVaga: (vacancyId: string) => Set<string>;
  /** Quando/por quem a ação foi ticada. `undefined` = ainda não foi. */
  tique: (vacancyId: string, actionId: string) => ChecklistTick | undefined;
  /** Liga/desliga o tique. Desligar existe porque ticar errado é comum. */
  alternar: (vacancyId: string, actionId: string) => void;
  /**
   * Troca o tique antigo de uma ação por um novo, com a hora de agora: apaga e marca de novo.
   * É o tique de um titular anterior (ações revistas, P8): a API não regrava a hora de um tique
   * que já existe, então "marcar" de novo manteria a hora antiga (revisão ADM-1).
   */
  reticar: (vacancyId: string, actionId: string) => void;
  /**
   * Tica tudo que falta de uma vez, para quem resolveu a vaga no telefone. `substituir`: ids com
   * tique antigo (de outro titular), apagados antes para o tique novo levar a hora de agora.
   */
  ticarTodas: (vacancyId: string, actionIds: string[], substituir?: string[]) => void;
  /** A leitura falhou (toda ou em parte): "falta" pode não ser verdade. */
  falhou?: boolean;
  tentarDeNovo?: () => void;
}

const QUERY_KEY = ["admin", "support-checklist"] as const;
const chave = (vacancyId: string, actionId: string) => `${vacancyId}::${actionId}`;

export function useSupportChecklist(
  quemTicou?: string | null,
  /** Só Empresa liga a área de trabalho hoje; o default cobre esse caso. */
  module: VacancyModule = "bars-restaurants",
  /** As vagas que estão na tela. Sem isto, vem a lista inteira. */
  vacancyIds?: string[],
): SupportChecklist {
  const wanted = vacancyIdGroups(vacancyIds);
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: wanted ? [...QUERY_KEY, wanted.ids] : QUERY_KEY,
    queryFn: async (): Promise<GroupedRows<ChecklistTickDto>> => {
      if (!wanted) return { rows: await getSupportChecklist(), ids: null, failedIds: [] };
      return readByGroups(wanted.groups, async (group) => ({ rows: await getSupportChecklist(group), ids: group }));
    },
    enabled: !wanted || wanted.ids.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  const { current, known, failed: falhou } = useKnownRows(query);
  const data = current?.rows;

  const { porVaga, porChave } = useMemo(() => {
    const porVaga = new Map<string, Set<string>>();
    const porChave = new Map<string, ChecklistTick>();
    for (const t of data ?? []) {
      const set = porVaga.get(t.vacancyId) ?? new Set<string>();
      set.add(t.actionId);
      porVaga.set(t.vacancyId, set);
      porChave.set(chave(t.vacancyId, t.actionId), { at: t.checkedAt, by: t.by });
    }
    return { porVaga, porChave };
  }, [data]);

  const VAZIA = useMemo(() => new Set<string>(), []);

  // Patch otimista do cache: some/entra a linha na hora, e o refetch do
  // `onSettled` reconcilia com o servidor (inclusive o "por quem/quando" real).
  const patch = useCallback(
    (fn: (linhas: ChecklistTickDto[]) => ChecklistTickDto[]) => {
      // O quadro e a gaveta pedem conjuntos de vagas diferentes: o tique entra em todos.
      const anterior = qc.getQueriesData<GroupedRows<ChecklistTickDto>>({ queryKey: QUERY_KEY });
      qc.setQueriesData<GroupedRows<ChecklistTickDto>>(
        { queryKey: QUERY_KEY },
        (lido) => lido && { ...lido, rows: fn(lido.rows) },
      );
      // O que ficou de uma leitura boa também muda: senão o tique desfeito voltaria numa falha.
      if (known.current) known.current = { ...known.current, rows: fn(known.current.rows) };
      return anterior;
    },
    [qc, known],
  );

  const restaurar = useCallback(
    (anterior?: [QueryKey, GroupedRows<ChecklistTickDto> | undefined][]) => {
      for (const [key, lido] of anterior ?? []) qc.setQueryData(key, lido);
    },
    [qc],
  );

  const reconciliar = useCallback(
    () => qc.invalidateQueries({ queryKey: QUERY_KEY }),
    [qc],
  );

  const tickMut = useMutation({
    mutationFn: (v: { vacancyId: string; actionId: string }) =>
      tickSupportAction(v.vacancyId, v.actionId, module, quemTicou),
    onMutate: (v) =>
      patch((linhas) =>
        linhas.some((l) => l.vacancyId === v.vacancyId && l.actionId === v.actionId)
          ? linhas
          : [
              {
                vacancyId: v.vacancyId,
                actionId: v.actionId,
                checkedAt: new Date().toISOString(),
                by: quemTicou ?? null,
                sentTo: null,
                sentWhatsappAt: null,
              },
              ...linhas,
            ],
      ),
    onError: (_e, _v, anterior) => restaurar(anterior),
    onSettled: reconciliar,
  });

  const untickMut = useMutation({
    mutationFn: (v: { vacancyId: string; actionId: string }) =>
      untickSupportAction(v.vacancyId, v.actionId),
    onMutate: (v) =>
      patch((linhas) =>
        linhas.filter((l) => !(l.vacancyId === v.vacancyId && l.actionId === v.actionId)),
      ),
    onError: (_e, _v, anterior) => restaurar(anterior),
    onSettled: reconciliar,
  });

  // Apagar e marcar de novo numa mutação só: em duas, o tique poderia chegar antes do apagar.
  const reticarMut = useMutation({
    mutationFn: async (v: { vacancyId: string; actionId: string }) => {
      await untickSupportAction(v.vacancyId, v.actionId);
      await tickSupportAction(v.vacancyId, v.actionId, module, quemTicou);
    },
    onMutate: (v) =>
      patch((linhas) => [
        {
          vacancyId: v.vacancyId,
          actionId: v.actionId,
          checkedAt: new Date().toISOString(),
          by: quemTicou ?? null,
          sentTo: null,
          sentWhatsappAt: null,
        },
        ...linhas.filter((l) => !(l.vacancyId === v.vacancyId && l.actionId === v.actionId)),
      ]),
    onError: (_e, _v, anterior) => restaurar(anterior),
    onSettled: reconciliar,
  });

  const bulkMut = useMutation({
    mutationFn: async (v: { vacancyId: string; actionIds: string[]; substituir: string[] }) => {
      // Os tiques antigos saem antes: o upsert da API não troca a hora de quem já existe.
      await Promise.all(v.substituir.map((actionId) => untickSupportAction(v.vacancyId, actionId)));
      await tickSupportActions(v.vacancyId, v.actionIds, module, quemTicou);
    },
    onMutate: (v) =>
      patch((linhasAntes) => {
        const sai = new Set(v.substituir);
        const linhas = linhasAntes.filter((l) => !(l.vacancyId === v.vacancyId && sai.has(l.actionId)));
        const jaTem = new Set(
          linhas.filter((l) => l.vacancyId === v.vacancyId).map((l) => l.actionId),
        );
        const now = new Date().toISOString();
        const novas: ChecklistTickDto[] = v.actionIds
          .filter((id) => !jaTem.has(id))
          .map((actionId) => ({
            vacancyId: v.vacancyId,
            actionId,
            checkedAt: now,
            by: quemTicou ?? null,
            sentTo: null,
            sentWhatsappAt: null,
          }));
        return [...novas, ...linhas];
      }),
    onError: (_e, _v, anterior) => restaurar(anterior),
    onSettled: reconciliar,
  });

  const feitasDaVaga = useCallback(
    (vacancyId: string) => porVaga.get(vacancyId) ?? VAZIA,
    [porVaga, VAZIA],
  );

  const tique = useCallback(
    (vacancyId: string, actionId: string) => porChave.get(chave(vacancyId, actionId)),
    [porChave],
  );

  const alternar = useCallback(
    (vacancyId: string, actionId: string) => {
      const feita = porVaga.get(vacancyId)?.has(actionId) ?? false;
      if (feita) untickMut.mutate({ vacancyId, actionId });
      else tickMut.mutate({ vacancyId, actionId });
    },
    [porVaga, tickMut, untickMut],
  );

  const reticar = useCallback(
    (vacancyId: string, actionId: string) => reticarMut.mutate({ vacancyId, actionId }),
    [reticarMut],
  );

  const ticarTodas = useCallback(
    (vacancyId: string, actionIds: string[], substituir: string[] = []) => {
      if (actionIds.length === 0) return;
      const ids = new Set(actionIds);
      bulkMut.mutate({ vacancyId, actionIds, substituir: substituir.filter((id) => ids.has(id)) });
    },
    [bulkMut],
  );

  return { feitasDaVaga, tique, alternar, reticar, ticarTodas, falhou, tentarDeNovo: () => void query.refetch() };
}
