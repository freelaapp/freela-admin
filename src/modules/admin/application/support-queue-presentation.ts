import { formatPhoneBr } from "@/lib/utils";
import { apiErrorOf } from "../infrastructure/api-error";
import type {
  SupportCaseDetail,
  SupportCaseItem,
  SupportCaseReason,
  SupportCaseReserveCall,
  SupportCaseRisk,
  SupportContactChannel,
  SupportContactResult,
  SupportCaseCloseOutcome,
} from "../infrastructure/support-cases-api";

/**
 * Textos da página "Fila do suporte" (fluxo v2, fatia C2; designer, lote 2 §5.3) e as mensagens
 * prontas A a E do Guia do suporte, com os colchetes preenchidos pelo caso. Puro (sem React).
 */

import { toInstant, toWall, wallNowMs, type VacancyShift } from "@/lib/vacancy-clock";

const SP_TZ = "America/Sao_Paulo";
const MINUTE = 60_000;

/** A chave da API está desligada: a rota respondeu 404 `FEATURE_DISABLED`. */
export function isSupportQueueDisabled(error: unknown): boolean {
  const e = apiErrorOf(error);
  return e.status === 404 && e.code === "FEATURE_DISABLED";
}

const REASON_LABEL: Record<SupportCaseReason, string> = {
  NO_ONE_AVAILABLE: "Ninguém disponível",
  ALL_FAILED: "Ninguém aceitou o chamado",
  QUEUE_EMPTY: "Fila sem suplentes",
  DAILY_CUTOFF: "Corte diário",
  NO_SHOW: "Não chegou",
  NO_CANDIDATES: "Ninguém se candidatou",
  RESERVE_APPROVAL: "Empresa não respondeu à sugestão de suplente",
  ATTENDANCE_DISPUTE: "Contestação de presença",
  NOT_ARRIVED_REVIEW: "Não chegou · conferir a falta",
  NOT_STARTED: "Serviço não iniciado · empresa sem resposta",
  START_UNPROVEN: "Iniciado sem a localização confirmar · empresa sem resposta",
  PRESTART_NO_REPLY: "Não respondeu se vai",
};

const RISK_LABEL: Record<SupportCaseRisk, string> = {
  NO_PRINCIPAL: "sem ninguém escolhido",
  PRINCIPAL_UNCONFIRMED: "sem confirmar",
  FIRST_ACCEPT_NO_RESERVE: "1º turno sem suplente",
  NO_RESERVE: "sem suplente",
};

/** "Ação sugerida no cartão" (designer §5.3). */
const ACTION_LABEL: Record<SupportCaseReason, string> = {
  NO_ONE_AVAILABLE: "Resgate de vaga",
  ALL_FAILED: "Resgate de vaga",
  QUEUE_EMPTY: "Convidar compatíveis",
  DAILY_CUTOFF: "Resolver antes do fim do expediente",
  NO_SHOW: "Ligar uma vez para o freelancer; sem resposta, resgate",
  NO_CANDIDATES: "Convidar compatíveis; resgate",
  RESERVE_APPROVAL: "Ligar para a empresa e registrar a resposta",
  ATTENDANCE_DISPUTE: "Ligar para o freelancer e para a empresa; decidir em Verificação de serviços",
  NOT_ARRIVED_REVIEW:
    "Ligar para o freelancer e para a empresa; decidir: falta confirmada ou não foi falta",
  NOT_STARTED:
    "Ligar para a empresa e para o freelancer (ele foi?); decidir em Verificação de serviços",
  START_UNPROVEN:
    "Ligar para a empresa (ele estava lá?) e para o freelancer; decidir em Verificação de serviços",
  PRESTART_NO_REPLY:
    "Ligar para o freelancer. Vai? “Manter o freelancer”. Não vai ou não atende? Chamar um suplente em “Ações da vaga”",
};

/** Selo do motivo: "Ninguém aceitou o chamado", "Corte das 16h30: sem confirmar". */
export function reasonLabel(
  item: Pick<SupportCaseItem, "reason" | "risk">,
  cutoffLabel: string,
): string {
  // Motivo que o Admin ainda não conhece (API mais nova): o código, nunca um selo vazio.
  if (item.reason !== "DAILY_CUTOFF") return REASON_LABEL[item.reason] ?? item.reason;
  const base = cutoffLabel
    ? `Corte das ${cutoffLabel}`
    : REASON_LABEL.DAILY_CUTOFF;
  return item.risk ? `${base}: ${RISK_LABEL[item.risk]}` : base;
}

export function actionLabel(reason: SupportCaseReason): string {
  return ACTION_LABEL[reason] ?? "Abrir a vaga e decidir o que fazer";
}

