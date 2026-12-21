import type {
  RecentVacancy,
  SupportRequestDetail,
  SupportRequestItem,
  SupportRequestList,
  SupportRequestMessage,
  SupportRequester,
} from "../infrastructure/support-requests-api";

/** Dados de teste das solicitações de suporte. Brasília = UTC−3; 21/12/2026 é segunda. */
export const brt = (iso: string) => new Date(`${iso}-03:00`);

export function supportRequestItem(over: Partial<SupportRequestItem> = {}): SupportRequestItem {
  return {
    id: "req-1",
    subject: "Não recebi o pagamento",
    status: "OPEN",
    requesterRole: "PROVIDER",
    requesterUserId: "user-1",
    requesterName: "Ana Souza",
    messageCount: 1,
    waitingSince: brt("2026-12-21T09:00:00").toISOString(),
    lastMessageAt: brt("2026-12-21T09:00:00").toISOString(),
    lastMessagePreview: "Trabalhei no sábado e o valor ainda não caiu.",
    lastMessageSenderKind: "REQUESTER",
    assignedAdminId: null,
    assignedAdminName: null,
    assignedAt: null,
    closedAt: null,
    closedByAdminId: null,
    closedByAdminName: null,
    closedBy: null,
    autoCloseAt: null,
    createdAt: brt("2026-12-21T09:00:00").toISOString(),
    ...over,
  };
}

export function supportRequestList(over: Partial<SupportRequestList> = {}): SupportRequestList {
  return {
    items: [supportRequestItem()],
    counts: { open: 1, answered: 0, closed: 0 },
    ...over,
  };
}

export function supportRequestMessage(
  over: Partial<SupportRequestMessage> = {},
): SupportRequestMessage {
  return {
    id: "msg-1",
    senderKind: "REQUESTER",
    senderName: null,
    senderAdminId: null,
    content: "Trabalhei no sábado e o valor ainda não caiu.",
    createdAt: brt("2026-12-21T09:00:00").toISOString(),
    ...over,
  };
}

export function supportRequester(over: Partial<SupportRequester> = {}): SupportRequester {
  return {
    userId: "user-1",
    name: "Ana Souza",
    phone: "+5511988887777",
    email: "ana@exemplo.com",
    city: "Campinas",
    state: "SP",
    accountStatus: "ACTIVE",
    isActive: true,
    registeredAt: brt("2026-03-12T10:00:00").toISOString(),
    ...over,
  };
}

/** Um pedido já respondido: a mensagem da pessoa e a resposta da Bruna. */
export function supportRequestDetail(
  over: Partial<SupportRequestDetail> = {},
): SupportRequestDetail {
  return {
    request: supportRequestItem({
      status: "ANSWERED",
      messageCount: 2,
      waitingSince: null,
      lastMessageAt: brt("2026-12-21T09:20:00").toISOString(),
      lastMessagePreview: "Oi, Ana! Vou conferir e já te falo.",
      lastMessageSenderKind: "SUPPORT",
      assignedAdminId: "adm-1",
      assignedAdminName: "Bruna Lima",
      assignedAt: brt("2026-12-21T09:20:00").toISOString(),
    }),
    messages: [
      supportRequestMessage(),
      supportRequestMessage({
        id: "msg-2",
        senderKind: "SUPPORT",
        senderName: "Bruna Lima",
        senderAdminId: "adm-1",
        content: "Oi, Ana! Vou conferir e já te falo.",
        createdAt: brt("2026-12-21T09:20:00").toISOString(),
      }),
    ],
    requester: supportRequester(),
    ...over,
  };
}

/** O mesmo pedido antes da resposta: só a mensagem da pessoa, aguardando o suporte. */
export function openSupportRequestDetail(
  over: Partial<SupportRequestDetail> = {},
): SupportRequestDetail {
  return {
    request: supportRequestItem(),
    messages: [supportRequestMessage()],
    requester: supportRequester(),
    ...over,
  };
}

export function recentVacancy(over: Partial<RecentVacancy> = {}): RecentVacancy {
  return {
    candidacyId: "cand-1",
    vacancyId: "vac-1",
    title: "Garçom",
    serviceType: "garcom",
    companyName: "Bar do Zé",
    date: "2026-12-19T00:00:00.000Z",
    // Hora de parede da cidade da vaga, gravada em -03:00 (ADR-042).
    startTime: brt("2026-12-19T18:00:00").toISOString(),
    endTime: brt("2026-12-19T23:00:00").toISOString(),
    tzShiftMinutes: 0,
    candidacyStatus: "ACCEPTED",
    jobStatus: "COMPLETED",
    vacancyStatus: "CLOSED",
    ...over,
  };
}
