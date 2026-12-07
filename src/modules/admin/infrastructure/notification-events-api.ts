import { z } from "zod";
import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

const api = createAuthedClient("/v1/admins/notification-events");

export type TemplateStatus = "APPROVED" | "PENDING" | "REJECTED" | "PAUSED" | "DISABLED" | "MISSING";

export type TemplateCategory = "UTILITY" | "AUTHENTICATION" | "MARKETING";

export interface LegacyCutView {
  enabled: boolean;
  updatedAt: string | null;
  updatedBy: string | null;
}

/**
 * Saúde do envio pela Meta (API de 07/12/2026, ramo feat/admin-meta-health). Vem no GET da lista
 * (campo opcional `metaHealth`) e na rota leve `/meta-health`. Regra da API: só WhatsApp pela Meta,
 * sem os envios de teste, últimos 7 dias; `FAILING` = 5 recusas seguidas depois do último envio
 * aceito; `UNKNOWN` = nenhuma tentativa em 7 dias. Datas em ISO (UTC); a tela formata em Brasília.
 */
export interface MetaHealthView {
  state: "OK" | "FAILING" | "UNKNOWN";
  /** 1ª falha da sequência atual (ISO). */
  since: string | null;
  /** Última mensagem que saiu (ISO). */
  lastOkAt: string | null;
  lastError: { code: number | null; text: string } | null;
  last24h: { attempts: number; sent: number; failed: number };
}

export interface NotificationEventsPayload {
  events: NotificationEventView[];
  legacyCut: LegacyCutView;
  /** Só vem com a API-1; ausente = a tela não mostra a faixa vermelha. */
  metaHealth?: MetaHealthView;
}

export interface NotificationEventView {
  eventKey: string;
  label: string;
  audience: "provider" | "contractor";
  metaEnabled: boolean;
  updatedAt: string | null;
  template: { name: string; status: TemplateStatus; category: string | null; rejectedReason: string | null };
  /** Categoria pedida à Meta (API fase 2). Ausente na API antiga = UTILITY. */
  templateCategory?: TemplateCategory;
  categoryWarning: boolean;
  last7Days: { sent: number; delivered: number; read: number; failed: number };
}

/** Uma única chamada pesada: traz a lista de avisos e o estado do corte do WhatsApp antigo. */
export async function fetchNotificationEvents(): Promise<NotificationEventsPayload> {
  const res = await api.get("");
  return {
    events: res.data.data,
    legacyCut: res.data.legacyCut ?? { enabled: false, updatedAt: null, updatedBy: null },
    ...(res.data.metaHealth ? { metaHealth: res.data.metaHealth as MetaHealthView } : {}),
  };
}

const metaHealthSchema = z.object({
  state: z.enum(["OK", "FAILING", "UNKNOWN"]),
  since: z.string().datetime().nullable(),
  lastOkAt: z.string().datetime().nullable(),
  lastError: z.object({ code: z.number().nullable(), text: z.string() }).nullable(),
  last24h: z.object({ attempts: z.number(), sent: z.number(), failed: z.number() }),
}) satisfies z.ZodType<MetaHealthView>;

/**
 * Rota leve (só a saúde), consultada pela faixa vermelha de todas as telas. Resposta fora do contrato
 * vira erro (a faixa não aparece) em vez de uma data inválida quebrar o layout.
 */
export async function fetchMetaHealth(signal?: AbortSignal): Promise<MetaHealthView> {
  const res = await api.get("/meta-health", { signal });
  return metaHealthSchema.parse(res.data?.data);
}

export async function setNotificationEvent(eventKey: string, enabled: boolean): Promise<void> {
  await api.put(`/${eventKey}`, { enabled });
}

export async function submitNotificationTemplate(eventKey: string): Promise<void> {
  await api.post(`/${eventKey}/submit-template`);
}

export async function sendNotificationTest(eventKey: string, phone: string): Promise<void> {
  await api.post(`/${eventKey}/test`, { phone });
}

export async function setLegacyCut(enabled: boolean): Promise<LegacyCutView> {
  const res = await api.put("/legacy-cut", { enabled });
  return res.data.data;
}
