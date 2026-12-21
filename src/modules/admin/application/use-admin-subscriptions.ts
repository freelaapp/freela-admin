"use client";

import { useEffect, useRef } from "react";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { getAxiosErrorMessage } from "./use-admin-cancel-vacancy";
import {
  findNewlyPaidCharge,
  planChargeErrorMessage,
  planChargePlanLabel,
} from "../domain/plan-charge";
import { liveCardStatus, planCardErrorMessage, withCardStoppedNote } from "../domain/plan-card";
import { apiErrorOf } from "../infrastructure/api-error";
import {
  adjustQuota,
  assignPlan,
  cancelPlanCharge,
  extendPeriod,
  getPlanCard,
  getSubscription,
  grantCourtesy,
  grantFixedJobTrial,
  listActivePlanCodes,
  listActivePlanPrices,
  listPlanCharges,
  listSubscriptions,
  openPlanCardLink,
  openPlanCharge,
  revokeCourtesy,
  revokeFixedJobTrial,
  stopPlanCard,
  updateFixedJobTrial,
  type AdminPlanCard,
  type AdminPlanCharges,
  type ListParams,
  type PlanCode,
} from "../infrastructure/subscriptions-api";

const LIST_KEY = ["admin", "subscriptions"] as const;
const detailKey = (storeId: string) => ["admin", "subscriptions", storeId] as const;

export function useSubscriptions(params: ListParams) {
  return useQuery({
    queryKey: [...LIST_KEY, params],
    queryFn: () => listSubscriptions(params),
    staleTime: 30_000,
  });
}

/** Planos ativos (para os seletores de atribuir). O catálogo muda raramente. */
export function useActivePlanCodes() {
  return useQuery({
    queryKey: ["admin", "plans", "active"],
    queryFn: listActivePlanCodes,
    staleTime: 10 * 60_000,
  });
}

export function useSubscriptionDetail(storeId: string | null) {
  return useQuery({
    queryKey: detailKey(storeId ?? ""),
    queryFn: () => getSubscription(storeId!),
    enabled: !!storeId,
  });
}

/**
 * Toda mutação invalida a lista E o detalhe da loja: o painel mostra o plano nos
 * dois lugares, e atualizar só um deixa a tela contando duas versões da mesma
 * assinatura.
 */