/**
 * O caso decide-se na Verificação de serviços e ainda está aberto: a contestação de presença,
 * desde 06/12 o serviço não iniciado sem resposta da empresa (`NOT_STARTED`) e, desde 10/12, o
 * iniciado pelo freelancer sem a localização confirmar (`START_UNPROVEN`, D1). Nos três a API
 * recusa o "Fechar caso" à mão e o caso fecha sozinho depois da decisão.
 */
export function isOpenAttendanceDispute(item: Pick<SupportCaseItem, "reason" | "status">): boolean {
  return (
    (item.reason === "ATTENDANCE_DISPUTE" ||
      item.reason === "NOT_STARTED" ||
      item.reason === "START_UNPROVEN") &&
    isActive(item)
  );
}

/** Por que o caso de contestação não tem "Fechar caso" (texto da API para o mesmo recado). */
export const ATTENDANCE_DISPUTE_CLOSE_HINT =
  "Decida a presença em Verificação de serviços. O caso fecha sozinho depois da decisão.";

/**
 * Item 4 (01/12): o "Não chegou" a conferir ainda aberto (decide-se no próprio cartão, com
 * "Falta confirmada" ou "Não foi falta"; a API recusa o "Fechar caso" comum).
 */
export function isOpenNotArrivedReview(item: Pick<SupportCaseItem, "reason" | "status">): boolean {
  return item.reason === "NOT_ARRIVED_REVIEW" && isActive(item);
}

/** Por que o caso do "Não chegou" não tem "Fechar caso" (o mesmo recado do 409 da API). */
export const NOT_ARRIVED_REVIEW_CLOSE_HINT =
  "Decida a falta neste caso: “Falta confirmada” ou “Não foi falta”. A falta nunca é registrada sozinha e o caso não fecha por prazo.";

/**
 * Os motivos da vaga congelada (fluxo da vaga, contrato 04, 4.4): sem prova e sem resposta da
 * empresa, o pagamento só sai com resposta de gente.
 */
function isFrozenPayment(reason: SupportCaseReason | undefined): boolean {
  return reason === "NOT_STARTED" || reason === "START_UNPROVEN";
}

/**
 * Selo de escalado. Presença R6: o prazo do freelancer para responder à contestação venceu e o
 * caso subiu na fila. Item 4 (01/12), "Não chegou" a conferir: ninguém decidiu no prazo do
 * parâmetro (a hora vem do bloco do caso; o `escalatedAt` do topo também é marcado pela API, mas o
 * texto do freelancer não serve). `null` = sem o campo (chave desligada) ou ainda no prazo.
 */
export function escalatedLabel(
  item: Pick<SupportCaseItem, "escalatedAt" | "status"> &
    Partial<Pick<SupportCaseItem, "reason" | "notArrivedReview" | "tzShiftMinutes">>,
  now: Date = new Date(),
): string | null {
  if (!isActive(item)) return null;
  if (item.reason === "NOT_ARRIVED_REVIEW") {
    const review = item.notArrivedReview ?? null;
    if (review && review.state !== "PENDING") return null;
    const at = review?.escalatedAt ?? item.escalatedAt ?? null;
    if (!at) return null;
    const prazo = review
      ? `ninguém decidiu em ${review.escalationHours} h (o prazo “Prazo do suporte para conferir um Não chegou”, em Configurações)`
      : "ninguém decidiu no prazo (em Configurações)";
    return `Subiu na fila ${dayHourLabel(new Date(at), now, item.tzShiftMinutes)}: ${prazo}. O time foi avisado.`;
  }
  if (!item.escalatedAt) return null;
  if (isFrozenPayment(item.reason)) {
    return "Sem resposta há mais de 1 dia de atendimento. O pagamento continua parado.";
  }
  return `Escalado às ${hourLabel(new Date(item.escalatedAt), item.tzShiftMinutes)}: o prazo do freelancer para responder venceu`;
}

/** Link da Verificação de serviços, já no serviço da vaga quando a API manda o `jobId`. */
export function attendanceReviewHref(item: Pick<SupportCaseItem, "jobId">): string {
  return item.jobId
    ? `/verificacao-servicos?job=${encodeURIComponent(item.jobId)}`
    : "/verificacao-servicos";
}

