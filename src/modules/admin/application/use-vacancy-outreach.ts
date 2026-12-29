import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  getCompatibleFreelancers,
  getVacancyOutreach,
  outreachKey,
  resendVacancyGroupMessage,
  sendCompatibleInvites,
  sendVacancyStageMessage,
  type OutreachRecord,
  type OutreachStage,
} from "../infrastructure/vacancy-outreach-api";
import { readByGroups, useKnownRows, vacancyIdGroups, type GroupedRows } from "./vacancy-id-groups";

/**
 * Avisos já enviados, indexados por (vaga, etapa).
 *
 * Uma consulta só para o painel inteiro, não uma por card: são dezenas de
 * vagas na tela, e o dado é o mesmo para todas.
 */
export function useVacancyOutreach(vacancyIds?: string[]) {
  const wanted = vacancyIdGroups(vacancyIds);
  const query = useQuery({
    queryKey: wanted ? ["admin", "vacancy-outreach", wanted.ids] : ["admin", "vacancy-outreach"],
    queryFn: async (): Promise<GroupedRows<OutreachRecord>> => {
      if (!wanted) return { rows: await getVacancyOutreach(), ids: null, failedIds: [] };
      return readByGroups(wanted.groups, async (group) => {
        const rows = await getVacancyOutreach(group);
        // Vaga que não foi pedida = API anterior ao filtro (só os últimos 30 dias): vaga sem
        // registro pode só ser antiga, então não conta como respondida.
        const asked = new Set(group);
        const unfiltered = rows.some((r) => !asked.has(r.vacancyId));
        return { rows, ids: unfiltered ? rows.map((r) => r.vacancyId).filter((id) => asked.has(id)) : group };
      });
    },
    // Sem vaga na tela não há o que perguntar (e um pedido vazio traria a janela inteira).
    enabled: !wanted || wanted.ids.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
  });
  const { current, failed: falhou } = useKnownRows(query);
  /**
   * Vagas cuja resposta já chegou. `undefined` = a lista não foi pedida por vaga. Sem registro e
   * fora daqui quer dizer "ainda não sei", e não "nunca foi enviado".
   */
  const respondidas = wanted || (falhou && !current) ? new Set(current?.ids ?? []) : undefined;

  // Guarda o registro INTEIRO, não só a data: a coluna Disparo precisa da
  // origem (automático x manual) para dizer o que de fato aconteceu.
  const enviados = new Map<string, string>();
  const registros = new Map<string, OutreachRecord>();
  for (const r of current?.rows ?? []) {
    const key = outreachKey(r.vacancyId, r.stage);
    // Rodada que falhou inteira / ainda na fila vem com `lastSentAt: null`: não foi enviado.
    if (r.lastSentAt) enviados.set(key, r.lastSentAt);
    registros.set(key, r);
  }

  return { ...query, enviados, registros, respondidas, falhou };
}

export function useSendVacancyStageMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ vacancyId, stage }: { vacancyId: string; stage: OutreachStage }) =>
      sendVacancyStageMessage(vacancyId, stage),
    // Só invalida no sucesso: um card não pode ficar pintado por um envio que
    // a Evolution recusou.
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["admin", "vacancy-outreach"] }),
  });
}

/**
 * Reenvio do anúncio nos grupos (Empresas: todos a até 30 km; Casa: o da
 * cidade). Devolve a rodada aberta (`roundId`) quando a API já registra por grupo.
 */
export function useResendVacancyGroupMessage() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      vacancyId,
      module = "empresa",
    }: {
      vacancyId: string;
      module?: "empresa" | "casa";
    }) => resendVacancyGroupMessage(vacancyId, module),
    onSuccess: (_res, { vacancyId }) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin", "vacancy-outreach"] }),
        // Divulgação e prévia da vaga (mesmo prefixo de `groupBroadcastsKey`).
        queryClient.invalidateQueries({ queryKey: ["admin", "vacancy-group-broadcasts", vacancyId] }),
      ]),
  });
}

/**
 * Os 10 freelancers mais compatíveis com a vaga que ainda não se candidataram.
 * Só busca quando `enabled` — a lista é calculada na hora e não vale a pena
 * pagar essa conta a cada modal aberto.
 */
export function useCompatibleFreelancers(vacancyId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["admin", "vacancy-compatible-freelancers", vacancyId],
    queryFn: () => getCompatibleFreelancers(vacancyId as string),
    enabled: Boolean(vacancyId) && enabled,
    staleTime: 0,
  });
}

export function useSendCompatibleInvites(vacancyId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userIds, text }: { userIds: string[]; text: string }) =>
      sendCompatibleInvites(vacancyId as string, userIds, text),
    // Refaz a lista: quem foi convidado sai e entram os próximos.
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: ["admin", "vacancy-compatible-freelancers", vacancyId],
      }),
  });
}