export function useSubscriptionMutations(storeId: string | null) {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: LIST_KEY });
    if (storeId) qc.invalidateQueries({ queryKey: detailKey(storeId) });
  };

  const changePlan = useMutation({
    mutationFn: (vars: { storeId: string; planCode: PlanCode }) =>
      assignPlan(vars.storeId, vars.planCode),
    onSuccess: (data) => {
      invalidate();
      // Trocar direto cancela o Pix de troca em aberto (senão, pago depois, ele
      // desfaria a troca) e desliga o cartão. A tela avisa.
      toast.success(
        withCardStoppedNote(
          data.cancelledPendingCharges > 0
            ? "Plano alterado. O Pix em aberto foi cancelado."
            : "Plano alterado.",
          !!data.cardStopped,
        ),
      );
    },
    onError: (e) => toast.error(getAxiosErrorMessage(e, "Erro ao alterar o plano.")),
  });

  const courtesy = useMutation({
    mutationFn: (vars: {
      storeId: string;
      planCode?: PlanCode;
      months: number;
      note?: string;
    }) =>
      // Só o corpo do endpoint: o `storeId` vai na URL, e a API (whitelist)
      // recusava a chamada inteira com 'O campo "storeId" não é permitido'.
      grantCourtesy(vars.storeId, { planCode: vars.planCode, months: vars.months, note: vars.note }),
    onSuccess: (data, vars) => {
      invalidate();
      const granted =
        vars.months === 1 ? "Um mês de cortesia liberado." : `${vars.months} meses de cortesia liberados.`;
      // A cortesia também cancela o Pix de troca em aberto e desliga o cartão.
      toast.success(
        withCardStoppedNote(
          data.cancelledPendingCharges > 0 ? `${granted} O Pix em aberto foi cancelado.` : granted,
          !!data.cardStopped,
        ),
      );
    },
    onError: (e) => toast.error(getAxiosErrorMessage(e, "Erro ao conceder a cortesia.")),
  });

  const endCourtesy = useMutation({
    mutationFn: (vars: { storeId: string; note?: string }) =>
      revokeCourtesy(vars.storeId, vars.note),
    onSuccess: () => {
      invalidate();
      toast.success("Cortesia encerrada. O plano continua.");
    },
    onError: (e) => toast.error(getAxiosErrorMessage(e, "Erro ao encerrar a cortesia.")),
  });

  const extend = useMutation({
    mutationFn: (vars: { storeId: string; days: number; note?: string }) =>
      extendPeriod(vars.storeId, { days: vars.days, note: vars.note }),
    onSuccess: (data, vars) => {
      invalidate();
      // Estender também desliga o cartão: o dia da cobrança no Asaas não acompanharia.
      toast.success(withCardStoppedNote(`Ciclo estendido em ${vars.days} dias.`, !!data?.cardStopped));
    },
    onError: (e) => toast.error(getAxiosErrorMessage(e, "Erro ao estender o ciclo.")),
  });

  const quota = useMutation({
    mutationFn: (vars: { storeId: string; delta: number; note?: string }) =>
      adjustQuota(vars.storeId, { delta: vars.delta, note: vars.note }),
    onSuccess: (_data, vars) => {
      invalidate();
      toast.success(
        vars.delta > 0 ? `${vars.delta} vaga(s) liberada(s).` : `${-vars.delta} vaga(s) descontada(s).`,
      );
    },
    onError: (e) => toast.error(getAxiosErrorMessage(e, "Erro ao ajustar a cota.")),
  });

  // ── Teste de vaga fixa (CLT) ──────────────────────────────────────────────
  // Só os campos preenchidos vão no corpo: a API é whitelist, e mandar
  // `storeId`/`undefined` à toa já derrubou chamada do painel antes.
  const trialGrant = useMutation({
    mutationFn: (vars: { storeId: string; quota: number; days: number; note?: string }) =>
      grantFixedJobTrial(vars.storeId, {
        quota: vars.quota,
        days: vars.days,
        ...(vars.note ? { note: vars.note } : {}),
      }),
    onSuccess: (_data, vars) => {
      invalidate();
      toast.success(
        vars.quota === 1
          ? "Teste liberado: 1 vaga fixa."
          : `Teste liberado: ${vars.quota} vagas fixas.`,
      );
    },
    onError: (e) => toast.error(getAxiosErrorMessage(e, "Erro ao liberar o teste de vaga fixa.")),
  });

  const trialUpdate = useMutation({
    mutationFn: (vars: { storeId: string; quota?: number; expiresOn?: string; note?: string }) =>
      updateFixedJobTrial(vars.storeId, {
        ...(vars.quota !== undefined ? { quota: vars.quota } : {}),
        ...(vars.expiresOn ? { expiresOn: vars.expiresOn } : {}),
        ...(vars.note ? { note: vars.note } : {}),
      }),
    onSuccess: () => {
      invalidate();
      toast.success("Teste de vaga fixa atualizado.");
    },
    onError: (e) => toast.error(getAxiosErrorMessage(e, "Erro ao alterar o teste de vaga fixa.")),
  });

  const trialRevoke = useMutation({
    mutationFn: (vars: { storeId: string; note?: string }) =>
      revokeFixedJobTrial(vars.storeId, vars.note),
    onSuccess: () => {
      invalidate();
      toast.success("Teste de vaga fixa encerrado. As vagas já publicadas continuam.");
    },
    onError: (e) => toast.error(getAxiosErrorMessage(e, "Erro ao encerrar o teste de vaga fixa.")),
  });

  return { changePlan, courtesy, endCourtesy, extend, quota, trialGrant, trialUpdate, trialRevoke };
}

// ─── Pix na troca de plano (20/12/2026, cartão 0f9b8f97) ────────────────────

/**
 * Planos ativos com a mensalidade, para o botão do Pix mostrar o valor antes de
 * gerar. Um minuto de validade: é dinheiro na tela. O valor cobrado de verdade é
 * o que a API lê na tabela de planos na hora de gerar e grava na cobrança.
 */