/** Estado do caso no cartão: "Aberto", "Comigo", "Com Fulana", ou como terminou. */
export function statusLabel(
  item: SupportCaseItem,
  myAdminId: string | null | undefined,
): string {
  switch (item.status) {
    case "OPEN":
      return "Aberto";
    case "IN_PROGRESS":
      if (item.assignedTo && item.assignedTo.adminId === myAdminId)
        return "Comigo";
      return `Com ${firstName(item.assignedTo?.name) ?? "outra pessoa"}`;
    case "SAVED":
      // Item 4 (01/12): a decisão do "Não chegou" fecha o caso com `SAVED` + `SYSTEM_RESOLVED`
      // (também a do suporte); o estado de verdade é o da conferência.
      if (item.reason === "NOT_ARRIVED_REVIEW") {
        const outcome = notArrivedOutcome(item);
        if (outcome) return outcome;
      }
      return item.closeReason === "SYSTEM_RESOLVED"
        ? "O sistema resolveu"
        : "Vaga salva";
    case "NOT_SAVED":
      return "Não conseguimos";
    case "CANCELLED":
      if (item.closeReason === "VACANCY_CANCELLED") return "Vaga cancelada";
      if (item.closeReason === "VACANCY_STARTED") return "A vaga começou";
      return "A empresa cancelou";
    default:
      return item.status;
  }
}

/** "Falta confirmada" / "Não foi falta" de um caso do "Não chegou", pelo bloco ou pela nota. */
function notArrivedOutcome(item: SupportCaseItem): string | null {
  const state = item.notArrivedReview?.state;
  if (state === "CONFIRMED") return "Falta confirmada";
  if (state === "DISMISSED") return "Não foi falta";
  const note = item.closeNote ?? "";
  if (note.startsWith("Falta confirmada")) return "Falta confirmada";
  if (note.startsWith("Não foi falta")) return "Não foi falta";
  return null;
}

export function isActive(item: Pick<SupportCaseItem, "status">): boolean {
  return item.status === "OPEN" || item.status === "IN_PROGRESS";
}

const brNumber = (n: number) => String(n).replace(".", ",");

/**
 * Resumo do pedido de OK do suplente (F2), no cartão do caso `RESERVE_APPROVAL`:
 * "Ana saiu às 13h10. Sugerido: Bruno Alves (★4,8 · 2,1 km). Prazo da empresa: venceu 13h30."
 * Na sugestão: "Sugestão de suplente sem resposta. Sugerido: …". Caso fechado: como terminou
 * ("Aprovado pelo suporte (Júlia) em nome de Carla Mendes" / "A empresa respondeu"). Sem o campo
 * da API (chave desligada), outro motivo ou pedido já sem vida: `null` e o cartão fica como era.
 */
export function reserveApprovalSummary(
  item: Pick<
    SupportCaseItem,
    "reason" | "status" | "reserveApproval" | "closeReason" | "closeNote" | "closedBy"
  > & { tzShiftMinutes?: number },
  now: Date = new Date(),
): string | null {
  if (item.reason !== "RESERVE_APPROVAL") return null;
  if (!isActive(item)) {
    const note = item.closeNote ?? "";
    if (note.startsWith("A empresa respondeu")) return "A empresa respondeu";
    const who = /em nome de (.+?) \(/.exec(note)?.[1];
    if (item.closeReason === "SUPPORT_FOUND" && who) {
      const admin = firstName(item.closedBy?.name);
      return `Aprovado pelo suporte${admin ? ` (${admin})` : ""} em nome de ${who}`;
    }
    return null;
  }
  const a = item.reserveApproval;
  if (!a) return null;
  const details = [
    typeof a.suggested.averageRating === "number" && a.suggested.averageRating > 0
      ? `★${brNumber(a.suggested.averageRating)}`
      : null,
    typeof a.suggested.distanceInKm === "number"
      ? `${brNumber(a.suggested.distanceInKm)} km`
      : null,
  ].filter(Boolean);
  const suggested = `Sugerido: ${a.suggested.name?.trim() || "o suplente"}${details.length ? ` (${details.join(" · ")})` : ""}.`;
  const opening =
    a.trigger === "SUGGESTION" || !a.subjectFirstName
      ? "Sugestão de suplente sem resposta."
      : `${a.subjectFirstName} ${a.trigger !== "OFFER_MISSED" && a.subjectLeftAt ? `saiu às ${hourLabel(new Date(a.subjectLeftAt), item.tzShiftMinutes)}` : "não aceitou o convite"}.`;
  const deadline = new Date(a.deadlineAt);
  const expired = !!a.expiredAt || deadline.getTime() <= now.getTime();
  return `${opening} ${suggested} Prazo da empresa: ${expired ? "venceu" : "vence"} ${hourLabel(deadline, item.tzShiftMinutes)}.`;
}

/** "14h30": a hora no formato das mensagens, em Brasília (ou no relógio da vaga, com `shift`). */
export function hourLabel(at: Date, shift?: VacancyShift): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: SP_TZ,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(toWall(at.toISOString(), shift)));
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = parts.find((p) => p.type === "minute")?.value ?? "00";
  return minute === "00" ? `${hour}h` : `${hour}h${minute}`;
}

