import axios from "axios";
import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Relatório do cliente (aba Relatórios, pedido de 15/12/2026). Duas rotas da API
 * (`client-report.controller.ts`):
 * - `GET /v1/bars-restaurants/admin/client-reports/clients`: clientes avulsos (fora do Premium);
 * - `GET /v1/bars-restaurants/admin/client-reports/:contractorId?period=&from=&to=`.
 *
 * Toda conta vem pronta da API; a tela só formata. Aqui a resposta é validada inteira: é um documento
 * que sai para o cliente, então número faltando vira erro, nunca um relatório pela metade.
 */
const adminApi = createAuthedClient("/v1/bars-restaurants/admin");

export const CLIENT_REPORT_PERIODS = [
  { id: "yesterday", label: "Ontem" },
  { id: "last_week", label: "Semana passada" },
  { id: "this_month", label: "Este mês" },
  { id: "last_month", label: "Mês passado" },
  { id: "custom", label: "Personalizado" },
] as const;
export type ClientReportPeriodId = (typeof CLIENT_REPORT_PERIODS)[number]["id"];

const count = z.number().finite();
const maybe = count.nullable();

const clientSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string().nullable(),
  uf: z.string().nullable(),
  planCode: z.string(),
  planName: z.string(),
  /** Razão social, nome da loja, da rede e do responsável. Ausente (API antiga): a busca olha só `name`. */
  otherNames: z.array(z.string()).optional(),
  /** Só CNPJ (14 dígitos); CPF nunca sai. */
  document: z.string().nullable().optional(),
  /** `false` = Premium: aparece na lista, mas não gera este relatório. Ausente = pode. */
  eligible: z.boolean().optional(),
});
export type ReportClient = z.infer<typeof clientSchema>;

const changeSchema = z.union([
  z.object({ kind: z.literal("NONE") }),
  z.object({ kind: z.enum(["PERCENT", "MONEY", "COUNT", "POINTS"]), value: count }),
]);
export type ReportChange = z.infer<typeof changeSchema>;

const totalsSchema = z.object({
  open: count,
  completed: count,
  freelancerCents: count,
  feeCents: count,
  efficiencyPct: maybe,
  ticketCents: maybe,
  feePerVacancyCents: maybe,
});
const ratingSchema = z.object({ average: maybe, count });
export type ReportRating = z.infer<typeof ratingSchema>;

const reportSchema = z.object({
  generatedAt: z.string(),
  client: clientSchema,
  period: z.object({
    preset: z.string(),
    label: z.string(),
    from: z.string(),
    to: z.string(),
    previous: z.object({ from: z.string(), to: z.string() }),
  }),
  settings: z.object({
    efficiencyGoalPct: count,
    noShowLimitPct: count,
    weekDays: count,
    habitualWeeks: count,
  }),
  totals: totalsSchema,
  previous: totalsSchema,
  changes: z.object({
    freelancerCents: changeSchema,
    feeCents: changeSchema,
    ticketCents: changeSchema,
    open: changeSchema,
    completed: changeSchema,
    efficiencyPct: changeSchema,
  }),
  estimatedCount: count,
  notCompleted: z.object({
    count,
    parts: z.array(z.object({ key: z.string(), count, text: z.string() })),
  }),
  profiles: z.array(z.object({ name: z.string(), count, pct: count, barPct: count })),
  noShows: z.object({
    count,
    ratePct: maybe,
    covered: count,
    reasons: z.array(z.object({ key: z.string(), name: z.string(), count, barPct: count })),
  }),
  ratings: z.object({ store: ratingSchema, freelancers: ratingSchema }),
  occurrences: z.object({
    rows: z.array(
      z.object({
        name: z.string(),
        weeks: count,
        /** Horas além da jornada: `null` = sem dado (a hora real de saída não é gravada). */
        overtime: maybe,
        status: z.enum(["HABITUAL", "ATTENTION"]),
      }),
    ),
    more: count,
  }),
  observations: z.array(z.string()),
});
export type ClientReport = z.infer<typeof reportSchema>;

