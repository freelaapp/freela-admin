import { formatInstantDate, formatVacancyDate, formatVacancyTime } from "@/lib/date.utils";
import { searchLink, type SearchLink } from "@/modules/shared/application/search-handoff";
import { apiErrorOf } from "../infrastructure/api-error";
import type {
  PublishedCompany,
  PublishedVacancy,
  RecentVacancy,
  SupportRequestCompany,
  SupportRequestFilter,
  SupportRequestItem,
  SupportRequestList,
  SupportRequestMessage,
  SupportRequestStatus,
  SupportRequester,
} from "../infrastructure/support-requests-api";
import { candidacyStatusLabel, vacancySituation } from "./engagement-format";
import { formatCnpj } from "./ficha-presentation";
import { dayHourLabel } from "./support-queue-presentation";

/**
 * Textos das telas de "Solicitações" (cartão 410d1ab9, fatia 1): a lista por aba e a conversa de um
 * pedido com o painel da pessoa. Puro (sem React).
 */

const MINUTE = 60_000;

/** Teto de mensagens de um pedido na API: chegando nele, ninguém escreve mais. */
export const SUPPORT_REQUEST_MAX_MESSAGES = 100;
/** Teto de uma mensagem na API, contado depois de aparar os espaços das pontas. */
export const SUPPORT_REPLY_MAX_LENGTH = 2000;
/** A API devolve no máximo isto por aba. */
export const SUPPORT_REQUESTS_LIST_LIMIT = 200;

/**
 * As solicitações não estão ligadas nesta API: a chave está desligada (404 `FEATURE_DISABLED`) ou a
 * API ainda não tem as rotas (404 sem o código do pedido). Só o 404 de "pedido não encontrado" fica
 * de fora.
 */
export function isSupportRequestsDisabled(error: unknown): boolean {
  const e = apiErrorOf(error);
  return e.status === 404 && e.code !== "SUPPORT_REQUEST_NOT_FOUND";
}

/** O pedido não existe (404 `SUPPORT_REQUEST_NOT_FOUND`). */
export function isSupportRequestNotFound(error: unknown): boolean {
  const e = apiErrorOf(error);
  return e.status === 404 && e.code === "SUPPORT_REQUEST_NOT_FOUND";
}

const TAB_LABEL: Record<SupportRequestFilter, string> = {
  open: "Abertas",
  answered: "Respondidas",
  closed: "Encerradas",
};

export const SUPPORT_REQUEST_FILTERS: readonly SupportRequestFilter[] = [
  "open",
  "answered",
  "closed",
];

/** "Abertas 3": o nome da aba com o contador, quando a lista já chegou. */
export function supportRequestTabLabel(
  filter: SupportRequestFilter,
  counts: SupportRequestList["counts"] | undefined,
): string {
  return counts ? `${TAB_LABEL[filter]} ${counts[filter]}` : TAB_LABEL[filter];
}

const EMPTY_LABEL: Record<SupportRequestFilter, string> = {
  open: "Nenhuma solicitação esperando resposta.",
  answered: "Nenhuma solicitação respondida.",
  closed: "Nenhuma solicitação encerrada nos últimos 30 dias.",
};

export function supportRequestEmptyLabel(filter: SupportRequestFilter): string {
  return EMPTY_LABEL[filter];
}

const STATUS_LABEL: Record<SupportRequestStatus, string> = {
  OPEN: "Esperando resposta",
  ANSWERED: "Respondida",
  CLOSED: "Encerrada",
};

export function supportRequestStatusLabel(status: SupportRequestStatus): string {
  return STATUS_LABEL[status];
}

/** Quem abriu: "Freelancer" na fatia 1; papel que a tela ainda não conhece sai como veio. */
export function requesterRoleLabel(role: string): string {
  if (role === "PROVIDER") return "Freelancer";
  if (role === "CONTRACTOR") return "Empresa";
  return role;
}

/**
 * "Empresa · Bar do Zé" no pedido de empresa com o nome da loja (fatia 3); sem o nome, só o papel
 * ("Empresa", "Freelancer"), como antes.
 */
export function requesterKindLabel(role: string, companyName: string | null | undefined): string {
  const label = requesterRoleLabel(role);
  const name = companyName?.trim();
  return role === "CONTRACTOR" && name ? `${label} · ${name}` : label;
}