export function useActivePlanPrices() {
  return useQuery({
    queryKey: ["admin", "plans", "active", "prices"],
    queryFn: listActivePlanPrices,
    staleTime: 60_000,
  });
}

/**
 * De quanto em quanto tempo a tela confere se o Pix foi pago. Folgado de
 * propósito (15 s): aqui quem espera é o admin, não quem está pagando (o site,
 * para a empresa, confere de 5 em 5 s).
 */
export const PLAN_CHARGE_POLL_MS = 15_000;

/**
 * Debaixo da chave do detalhe da loja: toda ação da tela (trocar direto,
 * cortesia…) já invalida a lista e o detalhe, e leva o Pix junto.
 */
export const planChargesKey = (storeId: string) => [...detailKey(storeId), "plan-charges"] as const;

/** 4xx: a resposta não vai mudar sozinha (sem permissão, rota que a API ainda não tem). */
const isClientError = (error: unknown) => {
  const status = apiErrorOf(error).status;
  return status !== null && status >= 400 && status < 500;
};

/** As opções da consulta (exportadas para o teste do ritmo de atualização). */
export function planChargesQueryOptions(storeId: string | null) {
  return queryOptions({
    queryKey: planChargesKey(storeId ?? ""),
    queryFn: () => listPlanCharges(storeId as string),
    enabled: !!storeId,
    // Sempre lê de novo ao abrir: o padrão global (5 min) mostraria um Pix velho.
    staleTime: 0,
    retry: (count, error) => !isClientError(error) && count < 2,
    // Só enquanto há Pix pendente. Sem Pix, pago, vencido ou cancelado: para.
    // Com a aba do navegador escondida o TanStack pausa sozinho; fechou o
    // diálogo, a consulta fica sem ninguém olhando e para também.
    refetchInterval: (query) => {
      if (isClientError(query.state.error)) return false;
      return query.state.data?.live ? PLAN_CHARGE_POLL_MS : false;
    },
  });
}

/**
 * Pix de troca de plano da loja: o pagável agora (`live`) e os últimos (`recent`).
 *
 * Quando um Pix que esta tela viu pendente aparece PAGO, avisa uma vez e
 * recarrega a lista e o detalhe (o plano mudou). Só o "pago" comemora: o Pix
 * também some quando é cancelado, vence ou é substituído.
 */
export function usePlanCharges(storeId: string | null) {
  const qc = useQueryClient();
  const query = useQuery(planChargesQueryOptions(storeId));
  const watched = useRef(new Set<string>());
  const data = query.data;

  useEffect(() => {
    if (!data) return;
    if (data.live) watched.current.add(data.live.id);
    const paid = findNewlyPaidCharge(data.recent, watched.current);
    if (!paid) return;
    watched.current.delete(paid.id);
    toast.success(
      `Pagamento confirmado. Plano trocado para ${planChargePlanLabel(paid.planCode)}.`,
    );
    qc.invalidateQueries({ queryKey: LIST_KEY });
    if (storeId) qc.invalidateQueries({ queryKey: detailKey(storeId) });
  }, [data, qc, storeId]);

  return query;
}

/**
 * Gerar e cancelar o Pix da troca de plano. Nenhuma das duas muda o plano: quem
 * muda é o pagamento.
 */