export interface ClientReportParams {
  clientId: string;
  period: ClientReportPeriodId;
  /** Só no personalizado: dias de Brasília, os dois incluídos. */
  from?: string;
  to?: string;
}

/** Erro com a frase que vai para a tela; `retry` = tentar de novo pode resolver. */
export class ClientReportError extends Error {
  constructor(
    message: string,
    readonly retry: boolean,
  ) {
    super(message);
    this.name = "ClientReportError";
  }
}

const KNOWN_CODES = new Set([
  "INVALID_REPORT_PERIOD",
  "INVALID_REPORT_DATES",
  "REPORT_CLIENT_NOT_FOUND",
  "REPORT_CLIENT_NOT_ELIGIBLE",
]);

/** `ranking`: na API antiga a rota nova cai em "cliente" e responde 404, que aqui não pode virar "Cliente não encontrado". */
function toReportError(e: unknown, ranking = false): Error {
  if (e instanceof z.ZodError) {
    return new ClientReportError("A resposta veio incompleta, então o relatório não foi montado.", true);
  }
  if (ranking && axios.isAxiosError(e) && e.response?.status === 404) {
    return new ClientReportError("O ranking ainda não está disponível no servidor.", false);
  }
  if (axios.isAxiosError(e)) {
    const body = (e.response?.data as { error?: { code?: string; message?: string } } | undefined)?.error;
    if (body?.code && KNOWN_CODES.has(body.code) && body.message) {
      return new ClientReportError(body.message, false);
    }
    // 404 sem código conhecido = a API no ar ainda não tem a rota (janela de subida).
    if (e.response?.status === 404) {
      return new ClientReportError("O relatório do cliente ainda não está disponível no servidor.", false);
    }
  }
  return new ClientReportError("Não foi possível buscar os números agora.", true);
}

export async function getReportClients(): Promise<ReportClient[]> {
  try {
    const { data } = await adminApi.get("/client-reports/clients");
    return z.object({ data: z.array(clientSchema) }).parse(data).data;
  } catch (e) {
    throw toReportError(e);
  }
}

export async function getClientReport(params: ClientReportParams): Promise<ClientReport> {
  const custom = params.period === "custom";
  try {
    const { data } = await adminApi.get(`/client-reports/${encodeURIComponent(params.clientId)}`, {
      params: {
        period: params.period,
        ...(custom ? { from: params.from, to: params.to } : {}),
      },
    });
    return z.object({ data: reportSchema }).parse(data).data;
  } catch (e) {
    throw toReportError(e);
  }
}

const rankingRowSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string().nullable(),
  uf: z.string().nullable(),
  planCode: z.string(),
  planName: z.string(),
  open: count,
  completed: count,
  efficiencyPct: maybe,
  noShows: count,
  noShowPct: maybe,
  cancelledByClient: count,
  freelancerCents: count,
  feeCents: count,
});
export type RankingRow = z.infer<typeof rankingRowSchema>;

const rankingSchema = z.object({
  generatedAt: z.string(),
  period: z.object({ preset: z.string(), label: z.string(), from: z.string(), to: z.string() }),
  /** Abaixo disto de vagas abertas o cliente não recebe posição na eficiência. */
  minVacancies: count,
  totals: z.object({
    clients: count,
    open: count,
    completed: count,
    efficiencyPct: maybe,
    noShows: count,
    cancelledByClient: count,
    freelancerCents: count,
    feeCents: count,
  }),
  rows: z.array(rankingRowSchema),
});
export type ClientRanking = z.infer<typeof rankingSchema>;

export type ClientRankingParams = Omit<ClientReportParams, "clientId">;

export async function getClientRanking(params: ClientRankingParams): Promise<ClientRanking> {
  try {
    const { data } = await adminApi.get("/client-reports/ranking", {
      params: { period: params.period, ...(params.period === "custom" ? { from: params.from, to: params.to } : {}) },
    });
    return z.object({ data: rankingSchema }).parse(data).data;
  } catch (e) {
    throw toReportError(e, true);
  }
}