const WEEKDAY = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** "hoje às 18h20" / "ontem às 18h20" / "amanhã às 18h20" / "ter 01/12 às 18h20" (Brasília). */
export function dayHourLabel(atReal: Date, nowReal: Date, shift?: VacancyShift): string {
  const at = new Date(toWall(atReal.toISOString(), shift));
  const now = new Date(wallNowMs(shift, nowReal.getTime()));
  const key = brasiliaDayKey(at);
  const hour = hourLabel(atReal, shift);
  if (key === brasiliaDayKey(now)) return `hoje às ${hour}`;
  if (key === brasiliaDayKey(new Date(now.getTime() - 24 * 60 * MINUTE))) return `ontem às ${hour}`;
  if (key === brasiliaDayKey(new Date(now.getTime() + 24 * 60 * MINUTE))) return `amanhã às ${hour}`;
  const [y, m, d] = key.split("-").map(Number);
  const weekday = WEEKDAY[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday} ${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")} às ${hour}`;
}

function brasiliaDayKey(at: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: SP_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}

function durationLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
  }
  const days = Math.floor(minutes / (24 * 60));
  return days === 1 ? "1 dia" : `${days} dias`;
}

/** "hoje 18h · em 4h" / "sáb 07/11, 18h · em 2 dias" / "hoje 18h · começou há 10 min". */
export function whenLabel(item: SupportCaseItem, now: Date): string {
  // `startTime` é a parede da cidade da vaga: + desloc. é o instante; o "hoje" é o de lá.
  const start = new Date(toInstant(item.startTime, item.tzShiftMinutes));
  const today = brasiliaDayKey(new Date(item.startTime)) === brasiliaDayKey(new Date(wallNowMs(item.tzShiftMinutes, now.getTime())));
  const day = today
    ? `hoje ${item.vacancy.startLabel}`
    : `${item.vacancy.dayLabel}, ${item.vacancy.startLabel}`;
  const diff = Math.round((start.getTime() - now.getTime()) / MINUTE);
  return diff >= 0
    ? `${day} · em ${durationLabel(diff)}`
    : `${day} · começou há ${durationLabel(-diff)}`;
}

/**
 * O relógio da notícia (regra de ouro do Guia): "Dar notícia à empresa até 14h30 · faltam 12 min"
 * ou, vencido, "Notícia atrasada há 3 min". Null quando a empresa não foi avisada.
 */
export function newsClock(
  newsDueAt: string | null,
  now: Date,
  shift?: VacancyShift,
): { text: string; late: boolean } | null {
  if (!newsDueAt) return null;
  const due = new Date(newsDueAt);
  const diff = Math.round((due.getTime() - now.getTime()) / MINUTE);
  if (diff >= 0) {
    return {
      text: `Dar notícia à empresa até ${hourLabel(due, shift)} · faltam ${durationLabel(diff)}`,
      late: false,
    };
  }
  return { text: `Notícia atrasada há ${durationLabel(-diff)}`, late: true };
}

/** "Contatos: nenhum" / "Contatos: 1" / "Contatos: 4". */
export function contactsLabel(count: number): string {
  return count === 0 ? "Contatos: nenhum" : `Contatos: ${count}`;
}

export const CONTACT_CHANNEL_OPTIONS: Array<{
  value: SupportContactChannel;
  label: string;
}> = [
  { value: "CALL", label: "Ligação" },
  { value: "WHATSAPP", label: "WhatsApp" },
];

export const CONTACT_RESULT_OPTIONS: Array<{
  value: SupportContactResult;
  label: string;
}> = [
  { value: "WILL_GO", label: "Vai" },
  { value: "WONT_GO", label: "Não vai" },
  { value: "NO_ANSWER", label: "Não atendeu" },
  { value: "THINKING", label: "Vai pensar" },
  { value: "OTHER", label: "Outro" },
];

/** "Vai" e "Não vai" são respostas do freelancer: a empresa, ou quem atendeu, fala, não atende ou retorna. */
export const COMPANY_RESULT_OPTIONS: Array<{
  value: SupportContactResult;
  label: string;
}> = [
  { value: "OTHER", label: "Falou" },
  { value: "NO_ANSWER", label: "Não atendeu" },
  { value: "THINKING", label: "Vai retornar" },
];

