import { z } from "zod";

import { createAuthedClient } from "@/modules/shared/infrastructure/authed-client";

/**
 * Solicitações de suporte (cartão 410d1ab9, fatia 1; API ADR-043): o pedido de ajuda que o
 * freelancer abre pelo site, sem vaga, com conversa. Rotas de `/v1/admins/support-requests`, com a
 * permissão de Vagas (`JOBS`), a mesma da Fila do suporte. As vagas recentes da pessoa vêm do
 * módulo de bares e restaurantes (`/v1/bars-restaurants/admin/users/:userId/recent-vacancies`).
 *
 * Fatia 3 (`03-suporte-empresa.md`, 4.8 e 4.9): a empresa também abre pedido. O item ganha
 * `requesterCapacity` e `companyName`, o detalhe ganha o bloco `company`, e as vagas que a empresa
 * publicou vêm de `/v1/bars-restaurants/admin/users/:userId/published-vacancies`. Tudo opcional: com
 * a API de antes os campos valem nulo e a tela fica como era.
 *
 * Anexos (`04-suporte-anexos.md`, seção 4): o atendente sobe uma foto por chamada
 * (`POST /attachments`, devolve um `id`) e manda a resposta com `attachmentIds`. Cada mensagem traz
 * `attachments` (só id, tipo, tamanho e medidas; nunca endereço) e o detalhe traz `attachmentRules`
 * só com a chave `SUPPORT_ATTACHMENTS_ENABLED` ligada. A foto abre por um link de 5 minutos, pedido
 * na hora (`GET /:id/attachments/:attachmentId/url`). Com a API de antes: mensagens sem anexo e sem
 * `attachmentRules`, e a tela esconde o botão.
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
/** Quantas vagas publicadas pela empresa o painel pede (a API aceita de 1 a 10). */
const PUBLISHED_VACANCIES_LIMIT = 5;

const text = z
  .string()
  .nullable()
  .optional()
  .transform((v) => v ?? null);

/** Verdadeiro, falso ou nulo (ausente ou fora do formato também vale nulo). */
const flag = z
  .boolean()
  .nullable()
  .optional()
  .catch(null)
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
  /**
   * Fatia 3: em que condição a pessoa abriu o pedido de empresa (`OWNER`, `NETWORK_OWNER`,
   * `STORE_MEMBER` ou `EMPLOYEE`); nulo no pedido de freelancer. Texto livre: valor novo passa como
   * veio; ausente (API antiga) ou fora do formato vale nulo.
   */
  requesterCapacity: text.catch(null),
  /** Fatia 3: o nome da loja da empresa (`shared.stores.name`); nulo no pedido de freelancer. */
  companyName: text.catch(null),
  createdAt: z.string(),
});

/**
 * Um anexo de mensagem: só o que a tela precisa para mostrar "Foto 1 · 240 KB". Nunca vem nome,
 * endereço nem caminho. `kind` é `IMAGE` hoje; valor novo (o PDF, depois) passa como texto e a tela
 * mostra "Arquivo".
 */
const attachmentSchema = z.object({
  id: z.string().min(1),
  kind: z.string(),
  contentType: z.string(),
  sizeBytes: z.number(),
  width: z.number().nullable().optional().catch(null).transform((v) => v ?? null),
  height: z.number().nullable().optional().catch(null).transform((v) => v ?? null),
});

/**
 * Os anexos de uma mensagem. Ausente (API de antes) ou fora do formato = lista vazia; um anexo torto
 * sai da lista sozinho, sem esconder os outros nem derrubar a conversa.
 */
const attachmentListSchema = z
  .unknown()
  .transform((value) =>
    Array.isArray(value)
      ? value.flatMap((item) => {
          const parsed = attachmentSchema.safeParse(item);
          return parsed.success ? [parsed.data] : [];
        })
      : [],
  );

/**
 * As regras dos anexos. Presente = anexos ligados na API. Ausente (chave desligada ou API de antes)
 * ou fora do formato = nulo: a tela não mostra o botão. A tela usa estes números; não repete os
 * limites no código.
 */
