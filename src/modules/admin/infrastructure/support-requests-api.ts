import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Solicitações de suporte (cartão 410d1ab9, fatia 1; API ADR-043): o pedido de ajuda que o
 * freelancer abre pelo site, sem vaga, com conversa. Rotas de `/v1/admins/support-requests`, com a
 * permissão de Vagas (`JOBS`), a mesma da Fila do suporte. As vagas recentes da pessoa vêm do
 * módulo de bares e restaurantes (`/v1/bars-restaurants/admin/users/:userId/recent-vacancies`).
 *
 * Com a chave da API desligada (`SUPPORT_REQUESTS_ENABLED`), toda rota responde 404
 * `FEATURE_DISABLED`: a tela diz "As solicitações ainda não estão ligadas" e o item some do menu.
 *
 * Validado com Zod na fronteira. `status` e `senderKind` são fechados (a tela decide por eles); os
 * outros estados chegam como texto, para um valor novo da API não derrubar a tela. O texto do
 * assunto e das mensagens vem como foi escrito: a tela mostra como texto puro, nunca como HTML.
 */
const requestsApi = createAuthedClient("/v1/admins/support-requests");
const adminApi = createAuthedClient("/v1/bars-restaurants/admin");

export type SupportRequestFilter = "open" | "answered" | "closed";

/** Quantas vagas recentes o painel pede (a API aceita de 1 a 10). */
export const RECENT_VACANCIES_LIMIT = 5;

const text = z
  .string()
  .nullable()
  .optional()
  .transform((v) => v ?? null);

const statusSchema = z.enum(["OPEN", "ANSWERED", "CLOSED"]);
const senderKindSchema = z.enum(["REQUESTER", "SUPPORT"]);

const requestSchema = z.object({
  id: z.string(),
  subject: z.string(),
  status: statusSchema,
  /** `PROVIDER` na fatia 1; texto livre para a empresa entrar depois sem quebrar a tela. */
  requesterRole: z.string(),
  requesterUserId: z.string(),
  /** Nome do cadastro de agora (não é fotografado no pedido). */
  requesterName: text,
  messageCount: z.number(),
  /** Só em `OPEN`: desde quando a pessoa espera o suporte. */
  waitingSince: text,
  lastMessageAt: z.string(),
  /** Até 140 caracteres da última mensagem, numa linha. */
  lastMessagePreview: text,
  lastMessageSenderKind: senderKindSchema.nullable().catch(null),
  assignedAdminId: text,
  /** Quem respondeu primeiro (nome fotografado). */
  assignedAdminName: text,
  assignedAt: text,
  closedAt: text,
  /** Nulos quando quem encerrou foi a pessoa ou o sistema (fatia 2). */
  closedByAdminId: text,
  closedByAdminName: text,
  /**
   * Fatia 2: quem encerrou (`SUPPORT`, `REQUESTER` ou `AUTO`; nulo enquanto aberto). Texto livre:
   * API antiga (sem o campo), valor novo ou valor que não é texto valem como nulo e a tela usa o
   * texto de antes. Nunca derruba a lista.
   */
  closedBy: text.catch(null),
  /**
   * Fatia 2: quando o pedido respondido completa 7 dias sem a pessoa escrever e passa a poder ser
   * encerrado sozinho (só em `ANSWERED` e com a chave da API ligada). Ausente ou fora do formato =
   * nulo: a tela não mostra a linha.
   */
  autoCloseAt: text.catch(null),
  createdAt: z.string(),
});

const messageSchema = z.object({
  id: z.string(),
  senderKind: senderKindSchema,
  /** Nome do atendente nas mensagens do suporte; nulo nas da pessoa. */
  senderName: text,
  senderAdminId: text,
  content: z.string(),
  createdAt: z.string(),
});

const requesterSchema = z.object({
  userId: z.string(),
  name: text,
  phone: text,
  email: text,
  city: text,
  state: text,
  /** `ACTIVE`, `PENDING_DELETION`, `DELETION_SUSPENDED` ou `DELETED`. */
  accountStatus: text,
  isActive: z
    .boolean()
    .nullable()
    .optional()
    .transform((v) => v ?? null),
  registeredAt: text,
});