export const CLOSE_OUTCOME_OPTIONS: Array<{
  value: SupportCaseCloseOutcome;
  label: string;
}> = [
  { value: "SAVED", label: "Vaga salva: alguém confirmou" },
  { value: "NOT_SAVED", label: "Não conseguimos" },
  { value: "CONTRACTOR_CANCELLED", label: "A empresa cancelou" },
  { value: "SYSTEM_RESOLVED", label: "O sistema resolveu sozinho" },
];

export function contactResultLabel(result: SupportContactResult): string {
  return (
    CONTACT_RESULT_OPTIONS.find((o) => o.value === result)?.label ?? result
  );
}

export function contactChannelLabel(channel: SupportContactChannel): string {
  return (
    CONTACT_CHANNEL_OPTIONS.find((o) => o.value === channel)?.label ?? channel
  );
}

function firstName(name: string | null | undefined): string | null {
  const first = (name ?? "").trim().split(/\s+/)[0];
  return first || null;
}

export interface ReadyMessage {
  key: "A" | "B" | "C" | "D" | "E";
  title: string;
  text: string;
}

/**
 * Mensagens prontas A a E do Guia (designer §5.3, marcadas como sugestão), com os colchetes
 * preenchidos pelo caso. O que o caso não sabe fica entre colchetes para o suporte completar.
 *  - A: a hora prometida é a do relógio do caso (ou agora + a regra de ouro);
 *  - B: o número de profissionais sai dos contatos registrados (fora a empresa);
 *  - C: sem pronome ("A presença já está confirmada");
 *  - E: "candidate-se pelo app" (o freelancer se candidata, não aceita), com o link da vaga.
 */
export function readyMessages(input: {
  detail: SupportCaseDetail;
  myName: string | null | undefined;
  now: Date;
  firstNewsMinutes: number;
}): ReadyMessage[] {
  const { detail, now, firstNewsMinutes } = input;
  const contact = firstName(detail.contractor.contactName);
  const me = firstName(input.myName) ?? "[seu nome]";
  const funcao = detail.vacancy.title;
  const day = detail.vacancy.dayLabel;
  const start = detail.vacancy.startLabel;
  const end = detail.vacancy.endLabel;
  const due = detail.newsDueAt
    ? new Date(detail.newsDueAt)
    : new Date(now.getTime() + firstNewsMinutes * MINUTE);
  const reached = new Set(
    detail.contacts
      .filter((k) => k.kind !== "CONTRACTOR")
      .map((k) =>
        k.kind === "PROVIDER"
          ? `c:${k.candidacyId}`
          : `o:${(k.name ?? "").trim().toLowerCase()}`,
      ),
  ).size;
  const principal = detail.people.find((p) => p.role === "PRINCIPAL");
  const freelancer = firstName(principal?.name) ?? "[nome do freelancer]";
  const place =
    detail.vacancy.neighborhood ?? detail.vacancy.city ?? "[bairro/cidade]";
  const pay = detail.payLabel ?? "[valor]";

  return [
    {
      key: "A",
      title: "Ao assumir o caso (para a empresa)",
      text: `Olá${contact ? `, ${contact}` : ""}! Aqui é ${me}, do suporte do Freela. Já estou cuidando da sua vaga de ${funcao} para ${day} às ${start}. Te dou notícia até ${hourLabel(due)}.`,
    },
    {
      key: "B",
      title: "Enquanto procura (para a empresa)",
      // Lote 3 (QA de 04/11, achado 13): com 0 contatos, "Já falei com 0 profissionais" não serve.
      text:
        reached === 0
          ? `${contact ? `${contact}, estou` : "Estou"} procurando agora e te atualizo em ${firstNewsMinutes} minutos.`
          : `${contact ? `${contact}, seguimos` : "Seguimos"} procurando. Já falei com ${reached} ${reached === 1 ? "profissional" : "profissionais"} e estou aguardando retorno. Volto a te atualizar em ${firstNewsMinutes} minutos.`,
    },
    {
      key: "C",
      title: "Vaga salva (para a empresa)",
      text: `Resolvido! ${freelancer} vai cobrir sua vaga de ${day} às ${start}. A presença já está confirmada. Os dados estão no app.`,
    },
    {
      key: "D",
      title: "Não conseguimos (para a empresa)",
      text: `${contact ? `${contact}, infelizmente` : "Infelizmente"} não conseguimos um profissional para ${day} às ${start}. Estou te avisando agora para você ter tempo de se organizar. Peço desculpas. Sua vaga segue aberta no app e, se aparecer alguém, te aviso na hora.`,
    },
    {
      key: "E",
      title: "Vaga urgente (grupo de WhatsApp de freelancers)",
      text: `VAGA URGENTE – ${funcao} em ${place}, ${day} das ${start} às ${end}, R$ ${pay}. Quem puder, responda aqui ou candidate-se pelo app: ${detail.vacancyUrl}`,
    },
  ];
}