const CAPACITY_LABEL: Record<string, string> = {
  OWNER: "Dono da conta",
  NETWORK_OWNER: "Dono da rede, dentro da loja",
  STORE_MEMBER: "Usuário da loja",
  EMPLOYEE: "Gerente (login de funcionário)",
};

/**
 * "Abriu como" (fatia 3): em que condição a pessoa abriu o pedido de empresa. Nulo no pedido de
 * freelancer; valor que a tela ainda não conhece sai como veio.
 */
export function requesterCapacityLabel(capacity: string | null | undefined): string | null {
  const value = capacity?.trim();
  if (!value) return null;
  return CAPACITY_LABEL[value] ?? value;
}

/** O nome do cadastro de agora; conta sem nome (ou anonimizada) ganha um texto no lugar. */
export function requesterNameLabel(name: string | null | undefined): string {
  return name?.trim() || "Pessoa sem nome no cadastro";
}

function elapsedLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
  }
  const days = Math.floor(minutes / (24 * 60));
  return days === 1 ? "1 dia" : `${days} dias`;
}

/** "esperando há 12 min" / "há 2h05" / "há 3 dias". Nulo fora de "Abertas". */
export function waitingLabel(waitingSince: string | null, now: Date): string | null {
  if (!waitingSince) return null;
  const since = Date.parse(waitingSince);
  if (Number.isNaN(since)) return null;
  const minutes = Math.max(0, Math.floor((now.getTime() - since) / MINUTE));
  return minutes < 1 ? "esperando há menos de 1 min" : `esperando há ${elapsedLabel(minutes)}`;
}

/** "hoje às 14h05" / "ontem às 18h20" / "seg 14/12 às 9h" (Brasília). Nulo se a data não serve. */
export function momentLabel(iso: string | null | undefined, now: Date): string | null {
  if (!iso) return null;
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? null : dayHourLabel(at, now);
}

/** "Com Bruna Lima": quem respondeu primeiro. Nulo enquanto ninguém respondeu. */
export function assignedLabel(request: Pick<SupportRequestItem, "assignedAdminName">): string | null {
  const name = request.assignedAdminName?.trim();
  return name ? `Com ${name}` : null;
}

/**
 * Como terminou, conforme quem encerrou (`closedBy`, fatia 2):
 *  - a pessoa: "Encerrada pela pessoa, hoje às 14h05";
 *  - o sistema: "Encerrada sozinha (7 dias sem resposta da pessoa), hoje às 7h30";
 *  - o suporte, nulo, ausente ou valor novo: "Encerrada por Bruna Lima, hoje às 14h05" (sem o nome
 *    se a API não mandou).
 * Nulo se o pedido não está encerrado.
 */
export function closedLabel(
  request: Pick<SupportRequestItem, "status" | "closedAt" | "closedByAdminName" | "closedBy">,
  now: Date,
): string | null {
  if (request.status !== "CLOSED") return null;
  const when = momentLabel(request.closedAt, now);
  const at = when ? `, ${when}` : "";
  if (request.closedBy === "REQUESTER") return `Encerrada pela pessoa${at}`;
  if (request.closedBy === "AUTO") return `Encerrada sozinha (7 dias sem resposta da pessoa)${at}`;
  const by = request.closedByAdminName?.trim();
  return `Encerrada${by ? ` por ${by}` : ""}${at}`;
}

const dayMonthBrt = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  day: "2-digit",
  month: "2-digit",
});

/**
 * "Encerra sozinha em 28/12 se a pessoa não responder." Só em pedido respondido com `autoCloseAt`
 * (a API manda só com a chave do encerramento ligada). O dia é o de Brasília. Nulo nos outros casos.
 */
export function autoCloseLabel(
  request: Pick<SupportRequestItem, "status" | "autoCloseAt">,
): string | null {
  if (request.status !== "ANSWERED" || !request.autoCloseAt) return null;
  const at = new Date(request.autoCloseAt);
  if (Number.isNaN(at.getTime())) return null;
  return `Encerra sozinha em ${dayMonthBrt.format(at)} se a pessoa não responder.`;
}

/** Aviso da recusa 409 `SUPPORT_REQUEST_CLOSED` ao responder ou encerrar. */
export const SUPPORT_REQUEST_ALREADY_CLOSED = "Esta solicitação já foi encerrada.";

