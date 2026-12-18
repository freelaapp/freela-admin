import type {
  SupportCaseDetail,
  SupportCaseItem,
  SupportCaseList,
  SupportCaseNotArrivedReview,
} from "../infrastructure/support-cases-api";

/** Dados de teste da fila do suporte. Brasília = UTC−3; 07/11/2026 é sábado. */
export const brt = (iso: string) => new Date(`${iso}-03:00`);

export function supportCaseItem(
  over: Partial<SupportCaseItem> = {},
): SupportCaseItem {
  return {
    id: "case-1",
    vacancyId: "vac-1",
    reason: "ALL_FAILED",
    risk: null,
    status: "OPEN",
    startTime: brt("2026-11-07T18:00:00").toISOString(),
    openedAt: brt("2026-11-07T13:55:00").toISOString(),
    notifiedAt: brt("2026-11-07T14:00:00").toISOString(),
    newsDueAt: brt("2026-11-07T14:30:00").toISOString(),
    assignedTo: null,
    assignedAt: null,
    closedAt: null,
    closeReason: null,
    closeNote: null,
    closedBy: null,
    vacancy: {
      title: "Garçom",
      companyName: "Bar do Zé",
      neighborhood: "Pinheiros",
      city: "São Paulo",
      dayLabel: "sáb 07/11",
      startLabel: "18h",
      endLabel: "23h",
    },
    contractor: { contactName: "Carla Souza", phone: "5511988887777" },
    contactsCount: 0,
    ...over,
  };
}

export function supportCaseDetail(
  over: Partial<SupportCaseDetail> = {},
): SupportCaseDetail {
  return {
    ...supportCaseItem(),
    contacts: [],
    people: [],
    payLabel: "137,28",
    vacancyUrl: "https://www.freelaservicos.com.br/freelancer/vagas/vac-1",
    ...over,
  };
}

export function supportCaseList(
  over: Partial<SupportCaseList> = {},
): SupportCaseList {
  return {
    items: [supportCaseItem()],
    counts: { open: 1, mine: 0, closedToday: 0 },
    supportHours: {
      open: true,
      label: "seg a sáb, 8h às 18h",
      nextOpeningAt: null,
      nextOpeningLabel: null,
    },
    cutoffLabel: "16h30",
    firstNewsMinutes: 30,
    ...over,
  };
}

/**
 * Item 4 (01/12): o bloco do "Não chegou" a conferir (contrato da API `2836cff7`). Padrão: Ana
 * Souza, "Não chegou" às 18h20 de sáb 07/11 pelo WhatsApp, ainda a escolhida, serviço agendado,
 * sem falta, sobe na fila dom 08/11 18h20 (24 h).
 */
export function notArrivedReview(
  over: Partial<SupportCaseNotArrivedReview> = {},
): SupportCaseNotArrivedReview {
  return {
    checkId: "chk-1",
    jobId: "job-1",
    state: "PENDING",
    canDecide: true,
    closedBy: null,
    reportedAt: brt("2026-11-07T18:20:00").toISOString(),
    reportedVia: "WHATSAPP",
    afterAutoStart: false,
    freelancer: {
      candidacyId: "cand-1",
      name: "Ana Souza",
      phone: "5511977776666",
      stillChosen: true,
    },
    job: { status: "SCHEDULED", startedAt: null },
    decidedAt: null,
    decidedBy: null,
    note: null,
    noShowAppliedAt: null,
    escalatedAt: null,
    escalationDueAt: brt("2026-11-08T18:20:00").toISOString(),
    escalationHours: 24,
    infraction: null,
    ...over,
  };
}

/** Um caso `NOT_ARRIVED_REVIEW` aberto (a empresa não é avisada: `newsDueAt` nulo). */
export function notArrivedCaseItem(
  over: Partial<SupportCaseItem> = {},
): SupportCaseItem {
  return supportCaseItem({
    id: "case-na",
    vacancyId: "vac-na",
    reason: "NOT_ARRIVED_REVIEW",
    openedAt: brt("2026-11-07T18:20:30").toISOString(),
    notifiedAt: brt("2026-11-07T18:21:00").toISOString(),
    newsDueAt: null,
    notArrivedReview: notArrivedReview(),
    ...over,
  });
}

/**
 * 17/12: o caso da confirmação do dia sem resposta (contrato da API `6158d50e`). Padrão: Ana Souza,
 * prazo sáb 07/11 15h, ainda a escolhida, sem resposta.
 */
export function prestartNoReplyCaseItem(
  over: Partial<SupportCaseItem> = {},
  data: Partial<NonNullable<SupportCaseItem["prestartNoReply"]>> = {},
): SupportCaseItem {
  return supportCaseItem({
    id: "case-pc",
    vacancyId: "vac-pc",
    reason: "PRESTART_NO_REPLY",
    prestartNoReply: {
      freelancer: {
        candidacyId: "cand-ana",
        name: "Ana Souza",
        phone: "5511977776666",
        stillChosen: true,
      },
      deadlineAt: brt("2026-11-07T15:00:00").toISOString(),
      checkStatus: "NO_RESPONSE",
      answeredAt: null,
      ...data,
    },
    ...over,
  });
}