/** Um bloco da fila: os casos do mesmo lote juntos (`lot` preenchido) ou um caso sozinho. */
export interface SupportCaseGroup {
  lot: NonNullable<SupportCaseItem["lot"]> | null;
  items: SupportCaseItem[];
}

/**
 * Agrupa só o que a API marcou com `lot` (casos do corte diário do mesmo lote), pela ordem do
 * primeiro caso de cada lote. Caso sem `lot` fica onde está, sozinho: sem o campo, a fila é a de
 * sempre. Cada caso segue com as próprias ações; o grupo é só visual.
 */
export function groupSupportCases(items: SupportCaseItem[]): SupportCaseGroup[] {
  const groups: SupportCaseGroup[] = [];
  const byLot = new Map<string, SupportCaseGroup>();
  for (const item of items) {
    const lot = item.lot ?? null;
    if (!lot || !lot.id) {
      groups.push({ lot: null, items: [item] });
      continue;
    }
    const existing = byLot.get(lot.id);
    if (existing) {
      existing.items.push(item);
    } else {
      const group: SupportCaseGroup = { lot, items: [item] };
      byLot.set(lot.id, group);
      groups.push(group);
    }
  }
  return groups;
}

/** "Lote: 5 casos", ou "Lote: 5 casos (2 nesta lista)" quando o filtro esconde parte deles. */
export function lotGroupLabel(lot: { casesInLot: number }, shown: number): string {
  const total = `Lote: ${lot.casesInLot} ${lot.casesInLot === 1 ? "caso" : "casos"}`;
  return shown < lot.casesInLot ? `${total} (${shown} nesta lista)` : total;
}

// ─── Só o do dia (noite 17→18/11, frente C3) ────────────────────────────────

/** De que dia é o caso, em Brasília: de hoje, atrasado (dias anteriores, ainda aberto) ou dos próximos dias. */
export type SupportCaseDay = "today" | "overdue" | "upcoming";
export type SupportCaseDayFilter = SupportCaseDay | "all";

export const SUPPORT_CASE_DAY_FILTERS: readonly SupportCaseDayFilter[] = [
  "today",
  "overdue",
  "upcoming",
  "all",
];

const DAY_FILTER_LABEL: Record<SupportCaseDayFilter, string> = {
  today: "Hoje",
  overdue: "Atrasados",
  upcoming: "Próximos dias",
  all: "Todos",
};

export function dayFilterLabel(filter: SupportCaseDayFilter): string {
  return DAY_FILTER_LABEL[filter];
}

/**
 * O dia do caso é o dia do início da vaga em Brasília (`America/Sao_Paulo`). Exceção: o caso do
 * corte diário aberto hoje é de hoje, mesmo com a vaga na madrugada seguinte ou no domingo: o
 * corte só abre vaga que começa antes da próxima abertura do suporte, e a ação dele é "resolver
 * antes do fim do expediente".
 */
export function supportCaseDay(
  item: Pick<SupportCaseItem, "startTime" | "reason" | "openedAt" | "escalatedAt"> & {
    tzShiftMinutes?: number;
  },
  now: Date,
): SupportCaseDay {
  // Item 4 (01/12): o "Não chegou" a conferir é sempre de hoje — a vaga já passou, mas a decisão
  // da falta está pendente agora (e o caso sobe na fila em 24 h, já no dia seguinte ao da vaga).
  if (item.reason === "NOT_ARRIVED_REVIEW") return "today";
  // Fluxo da vaga: o congelado que subiu também. O de ontem não pode sumir em "Atrasados".
  if (isFrozenPayment(item.reason) && item.escalatedAt) return "today";
  const today = brasiliaDayKey(now);
  if (
    item.reason === "DAILY_CUTOFF" &&
    brasiliaDayKey(new Date(item.openedAt)) === today
  ) {
    return "today";
  }
  // O dia da vaga é o da parede; o "hoje" dela é o do relógio da cidade (em Manaus, às 23h30 de lá
  // já é "amanhã" em Brasília).
  const day = brasiliaDayKey(new Date(item.startTime));
  const todayThere = brasiliaDayKey(new Date(wallNowMs(item.tzShiftMinutes, now.getTime())));
  if (day === todayThere) return "today";
  // "AAAA-MM-DD" ordena como texto.
  return day < todayThere ? "overdue" : "upcoming";
}