/**
 * O aviso de uma escrita recusada (responder ou encerrar). Pedido já encerrado (409
 * `SUPPORT_REQUEST_CLOSED`, por exemplo a pessoa tocou em "Resolvido, obrigado"): texto curto para
 * o atendente, porque o da API fala com a pessoa. Outros erros: a frase da API ou o texto padrão.
 */
export function supportRequestWriteErrorMessage(error: unknown, fallback: string): string {
  const e = apiErrorOf(error);
  if (e.status === 409 && e.code === "SUPPORT_REQUEST_CLOSED") return SUPPORT_REQUEST_ALREADY_CLOSED;
  return e.message ?? fallback;
}

/** O começo da última mensagem; a do suporte ganha "Suporte: " na frente. */
export function lastMessageLine(
  request: Pick<SupportRequestItem, "lastMessagePreview" | "lastMessageSenderKind">,
): string | null {
  const preview = request.lastMessagePreview?.trim();
  if (!preview) return null;
  return request.lastMessageSenderKind === "SUPPORT" ? `Suporte: ${preview}` : preview;
}

export function messageCountLabel(count: number): string {
  return count === 1 ? "1 mensagem" : `${count} mensagens`;
}

/** Quem escreveu a mensagem: o atendente pelo nome (fotografado) ou a pessoa pelo nome de agora. */
export function messageAuthorLabel(
  message: Pick<SupportRequestMessage, "senderKind" | "senderName">,
  requesterName: string | null | undefined,
): string {
  if (message.senderKind === "SUPPORT") return message.senderName?.trim() || "Suporte";
  return requesterNameLabel(requesterName);
}

/** Só se encerra pedido já respondido (a API recusa em `OPEN`). */
export function canCloseSupportRequest(status: SupportRequestStatus): boolean {
  return status === "ANSWERED";
}

export const CLOSE_NEEDS_REPLY_HINT = "Responda à pessoa antes de encerrar.";

/** A conversa ainda aceita resposta do suporte? (não encerrada e abaixo do teto de mensagens) */
export function canReplySupportRequest(
  request: Pick<SupportRequestItem, "status" | "messageCount">,
): boolean {
  return request.status !== "CLOSED" && request.messageCount < SUPPORT_REQUEST_MAX_MESSAGES;
}

/** "Campinas / SP", "Campinas" ou nulo. */
export function requesterPlaceLabel(requester: Pick<SupportRequester, "city" | "state">): string | null {
  const parts = [requester.city?.trim(), requester.state?.trim()].filter(Boolean);
  return parts.length ? parts.join(" / ") : null;
}

const ACCOUNT_STATUS_LABEL: Record<string, string> = {
  PENDING_DELETION: "Exclusão da conta pedida",
  DELETION_SUSPENDED: "Exclusão da conta suspensa",
  DELETED: "Conta excluída",
};

/** Situação da conta em poucas palavras; nulo se a API não mandou. */
export function accountStatusLabel(
  requester: Pick<SupportRequester, "accountStatus" | "isActive">,
): string | null {
  const status = requester.accountStatus;
  if (!status) return null;
  if (status === "ACTIVE") return requester.isActive === false ? "Conta desativada" : "Conta ativa";
  return ACCOUNT_STATUS_LABEL[status] ?? status;
}

/** "Cadastro em 12/03/2026" (Brasília); nulo sem a data. */
export function registeredLabel(registeredAt: string | null): string | null {
  if (!registeredAt) return null;
  const date = formatInstantDate(registeredAt);
  return date === "—" ? null : `Cadastro em ${date}`;
}

/**
 * O cadastro da pessoa em Usuários, já filtrado pelo e-mail (ou pelo telefone): é a lista que mostra
 * todo cadastro. Nulo sem e-mail e sem telefone.
 */
export function requesterProfileLink(
  requester: Pick<SupportRequester, "email" | "phone">,
): SearchLink | null {
  const term = requester.email?.trim() || requester.phone?.trim();
  return term ? searchLink("/usuarios", "busca", term) : null;
}

/** A vaga aberta em Vagas Empresa (o mesmo link de "Abrir a vaga" da Fila). */
export function recentVacancyHref(vacancyId: string): string {
  return `/jobs?vaga=${encodeURIComponent(vacancyId)}`;
}

