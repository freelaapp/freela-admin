import { toInstant } from "@/lib/vacancy-clock";

import type {
  SupportCaseDetail,
  SupportCaseItem,
  SupportCaseReason,
} from "../infrastructure/support-cases-api";
import { notArrivedCallTarget } from "./not-arrived-review-presentation";
import {
  dayHourLabel,
  isActive,
  isOpenAttendanceDispute,
  isOpenNotArrivedReview,
  prestartNoReplyView,
} from "./support-queue-presentation";

/**
 * O que um caso da Fila deixa fazer agora. Uma regra só para o cartão da Fila e para as "Ferramentas
 * da vaga" da Central. Puro (sem React). Caso fechado: tudo falso.
 */
export interface SupportCaseActions {
  assume: boolean;
  /** A presença decide-se na Verificação de serviços, e o caso fecha sozinho depois. */
  decideAttendance: boolean;
  /** "Falta confirmada" ou "Não foi falta". */
  decideNotArrived: boolean;
  /** "Manter o freelancer", na confirmação do dia sem resposta. */
  keep: boolean;
  /** "Aprovar em nome da empresa": só com o pedido de OK vivo (a API manda `reserveApproval`). */
  approve: boolean;
  messages: boolean;
  /** "Ações da vaga". */
  tools: boolean;
  contact: boolean;
  close: boolean;
  callFreelancer: { label: string; phone: string } | null;
  callCompany: string | null;
}

export function supportCaseActions(item: SupportCaseItem, now: Date): SupportCaseActions {
  const active = isActive(item);
  // Presença R5/R6 (lote de 30/11): a contestação decide-se na Verificação de serviços e fecha
  // sozinha depois da decisão — a API recusa o "Fechar caso" à mão.
  const dispute = isOpenAttendanceDispute(item);
  // Item 4 (01/12): o "Não chegou" a conferir decide-se nele mesmo; a API recusa o "Fechar caso"
  // comum, e as ferramentas de resgate não servem (o resgate da vaga é outro caso).
  const notArrived = isOpenNotArrivedReview(item);
  const rescue = active && !dispute && !notArrived;
  // 17/12: a confirmação do dia sem resposta. O titular continua na vaga: as mensagens prontas
  // ("estou procurando alguém") não servem; "Ações da vaga" fica (é onde se chama o suplente).
  const prestart = prestartNoReplyView(item, now);
  return {
    assume: item.status === "OPEN",
    decideAttendance: dispute,
    decideNotArrived: notArrived && item.notArrivedReview?.canDecide === true,
    keep: prestart?.canKeep === true,
    approve: active && item.reason === "RESERVE_APPROVAL" && !!item.reserveApproval,
    messages: rescue && !prestart,
    tools: rescue,
    contact: active,
    close: rescue,
    callFreelancer: notArrived ? notArrivedCallTarget(item) : (prestart?.call ?? null),
    callCompany: active ? item.contractor.phone : null,
  };
}

// ─── Quem chamar ────────────────────────────────────────────────────────────

type CallSide = "PROVIDER" | "COMPANY";

export interface CallTarget {
  side: CallSide;
  name: string | null;
  phone: string | null;
  /** O que perguntar, em uma linha. */
  hint: string | null;
  /** A mensagem do WhatsApp, que a pessoa revê e envia. Vazia = só abre a conversa. */
  message: string;
}

export interface CallPlan {
  targets: CallTarget[];
  /** O que fazer com a resposta. */
  afterwards: string | null;
}

/** Quem chamar primeiro. `Record` para um motivo novo sem linha não compilar. */
const CALL_ORDER: Record<SupportCaseReason, CallSide[]> = {
  PRESTART_NO_REPLY: ["PROVIDER", "COMPANY"],
  ATTENDANCE_DISPUTE: ["PROVIDER", "COMPANY"],
  NOT_ARRIVED_REVIEW: ["PROVIDER", "COMPANY"],
  NOT_STARTED: ["COMPANY", "PROVIDER"],
  START_UNPROVEN: ["COMPANY", "PROVIDER"],
  // Depois do resgate, o escolhido da vaga pode já ser quem entrou no lugar: só a empresa.
  NO_SHOW: ["COMPANY"],
  RESERVE_APPROVAL: ["COMPANY"],
  NO_ONE_AVAILABLE: ["COMPANY"],
  ALL_FAILED: ["COMPANY"],
  QUEUE_EMPTY: ["COMPANY"],
  NO_CANDIDATES: ["COMPANY"],
  DAILY_CUTOFF: ["COMPANY"],
};