export type SupportCaseDayCounts = Record<SupportCaseDayFilter, number>;

export function countSupportCasesByDay(
  items: SupportCaseItem[],
  now: Date,
): SupportCaseDayCounts {
  const counts: SupportCaseDayCounts = {
    today: 0,
    overdue: 0,
    upcoming: 0,
    all: items.length,
  };
  for (const item of items) counts[supportCaseDay(item, now)]++;
  return counts;
}

export function filterSupportCasesByDay(
  items: SupportCaseItem[],
  filter: SupportCaseDayFilter,
  now: Date,
): SupportCaseItem[] {
  if (filter === "all") return items;
  return items.filter((item) => supportCaseDay(item, now) === filter);
}

/**
 * Nada some sem aviso: no filtro "Hoje", quantos casos ficaram de fora e de que dias.
 * "3 casos de outros dias: 1 atrasado e 2 dos próximos dias." Sem casos de outros dias: null.
 */
export function otherDaysNotice(counts: SupportCaseDayCounts): string | null {
  const others = counts.overdue + counts.upcoming;
  if (others === 0) return null;
  const parts: string[] = [];
  if (counts.overdue > 0) {
    parts.push(
      `${counts.overdue} ${counts.overdue === 1 ? "atrasado" : "atrasados"}`,
    );
  }
  if (counts.upcoming > 0) parts.push(`${counts.upcoming} dos próximos dias`);
  return `${others} ${others === 1 ? "caso" : "casos"} de outros dias: ${parts.join(" e ")}.`;
}

const DAY_EMPTY: Record<SupportCaseDay, string> = {
  today: "Nenhum caso de hoje.",
  overdue: "Nenhum caso atrasado de dias anteriores.",
  upcoming: "Nenhum caso dos próximos dias.",
};

/** Vazio no filtro de dia (com casos em outros dias; sem nenhum caso, vale o vazio da aba). */
export function dayEmptyLabel(filter: SupportCaseDay): string {
  return DAY_EMPTY[filter];
}

/**
 * "Atualizado agora" / "Atualizado há 12 s" / "Atualizado há 3 min" / "Atualizado às 14h05",
 * pela hora da última resposta da API (`dataUpdatedAt` do TanStack Query; 0 = nunca).
 */
export function updatedAgoLabel(updatedAt: number, now: Date): string | null {
  if (!updatedAt) return null;
  const seconds = Math.max(0, Math.floor((now.getTime() - updatedAt) / 1000));
  if (seconds < 5) return "Atualizado agora";
  if (seconds < 60) return `Atualizado há ${seconds} s`;
  if (seconds < 60 * 60) return `Atualizado há ${Math.floor(seconds / 60)} min`;
  return `Atualizado às ${hourLabel(new Date(updatedAt))}`;
}

function firstNameOf(name: string | null | undefined): string {
  const first = name?.trim().split(/\s+/)[0];
  return first || "o freelancer";
}

/**
 * O cartão da confirmação do dia sem resposta (pedido do Diego, 17/12/2026): a linha do que
 * aconteceu, o "Ligar" e se cabe "Manter o freelancer". `null` fora do motivo.
 *
 * - `canKeep`: só com o caso ativo, a pessoa ainda escolhida e a pergunta ainda sem resposta. Depois
 *   de confirmar (por ela, pela empresa ou pelo suporte) o caso fecha sozinho em até 1 minuto.
 * - `call`: o telefone de quem não respondeu, enquanto o caso está ativo.
 */