/**
 * "19/12/2026 · 18:00 às 23:00". `startTime` e `endTime` já são a hora de parede da cidade da vaga
 * (ADR-042): saem como vieram, sem somar `tzShiftMinutes`; quem diz que o relógio não é o de
 * Brasília é a nota ao lado.
 */
export function recentVacancyWhen(
  vacancy: Pick<RecentVacancy, "date" | "startTime" | "endTime">,
): string {
  const day = vacancy.date ? formatVacancyDate(vacancy.date) : "—";
  if (!vacancy.startTime) return day;
  const start = formatVacancyTime(vacancy.startTime);
  const end = vacancy.endTime ? formatVacancyTime(vacancy.endTime) : null;
  return `${day} · ${start}${end ? ` às ${end}` : ""}`;
}

/** "Candidatura: Aceita · Vaga: Concluída". */
export function recentVacancySituation(
  vacancy: Pick<RecentVacancy, "candidacyStatus" | "vacancyStatus" | "jobStatus">,
): string {
  return `Candidatura: ${candidacyStatusLabel(vacancy.candidacyStatus)} · Vaga: ${vacancySituation(vacancy.vacancyStatus, vacancy.jobStatus)}`;
}

// ─── Fatia 3: pedido de empresa ─────────────────────────────────────────────

/** O bloco "Empresa" do painel, pronto para a tela. Linha nula = a tela não mostra. */
export interface CompanyBlockView {
  name: string;
  cnpj: string | null;
  network: string | null;
  situation: string | null;
  capacity: string | null;
  corporateReason: string | null;
  contactName: string | null;
  contactPhone: string | null;
  contactEmail: string | null;
  place: string | null;
}

const trimmed = (value: string | null | undefined): string | null => value?.trim() || null;

/**
 * O bloco "Empresa": nome, CNPJ, rede, situação e "Abriu como" vêm do pedido (`company`); razão
 * social, contato e cidade vêm da rota das vagas publicadas (`published`), que pode ainda não ter
 * chegado ou ter falhado. Nome, CNPJ e situação que o pedido não trouxe (empresa sem linha em
 * `shared.stores`) são completados pela rota.
 *  - Rede: "Sem rede" só quando a loja existe e não tem rede; sem a loja, não dá para saber (nulo).
 */
export function companyBlockView(
  company: SupportRequestCompany,
  published: PublishedCompany | null | undefined,
): CompanyBlockView {
  const network = trimmed(company.networkName);
  const isActive = company.isActive ?? published?.isActive ?? null;
  const place = [trimmed(published?.city), trimmed(published?.uf)].filter(Boolean);
  return {
    name:
      trimmed(company.name) ?? trimmed(published?.companyName) ?? "Empresa sem nome no cadastro",
    cnpj: formatCnpj(trimmed(company.cnpj) ?? trimmed(published?.cnpj)),
    network: network ?? (company.storeId ? "Sem rede" : null),
    situation: isActive === null ? null : isActive ? "Ativa" : "Desativada",
    capacity: requesterCapacityLabel(company.capacity),
    corporateReason: trimmed(published?.corporateReason),
    contactName: trimmed(published?.contactName),
    contactPhone: trimmed(published?.contactPhone),
    contactEmail: trimmed(published?.contactEmail),
    place: place.length ? place.join(" / ") : null,
  };
}

/** "Vaga: Aberta" (a vaga publicada não tem candidatura da pessoa). */
export function publishedVacancySituation(
  vacancy: Pick<PublishedVacancy, "vacancyStatus" | "jobStatus">,
): string {
  return `Vaga: ${vacancySituation(vacancy.vacancyStatus, vacancy.jobStatus)}`;
}

/** A vaga foi publicada pela pessoa que abriu o pedido? Vaga sem quem publicou nunca é. */
export function publishedByRequester(
  vacancy: Pick<PublishedVacancy, "publishedByUserId">,
  requesterUserId: string,
): boolean {
  return !!vacancy.publishedByUserId && vacancy.publishedByUserId === requesterUserId;
}

/**
 * A rota das vagas publicadas não existe nesta API (404): a API ainda não tem a fatia 3. Tentar de
 * novo não adianta; outras falhas (rede, 500) podem passar ao tentar de novo.
 */
export function isPublishedVacanciesUnavailable(error: unknown): boolean {
  return apiErrorOf(error).status === 404;
}