const attachmentRulesSchema = z.object({
  maxFileBytes: z.number().int().positive(),
  maxPerMessage: z.number().int().positive(),
  maxPerRequest: z.number().int().positive(),
  contentTypes: z.array(z.string()).min(1),
});

const messageSchema = z.object({
  id: z.string(),
  senderKind: senderKindSchema,
  /** Nome do atendente nas mensagens do suporte; nulo nas da pessoa. */
  senderName: text,
  senderAdminId: text,
  content: z.string(),
  createdAt: z.string(),
  /** Na ordem em que os arquivos subiram; vazio quando não há (ou com os anexos desligados). */
  attachments: attachmentListSchema,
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

/**
 * Fatia 3: a empresa (ou a loja) por quem a pessoa agia ao abrir o pedido. `contractorUserId` é o
 * id que a rota das vagas publicadas recebe. Sem linha em `shared.stores`, nome, CNPJ, loja e
 * situação vêm nulos (a tela completa com a rota das vagas publicadas).
 */
const companySchema = z.object({
  contractorUserId: z.string().min(1),
  /** `OWNER`, `NETWORK_OWNER`, `STORE_MEMBER` ou `EMPLOYEE`; texto livre para valor novo. */
  capacity: text.catch(null),
  storeId: text.catch(null),
  name: text.catch(null),
  cnpj: text.catch(null),
  isActive: flag,
  /** Nome da rede; nulo = loja sem rede. */
  networkName: text.catch(null),
});

const detailSchema = z.object({
  request: requestSchema,
  messages: z.array(messageSchema),
  requester: requesterSchema,
  /**
   * Nulo no pedido de freelancer. Ausente (API antiga) ou fora do formato também vale nulo: a tela
   * fica como era (dados da pessoa e "Vagas recentes"), sem derrubar a conversa.
   */
  company: companySchema
    .nullable()
    .optional()
    .catch(null)
    .transform((v) => v ?? null),
  /** Só com os anexos ligados na API. Nulo = sem o botão "Anexar foto". */
  attachmentRules: attachmentRulesSchema
    .nullable()
    .optional()
    .catch(null)
    .transform((v) => v ?? null),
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

/** O cadastro da empresa no módulo de bares e restaurantes (rota das vagas publicadas). */
const publishedCompanySchema = z.object({
  userId: z.string(),
  companyName: text.catch(null),
  corporateReason: text.catch(null),
  cnpj: text.catch(null),
  contactName: text.catch(null),
  contactPhone: text.catch(null),
  contactEmail: text.catch(null),
  city: text.catch(null),
  uf: text.catch(null),
  isActive: flag,
});

const publishedVacancySchema = z.object({
  vacancyId: z.string(),
  title: z
    .string()
    .nullable()
    .optional()
    .transform((v) => v ?? ""),
  serviceType: text,
  date: text,
  /** Hora de parede da cidade da vaga (ADR-042), como na rota das vagas recentes. */
  startTime: text,
  endTime: text,
  tzShiftMinutes: z.number().optional().catch(undefined),
  vacancyStatus: z.string(),
  /** Nulo = a vaga ainda não tem serviço criado. */
  jobStatus: text,
  linkOnly: flag,
  lotId: text.catch(null),
  /** Quem publicou (o usuário da sessão); nulo em vaga antiga ou de rotina. */
  publishedByUserId: text.catch(null),
  createdAt: text.catch(null),
});

const publishedVacanciesSchema = z.object({
  /** Nulo quando o id não tem cadastro de empresa. */
  company: publishedCompanySchema
    .nullable()
    .optional()
    .catch(null)
    .transform((v) => v ?? null),
  items: z.array(publishedVacancySchema),
});

export type SupportRequestStatus = z.infer<typeof statusSchema>;
export type SupportSenderKind = z.infer<typeof senderKindSchema>;
export type SupportRequestItem = z.infer<typeof requestSchema>;
export type SupportRequestMessage = z.infer<typeof messageSchema>;
export type SupportAttachment = z.infer<typeof attachmentSchema>;
export type SupportAttachmentRules = z.infer<typeof attachmentRulesSchema>;
export type SupportRequester = z.infer<typeof requesterSchema>;
export type SupportRequestDetail = z.infer<typeof detailSchema>;
export type SupportRequestList = z.infer<typeof listSchema>;
export type RecentVacancy = z.infer<typeof recentVacancySchema>;
export type SupportRequestCompany = z.infer<typeof companySchema>;
export type PublishedCompany = z.infer<typeof publishedCompanySchema>;
export type PublishedVacancy = z.infer<typeof publishedVacancySchema>;
export type PublishedVacancies = z.infer<typeof publishedVacanciesSchema>;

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

export interface SupportReplyBody {
  content: string;
  clientMessageId: string;
  /** Os `id` dos anexos já enviados, na ordem. Vazio ou ausente = mensagem só com texto. */
  attachmentIds?: readonly string[];
}

/**
 * Responder à pessoa (o pedido vai para `ANSWERED`). `clientMessageId` é o id deste envio: repetir
 * o mesmo id não duplica a mensagem. Sem anexo, o corpo **não leva** `attachmentIds` (nem vazio):
 * uma API de antes recusa campo que não conhece com 400.
 */
export async function replySupportRequest(
  id: string,
  body: SupportReplyBody,
): Promise<SupportRequestDetail | null> {
  const payload: { content: string; clientMessageId: string; attachmentIds?: string[] } = {
    content: body.content,
    clientMessageId: body.clientMessageId,
  };
  if (body.attachmentIds && body.attachmentIds.length > 0) {
    payload.attachmentIds = [...body.attachmentIds];
  }
  const res = await requestsApi.post(`/${encodeURIComponent(id)}/messages`, payload);
  return writtenDetail(res.data?.data);
}

/** Tempo para subir uma foto (até 5 MB numa conexão lenta), como no site. */
export const SUPPORT_ATTACHMENT_UPLOAD_TIMEOUT_MS = 120_000;

/**
 * Sobe um arquivo para anexar a uma resposta (A1). Uma parte só, chamada `file`, com nome fixo: o
 * servidor ignora o nome, e assim nada do computador do atendente vai junto. `clientAttachmentId`
 * é o id deste envio: repetir o mesmo id devolve o mesmo anexo, sem guardar de novo. O header
 * `multipart/form-data` sem boundary deixa o navegador montar o corpo (como no envio de banner).
 */
export async function uploadSupportAttachment(
  file: Blob,
  clientAttachmentId: string,
): Promise<SupportAttachment> {
  const formData = new FormData();
  formData.append("file", file, "anexo.jpg");
  const res = await requestsApi.post(
    `/attachments?clientAttachmentId=${encodeURIComponent(clientAttachmentId)}`,
    formData,
    {
      headers: { "Content-Type": "multipart/form-data" },
      timeout: SUPPORT_ATTACHMENT_UPLOAD_TIMEOUT_MS,
    },
  );
  return attachmentSchema.parse(res.data?.data);
}

const attachmentUrlSchema = z.object({
  url: z.string().min(1),
  expiresInSeconds: z.number().optional(),
});

/**
 * O link de um anexo (A2), para abrir agora: vale 5 minutos. Não guardar, não mostrar na tela, não
 * mandar para registro de erro.
 */
export async function getSupportAttachmentUrl(
  requestId: string,
  attachmentId: string,
): Promise<{ url: string }> {
  const res = await requestsApi.get(
    `/${encodeURIComponent(requestId)}/attachments/${encodeURIComponent(attachmentId)}/url`,
  );
  return { url: attachmentUrlSchema.parse(res.data?.data).url };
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

/**
 * Fatia 3: as vagas que a empresa publicou, da mais nova para a mais velha, e o cadastro dela.
 * `contractorUserId` é o `company.contractorUserId` do detalhe do pedido.
 */
export async function getCompanyPublishedVacancies(
  contractorUserId: string,
  signal?: AbortSignal,
): Promise<PublishedVacancies> {
  const res = await adminApi.get(
    `/users/${encodeURIComponent(contractorUserId)}/published-vacancies`,
    { params: { limit: PUBLISHED_VACANCIES_LIMIT }, signal },
  );
  return publishedVacanciesSchema.parse(res.data?.data);
}