export function prestartNoReplyView(
  item: Pick<SupportCaseItem, "reason" | "status" | "prestartNoReply"> & { tzShiftMinutes?: number },
  now: Date = new Date(),
): {
  summary: string;
  call: { label: string; phone: string } | null;
  canKeep: boolean;
  keep: { candidacyId: string; firstName: string } | null;
} | null {
  if (item.reason !== "PRESTART_NO_REPLY") return null;
  const active = isActive(item);
  const data = item.prestartNoReply ?? null;
  const person = data?.freelancer ?? null;
  if (!person) {
    return {
      summary: "Não achamos a confirmação do dia desta vaga. Abra a vaga para ver quem está nela.",
      call: null,
      canKeep: false,
      keep: null,
    };
  }
  const name = person.name?.trim() || "O freelancer";
  const first = firstNameOf(person.name);
  const deadline = data?.deadlineAt
    ? ` (prazo ${dayHourLabel(new Date(data.deadlineAt), now)})`
    : "";
  const decision = data?.contractorDecision ?? null;
  let summary: string;
  if (decision) {
    summary = `${contractorDecisionLabel(decision, name)} O caso fecha sozinho em até 1 minuto.`;
  } else if (!person.stillChosen) {
    summary = `${name} não está mais na vaga. Se ninguém entrou no lugar, chame um suplente em “Ações da vaga”.`;
  } else if (data?.checkStatus === "CONFIRMED") {
    summary = `${name} confirmou a presença. O caso fecha sozinho em até 1 minuto.`;
  } else if (data?.call === undefined) {
    summary = `${name} não respondeu à confirmação do dia${deadline} e continua na vaga. Ninguém foi chamado no lugar.`;
  } else {
    // O caso também nasce do aceite sem resposta: aqui não se fala em "confirmação do dia".
    const phoneLine = !active
      ? ""
      : person.phone?.trim()
        ? ` Telefone de ${first}: ${formatPhoneBr(person.phone.trim())}.`
        : " Sem telefone no cadastro.";
    // O prazo e a hora da chamada no mesmo relógio, o da cidade da vaga.
    const until = data.deadlineAt
      ? ` (prazo ${dayHourLabel(new Date(data.deadlineAt), now, item.tzShiftMinutes)})`
      : "";
    summary = `${name} não respondeu se vai${until} e continua na vaga. ${calledSentence(data.call, item.tzShiftMinutes)}${phoneLine}`;
  }
  const phone = person.phone?.trim() || null;
  const canKeep =
    active && person.stillChosen && data?.checkStatus === "NO_RESPONSE" && !decision;
  return {
    summary,
    call: active && phone ? { label: `Ligar para ${first}`, phone } : null,
    canKeep,
    keep: canKeep ? { candidacyId: person.candidacyId, firstName: first } : null,
  };
}

/** "Já chamamos João e Carla, até 13h30.", "…mas a chamada já acabou." ou "Não há suplente." */
function calledSentence(call: SupportCaseReserveCall | null, shift?: VacancyShift): string {
  if (!call) return "Não há suplente.";
  const names =
    call.offeredTo.length > 1
      ? `${call.offeredTo.slice(0, -1).join(", ")} e ${call.offeredTo.at(-1)}`
      : call.offeredTo[0];
  // `FILLED`, `EXHAUSTED` ou `CANCELLED`: ninguém mais vem, e a equipe não pode ficar esperando.
  if (call.status !== "OPEN") return `Chamamos ${names}, mas a chamada já acabou.`;
  const until = call.expiresAt ? `, até ${hourLabel(new Date(call.expiresAt), shift)}` : "";
  return `Já chamamos ${names}${until}.`;
}

/** A decisão da empresa pela tela da vaga, em uma frase. */
function contractorDecisionLabel(decision: string, name: string): string {
  if (decision === "KEEP") return `A empresa decidiu manter ${name}.`;
  if (decision === "CALL_RESERVE") return "A empresa chamou um suplente.";
  if (decision === "RELEASE") return "A empresa liberou a vaga.";
  return "A empresa já decidiu pela tela da vaga.";
}

/** A confirmação antes de "Manter o freelancer": o que acontece ao confirmar por telefone. */
export function prestartKeepCopy(firstName: string): {
  title: string;
  intro: string;
  consequences: string[];
  confirm: string;
} {
  return {
    title: `Manter ${firstName} na vaga?`,
    intro: `Use só depois de falar com ${firstName} e confirmar que vai ao serviço.`,
    consequences: [
      `Vale como presença confirmada por telefone: ${firstName} continua na vaga.`,
      `A empresa recebe o aviso de que ${firstName} confirmou.`,
      "O caso fecha sozinho em até 1 minuto.",
    ],
    confirm: `Confirmar: ${firstName} vai`,
  };
}

/**
 * O aviso depois de "Assumir". Item 4 (01/12): o "Não chegou" a conferir não é resgate de vaga (sem
 * mensagem A). 17/12: na confirmação do dia sem resposta o titular continua na vaga (sem mensagem A).
 */
export function assumedToast(reason: SupportCaseReason): string {
  if (reason === "NOT_ARRIVED_REVIEW") {
    return "Caso assumido. Ligue para o freelancer e para a empresa e decida a falta.";
  }
  if (reason === "PRESTART_NO_REPLY") {
    return "Caso assumido. Ligue para o freelancer: se vai, “Manter o freelancer”; se não vai, chame um suplente em “Ações da vaga”.";
  }
  if (isFrozenPayment(reason) || reason === "ATTENDANCE_DISPUTE") {
    return "Caso assumido. Ligue para a empresa e para o freelancer e decida em Verificação de serviços.";
  }
  return "Caso assumido. Mande a mensagem A para a empresa.";
}