const detailSchema = z.object({
  request: requestSchema,
  messages: z.array(messageSchema),
  requester: requesterSchema,
});

const listSchema = z.object({
  items: z.array(requestSchema),
  counts: z.object({
    open: z.number(),
    answered: z.number(),
    closed: z.number(),
  }),
});

const recentVacancySchema = z.object({
  candidacyId: z.string(),
  vacancyId: z.string(),
  title: z.string().optional().default(""),
  serviceType: text,
  companyName: text,
  date: text,
  /** Hora de parede da cidade da vaga (ADR-042), como nas outras respostas de vaga. */
  startTime: text,
  endTime: text,
  tzShiftMinutes: z.number().optional().catch(undefined),
  candidacyStatus: z.string(),
  /** Nulo = a vaga ainda não tem serviço criado. */
  jobStatus: text,
  vacancyStatus: z.string(),
});

const recentVacanciesSchema = z.object({ items: z.array(recentVacancySchema) });

export type SupportRequestStatus = z.infer<typeof statusSchema>;
export type SupportSenderKind = z.infer<typeof senderKindSchema>;
export type SupportRequestItem = z.infer<typeof requestSchema>;
export type SupportRequestMessage = z.infer<typeof messageSchema>;
export type SupportRequester = z.infer<typeof requesterSchema>;
export type SupportRequestDetail = z.infer<typeof detailSchema>;
export type SupportRequestList = z.infer<typeof listSchema>;
export type RecentVacancy = z.infer<typeof recentVacancySchema>;

/** A aba pedida (até 200 pedidos) e os contadores das três. */
export async function listSupportRequests(
  filter: SupportRequestFilter,
  signal?: AbortSignal,
): Promise<SupportRequestList> {
  const res = await requestsApi.get("", { params: { status: filter }, signal });
  return listSchema.parse(res.data?.data);
}

/** Um pedido: a conversa (da mensagem mais antiga para a mais nova) e os dados atuais da pessoa. */
export async function getSupportRequest(
  id: string,
  signal?: AbortSignal,
): Promise<SupportRequestDetail> {
  const res = await requestsApi.get(`/${encodeURIComponent(id)}`, { signal });
  return detailSchema.parse(res.data?.data);
}

/**
 * As duas escritas devolvem o pedido atualizado. Se a API gravou (2xx) mas a resposta veio fora do
 * formato, devolvem `null`: a escrita valeu, e quem chama recarrega o pedido em vez de mostrar erro.
 */
function writtenDetail(data: unknown): SupportRequestDetail | null {
  const parsed = detailSchema.safeParse(data);
  return parsed.success ? parsed.data : null;
}

/**
 * Responder à pessoa (o pedido vai para `ANSWERED`). `clientMessageId` é o id deste envio: repetir
 * o mesmo id não duplica a mensagem.
 */
export async function replySupportRequest(
  id: string,
  body: { content: string; clientMessageId: string },
): Promise<SupportRequestDetail | null> {
  const res = await requestsApi.post(`/${encodeURIComponent(id)}/messages`, body);
  return writtenDetail(res.data?.data);
}

/** Encerrar (só depois de responder: pedido em `OPEN` leva 422 `SUPPORT_REQUEST_REPLY_REQUIRED`). */
export async function closeSupportRequest(id: string): Promise<SupportRequestDetail | null> {
  const res = await requestsApi.post(`/${encodeURIComponent(id)}/close`);
  return writtenDetail(res.data?.data);
}

/** As candidaturas mais recentes da pessoa, a vaga que começa mais tarde primeiro. */
export async function getUserRecentVacancies(
  userId: string,
  signal?: AbortSignal,
): Promise<RecentVacancy[]> {
  const res = await adminApi.get(`/users/${encodeURIComponent(userId)}/recent-vacancies`, {
    params: { limit: RECENT_VACANCIES_LIMIT },
    signal,
  });
  return recentVacanciesSchema.parse(res.data?.data).items;
}
