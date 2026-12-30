"use client";

import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { apiErrorOf } from "../infrastructure/api-error";
import {
  decideCaseBatch,
  getCaseBatchOptions,
  type CaseBatchItem,
  type CaseBatchKind,
  type CaseBatchOrder,
  type CaseBatchResult,
} from "../infrastructure/case-batch-api";
import type { CaseFilters } from "../infrastructure/cases-api";
import { filtersToQuery } from "./cases-presentation";
import { CASE_COUNTS_KEY, CASE_LIST_KEY, refreshPenaltyScreens } from "./use-cases";

const KEY = ["admin", "cases", "batch"] as const;

const SLUGS: Record<CaseBatchKind, string> = {
  NO_CONTEST: "sem-contestacao",
  TALK_WAITED: "conversa",
};
/** O lote de `?tipo=`; nulo se não há ou não existe. */
export const batchKindOf = (slug: string | null): CaseBatchKind | null =>
  (Object.keys(SLUGS) as CaseBatchKind[]).find((kind) => SLUGS[kind] === slug) ?? null;

/** O endereço do lote. Leva os filtros da lista, que continua aberta ao lado. */
export function batchHref(kind: CaseBatchKind, filters: CaseFilters): string {
  const query = filtersToQuery(filters);
  return `/casos/lote${query ? `${query}&` : "?"}tipo=${SLUGS[kind]}`;
}

export const BATCH_UNAVAILABLE =
  "Resolver vários de uma vez não está disponível para você agora.";

/** Desligado na API (404) ou sem a área Freelancers (403). */
export function isBatchUnavailable(err: unknown): boolean {
  const { status } = apiErrorOf(err);
  return status === 404 || status === 403;
}