const nameOf = (name: string | null | undefined) => name?.trim() || null;
const hello = (name: string | null) =>
  `Oi${name ? `, ${name.split(/\s+/)[0]}` : ""}! Aqui é da equipe Freela Food.`;

/** "07/11": o dia da vaga, no relógio da cidade dela. */
const shortDay = (startTime: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(startTime));

/** De quem é o caso: quem não respondeu, quem a empresa disse que não chegou ou o escolhido de agora. */
function freelancerOf(detail: SupportCaseDetail): { name: string | null; phone: string | null } | null {
  if (detail.reason === "PRESTART_NO_REPLY") {
    const person = detail.prestartNoReply?.freelancer;
    // Quem saiu da vaga não tem mais o que responder.
    return person?.stillChosen ? person : null;
  }
  if (detail.reason === "NOT_ARRIVED_REVIEW") return detail.notArrivedReview?.freelancer ?? null;
  // Vaga com dois escolhidos: a Fila não diz de qual deles é o caso.
  const chosen = detail.people.filter((p) => p.role === "PRINCIPAL");
  return chosen.length === 1 ? chosen[0] : null;
}

/** Quem chamar, na ordem, com o que perguntar e o que fazer com a resposta (contrato 04, seção 7.6). */
export function callPlan(detail: SupportCaseDetail, now: Date): CallPlan {
  const { reason, vacancy, contractor } = detail;
  const person = freelancerOf(detail);
  const freelancer = nameOf(person?.name);
  const contact = nameOf(contractor.contactName);
  const place = nameOf(vacancy.companyName);
  const at = place ? ` no ${place}` : "";
  const day = shortDay(detail.startTime);
  const start = new Date(toInstant(detail.startTime, detail.tzShiftMinutes));
  const when = dayHourLabel(start, now, detail.tzShiftMinutes);

  // Só enquanto falta a resposta. Depois que ele confirma ou a empresa decide, não há o que perguntar
  // nem o botão "Manter o freelancer": o resumo do caso já conta o que houve.
  const noReply = supportCaseActions(detail, now).keep;
  const frozen = reason === "NOT_STARTED" || reason === "START_UNPROVEN";
  const presence = frozen || reason === "ATTENDANCE_DISPUTE" || reason === "NOT_ARRIVED_REVIEW";

  const provider: CallTarget | null = person && {
    side: "PROVIDER",
    name: freelancer,
    phone: nameOf(person.phone),
    hint: null,
    message: "",
  };
  if (provider && noReply) {
    provider.hint = `Pergunte se vai ${when}.`;
    provider.message = `${hello(freelancer)} Você está na vaga de ${vacancy.title}${at}, ${when}. Você vai?`;
  } else if (provider && presence) {
    provider.hint = "Pergunte se foi ao serviço.";
    provider.message = `${hello(freelancer)} Você foi ao serviço de ${vacancy.title}${at} em ${day}?`;
  }

  const company: CallTarget = {
    side: "COMPANY",
    name: contact ?? place,
    phone: nameOf(contractor.phone),
    hint: null,
    message: "",
  };
  if (noReply) company.hint = "Só se o freelancer não for e não houver suplente.";
  if (reason === "RESERVE_APPROVAL") company.hint = "Pergunte se aprova o suplente.";
  if (frozen) {
    company.hint = "Pergunte se o freelancer foi.";
    company.message = `${hello(contact)} ${freelancer ?? "O freelancer"} foi trabalhar de ${vacancy.title} em ${day}? O pagamento está parado esperando essa resposta.`;
  }

  let afterwards: string | null = null;
  if (noReply) {
    afterwards =
      "Vai: “Manter o freelancer”. Não vai ou não atende: chame um suplente em “Ações da vaga”.";
  } else if (presence) {
    afterwards = "Com a resposta, decida em Presença, nesta página.";
  } else if (reason === "NO_SHOW" && detail.people.some((p) => p.role === "PRINCIPAL" && p.phone)) {
    afterwards =
      "O telefone de quem não apareceu está em “Ações da vaga”. Confira o nome: outra pessoa pode ter entrado no lugar.";
  }

  // Motivo que o Admin ainda não conhece (API mais nova): a empresa, que toda vaga tem.
  const order = CALL_ORDER[reason] ?? ["COMPANY"];
  return {
    targets: order
      .map((side) => (side === "COMPANY" ? company : provider))
      .filter((target): target is CallTarget => target !== null),
    afterwards,
  };
}