export function usePlanChargeMutations(storeId: string | null) {
  const qc = useQueryClient();
  const refreshCharges = () => {
    if (storeId) qc.invalidateQueries({ queryKey: planChargesKey(storeId) });
  };
  const refreshAll = () => {
    qc.invalidateQueries({ queryKey: LIST_KEY });
    if (storeId) qc.invalidateQueries({ queryKey: detailKey(storeId) });
  };

  const generate = useMutation({
    // Só o plano: o valor é o da tabela de planos, lido pela API na hora de gerar.
    mutationFn: (vars: { storeId: string; planCode: PlanCode }) =>
      openPlanCharge(vars.storeId, vars.planCode),
    onSuccess: (result, vars) => {
      // O QR aparece na hora; a leitura logo depois traz o histórico certo.
      if (result.charge.displayStatus === "AWAITING_PAYMENT") {
        qc.setQueryData<AdminPlanCharges>(planChargesKey(vars.storeId), (old) => ({
          live: result.charge,
          recent: [
            result.charge,
            ...(old?.recent ?? []).filter((charge) => charge.id !== result.charge.id),
          ].slice(0, 5),
        }));
      }
      refreshCharges();
      toast.success(
        result.reused
          ? "Esta empresa já tinha este Pix em aberto. É o mesmo."
          : "Pix gerado. O plano só muda quando o pagamento cair.",
      );
    },
    onError: (e) => {
      // Mesmo com erro a situação pode ter mudado: antes de falhar, a API já
      // cancelou os Pix de troca antigos da loja.
      refreshCharges();
      toast.error(
        planChargeErrorMessage(
          apiErrorOf(e),
          "Não foi possível gerar o Pix. Tente de novo em instantes.",
        ),
      );
    },
  });

  const cancel = useMutation({
    // Sem corpo: a loja e a cobrança vão na URL.
    mutationFn: (vars: { storeId: string; chargeId: string }) =>
      cancelPlanCharge(vars.storeId, vars.chargeId),
    onSuccess: () => {
      refreshCharges();
      toast.success("Pix cancelado. O plano não mudou.");
    },
    onError: (e) => {
      const error = apiErrorOf(e);
      // Já estava pago: o plano mudou, então a lista e o detalhe também mudaram.
      if (error.code === "CHARGE_NOT_PENDING") refreshAll();
      else refreshCharges();
      toast.error(planChargeErrorMessage(error, "Não foi possível cancelar o Pix. Tente de novo."));
    },
  });

  return { generate, cancel };
}

// ─── Mensalidade no cartão (21/12/2026, cartão 0f9b8f97, 2ª parte) ──────────

/**
 * De quanto em quanto tempo a tela confere o cartão enquanto espera: a loja
 * cadastrar o cartão no link, ou o Asaas confirmar que parou de cobrar.
 */
export const PLAN_CARD_POLL_MS = 15_000;

/** Debaixo da chave do detalhe: trocar, cortesia e estender já leem o cartão de novo. */
export const planCardKey = (storeId: string) => [...detailKey(storeId), "card"] as const;

/** Situações em que a resposta muda sozinha, sem ninguém clicar. */
const WAITING_CARD_STATUS = new Set(["PENDING_SETUP", "STOPPING"]);

/** As opções da consulta (exportadas para o teste do ritmo de atualização). */
export function planCardQueryOptions(storeId: string | null) {
  return queryOptions({
    queryKey: planCardKey(storeId ?? ""),
    queryFn: () => getPlanCard(storeId as string),
    enabled: !!storeId,
    staleTime: 0,
    // 4xx (API sem a rota, sem permissão): a resposta não muda tentando de novo.
    retry: (count, error) => !isClientError(error) && count < 2,
    refetchInterval: (query) => {
      if (isClientError(query.state.error)) return false;
      const status = query.state.data?.current?.status;
      return status && WAITING_CARD_STATUS.has(status) ? PLAN_CARD_POLL_MS : false;
    },
  });
}

/** API sem o recurso do cartão (rota que não existe): a tela não mostra nada de cartão. */
export function isPlanCardMissing(error: unknown): boolean {
  return isClientError(error);
}

/**
 * O cartão da loja, para a seção do cartão.
 *
 * Quando um link que esta tela viu esperando o cadastro aparece LIGADO, avisa
 * uma vez e recarrega a lista e o detalhe (na troca paga no cartão, o plano
 * mudou). Use em UM lugar só da tela, senão o aviso sai repetido.
 */
