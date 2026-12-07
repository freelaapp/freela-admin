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
 * Saúde do envio pela Meta (API-1 do desenho de 07/12/2026). Ainda não existe na API: sem o campo,
 * a tela não mostra a faixa vermelha. `FAILING` = as últimas 20 tentativas (sem testes) foram todas recusadas.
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