/** Só para saber se a rota responde: enquanto não responde, o link não aparece. */
export function useCaseBatchAvailable(enabled: boolean): boolean {
  const { isSuccess } = useQuery({
    queryKey: [...KEY, "available"],
    queryFn: async ({ signal }) => {
      await getCaseBatchOptions("NO_CONTEST", signal);
      return true;
    },
    enabled,
    retry: 0,
    staleTime: 5 * 60_000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  return isSuccess;
}

/**
 * Quem dá para resolver junto. **Não recarrega sozinha**: uma linha que troca de lugar enquanto a
 * pessoa marca faria decidir quem ela não leu. Ao abrir, é sempre lida de novo.
 */
export function useCaseBatchOptions(kind: CaseBatchKind, enabled: boolean) {
  return useQuery({
    queryKey: [...KEY, kind],
    queryFn: ({ signal }) => getCaseBatchOptions(kind, signal),
    enabled,
    retry: 0,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
}

export interface BatchLine {
  item: CaseBatchItem;
  /** Nasce no primeiro envio e vale em todas as tentativas: a API não repete o mesmo código. */
  decisionId: string;
  state: "waiting" | "done" | "failed";
  message: string | null;
  /** Falso quando a resposta seria a mesma: aí só abrindo o caso. */
  canRetry: boolean;
  /** Uma tentativa ficou sem resposta certa: a decisão pode ter valido. */
  unsure: boolean;
}

export interface BatchRun extends CaseBatchOrder {
  lines: BatchLine[];
  sending: boolean;
  /** Nesta tentativa: quantos já foram, e de quantos. */
  sent: number;
  total: number;
  /** Por que o envio parou no meio. */
  problem: string | null;
}

const BLOCK = 5;
/** Com o mesmo código, a API termina ou conta o que aconteceu. Nas outras, a versão já mudou. */
const RETRY_CODES = ["BATCH_ITEM_FAILED", "CASE_DECISION_IN_PROGRESS", "PENDING_EFFECT"];

const UNSURE = "Não sabemos se valeu. Tente de novo: se já valeu, nada é repetido.";
const NOT_DECIDED = "Este não foi decidido.";
const OFFLINE = "Você está sem internet. Paramos aqui.";

/** Sem resposta: a API pode ter decidido o bloco. Recusa do bloco inteiro vem antes de decidir. */
const isUnanswered = (err: unknown) => {
  const { status } = apiErrorOf(err);
  return status === null || status >= 500;
};

const isSessionOver = (err: unknown) => apiErrorOf(err).status === 401;

function stopReason(err: unknown): string {
  if (isUnanswered(err)) return "Não tivemos resposta. Paramos aqui.";
  if (isBatchUnavailable(err)) return BATCH_UNAVAILABLE;
  // Não promete o "Tentar de novo": o contador do menu leva ao login em até um minuto.
  return isSessionOver(err)
    ? "Sua sessão acabou. Entre de novo e abra o lote: o que já valeu não aparece mais na lista."
    : "Não deu para enviar agora. Espere um minuto e toque em Tentar de novo.";
}

function answered(line: BatchLine, result: CaseBatchResult | undefined): BatchLine {
  if (!result) return { ...line, state: "failed", message: UNSURE, unsure: true };
  const { ok, code, message } = result;
  const canRetry = !ok && RETRY_CODES.includes(code ?? "");
  return { ...line, state: ok ? "done" : "failed", message, canRetry, unsure: canRetry };
}

/**
 * O envio do lote, em blocos de 5, um depois do outro. Sem `useMutation`, como nas outras gravações:
 * sem internet nada sai, e nada se repete sozinho. Sair da tela para o envio no bloco em que está:
 * o resto não é decidido sem ninguém ver.
 */
export function useCaseBatch(kind: CaseBatchKind) {
  const queryClient = useQueryClient();
  const [run, setRun] = useState<BatchRun | null>(null);
  const busy = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const send = async (order: CaseBatchOrder, all: BatchLine[]) => {
    if (busy.current) return;
    busy.current = true;
    const queue = all.filter((line) => line.canRetry).map((line) => line.item.signalId);
    const lines = new Map(all.map((line) => [line.item.signalId, line]));
    const change = (id: string, next: (line: BatchLine) => BatchLine) =>
      lines.set(id, next(lines.get(id)!));
    let sent = 0;
    let asked = false;
    let sessionOver = false;
    let problem: string | null = null;
    const show = (sending: boolean) => {
      if (!alive.current) return;
      setRun({ ...order, lines: [...lines.values()], sending, sent, total: queue.length, problem });
    };

    for (const id of queue) change(id, (l) => ({ ...l, state: "waiting", message: null }));
    show(true);
    while (sent < queue.length && !problem && alive.current) {
      if (!navigator.onLine) {
        problem = OFFLINE;
        break;
      }
      const block = queue.slice(sent, sent + BLOCK);
      asked = true;
      try {
        const results = await decideCaseBatch(
          order,
          block.map((id) => lines.get(id)!),
        );
        for (const id of block) {
          // Duas pendências podem ser do mesmo caso: cada resposta serve a uma linha só.
          const at = results.findIndex((r) => r.caseId === lines.get(id)!.item.caseId);
          const [result] = at < 0 ? [] : results.splice(at, 1);
          change(id, (l) => answered(l, result));
        }
        sent += block.length;
        show(true);
      } catch (err) {
        if (isUnanswered(err)) for (const id of block) change(id, (l) => ({ ...l, unsure: true }));
        problem = stopReason(err);
        sessionOver = isSessionOver(err);
      }
    }
    for (const id of queue) {
      change(id, (l) =>
        l.state === "waiting"
          ? { ...l, state: "failed", message: l.unsure ? UNSURE : NOT_DECIDED }
          : l,
      );
    }
    busy.current = false;
    show(false);
    // Sessão vencida: qualquer leitura leva ao login na hora, e o resultado sumiria sem ser lido.
    if (!asked || sessionOver) return;
    void queryClient.invalidateQueries({ queryKey: CASE_COUNTS_KEY });
    // A API não devolve os casos decididos: a lista ao lado é relida para eles saírem dela.
    void queryClient.invalidateQueries({ queryKey: CASE_LIST_KEY });
    refreshPenaltyScreens(queryClient);
  };

  return {
    run,
    start: (choice: CaseBatchOrder["choice"], note: string, items: CaseBatchItem[]) =>
      void send(
        { kind, choice, note },
        items.map((item) => ({
          item,
          decisionId: crypto.randomUUID(),
          state: "waiting",
          message: null,
          canRetry: true,
          unsure: false,
        })),
      ),
    /** Só as falhas que podem mudar, com os mesmos códigos, a mesma escolha e a mesma nota. */
    retry: () => {
      if (run) void send({ kind, choice: run.choice, note: run.note }, run.lines);
    },
    clear: () => setRun(null),
  };
}