export function usePlanCard(storeId: string | null) {
  const qc = useQueryClient();
  const query = useQuery(planCardQueryOptions(storeId));
  const waiting = useRef(new Set<string>());
  const data = query.data;

  useEffect(() => {
    const current = data?.current;
    if (!current) return;
    if (current.status === "PENDING_SETUP") {
      waiting.current.add(current.id);
      return;
    }
    if (current.status !== "ACTIVE" || !waiting.current.has(current.id)) return;
    waiting.current.delete(current.id);
    // Ligado não quer dizer pago: na troca paga no cartão, o plano só troca
    // quando o pagamento cair (pode vir depois de o cartão ligar).
    toast.success(
      current.purpose === "UPGRADE"
        ? `Cartão cadastrado. O plano troca para ${planChargePlanLabel(current.planCode)} quando o pagamento cair.`
        : "Cartão cadastrado. A mensalidade agora é cobrada no cartão.",
    );
    qc.invalidateQueries({ queryKey: LIST_KEY });
    if (storeId) qc.invalidateQueries({ queryKey: detailKey(storeId) });
  }, [data, qc, storeId]);

  return query;
}

/**
 * Só a situação do cartão que trocar, cortesia e estender desligariam (o ligado
 * ou o link esperando o cadastro). Lê o mesmo cache da seção, sem consultar de
 * novo no relógio e sem aviso. API sem o recurso: `status` nulo, e nada muda.
 *
 * `loading` = a primeira leitura do cartão ainda não voltou: a tela segura as
 * três ações até saber se precisa avisar.
 */
export function useLiveCardStatus(storeId: string | null) {
  const query = useQuery({ ...planCardQueryOptions(storeId), refetchInterval: false });
  return { status: liveCardStatus(query.data?.current), loading: query.isLoading };
}

/**
 * Gerar o link do cartão e desligar o cartão. Gerar não cobra nada: quem cobra é
 * o Asaas, depois que a loja cadastra o cartão no link.
 */
export function usePlanCardMutations(storeId: string | null) {
  const qc = useQueryClient();
  // O link de troca paga e o desligar mexem também nas cobranças de troca da loja.
  const refresh = () => {
    if (!storeId) return;
    qc.invalidateQueries({ queryKey: planCardKey(storeId) });
    qc.invalidateQueries({ queryKey: planChargesKey(storeId) });
  };

  const link = useMutation({
    // Só o plano: o valor é o da tabela de planos, lido pela API na hora de gerar.
    mutationFn: (vars: { storeId: string; planCode: PlanCode }) =>
      openPlanCardLink(vars.storeId, vars.planCode),
    onSuccess: (result, vars) => {
      // O link aparece na hora; a leitura logo depois traz os eventos.
      const card = {
        ...result.card,
        checkoutUrl: result.card.checkoutUrl ?? result.checkoutUrl,
        checkoutExpiresAt: result.card.checkoutExpiresAt ?? result.expiresAt,
      };
      qc.setQueryData<AdminPlanCard>(planCardKey(vars.storeId), (old) =>
        old ? { ...old, current: card } : old,
      );
      refresh();
      toast.success(
        result.reused
          ? "Esta empresa já tinha este link aberto. É o mesmo."
          : "Link gerado. Copie e mande para a empresa. Vale por 24 horas.",
      );
    },
    onError: (e) => {
      refresh();
      toast.error(
        planCardErrorMessage(apiErrorOf(e), "Não foi possível gerar o link. Tente de novo em instantes."),
      );
    },
  });

  const stop = useMutation({
    // Sem corpo: a loja vai na URL. `linkOnly` só escolhe o texto do aviso.
    mutationFn: (vars: { storeId: string; linkOnly?: boolean }) => stopPlanCard(vars.storeId),
    onSuccess: (card, vars) => {
      qc.setQueryData<AdminPlanCard>(planCardKey(vars.storeId), (old) =>
        old ? { ...old, current: card } : old,
      );
      refresh();
      if (card.status === "STOPPING") {
        toast.success("Pedido enviado. O Asaas ainda não confirmou. O sistema tenta de novo sozinho.");
      } else {
        toast.success(
          vars.linkOnly
            ? "Link cancelado. Nada foi cobrado."
            : "Cartão desligado. A próxima mensalidade será por Pix.",
        );
      }
    },
    onError: (e) => {
      refresh();
      toast.error(
        planCardErrorMessage(apiErrorOf(e), "Não foi possível desligar o cartão. Tente de novo."),
      );
    },
  });

  return { link, stop };
}
