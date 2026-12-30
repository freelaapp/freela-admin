import type {
  CaseCounts,
  CaseDetail,
  CaseListItem,
  CaseListPage,
} from "../infrastructure/cases-api";

/** Dados inventados para os testes da Central. Sem pedir, os campos novos vêm nulos: a API de antes. */
export function caseItem(over: Partial<CaseListItem> = {}): CaseListItem {
  return {
    id: "caso-1",
    version: 1,
    kind: "SHIFT",
    stage: "PRESENCE",
    tab: "TO_DO",
    band: "NO_DUE",
    title: "Faltou ou não? Garçom, 28/12, 18h",
    reason: "O freelancer não respondeu",
    topic: null,
    nextAction: null,
    also: null,
    waited: null,
    request: null,
    isLegacy: false,
    person: { providerGlobalId: "p-1", name: "Freelancer Exemplo" },
    company: { contractorUserId: "emp-1", name: "Bar Exemplo" },
    vacancy: null,
    due: null,
    waiting: null,
    owner: null,
    openedAt: "2026-12-29T12:00:00.000Z",
    reopenCount: 0,
    closed: null,
    ...over,
  };
}

/** Os números por assunto da API nova, batendo com os de `caseCounts`: `caseCounts(CASE_SUBJECT_NUMBERS)`. */
export const CASE_SUBJECT_NUMBERS = {
  byTopic: {
    ATTENDANCE: 3,
    COMPANY_COMPLAINT: 1,
    OLD_SERVICE: 0,
    DISAGREES: 2,
    FAULT: 1,
    TALK: 4,
    WITHDRAWAL: 2,
    NOTE: 0,
    REFUND: 0,
  },
  lateByGroup: { STAFFING: 1, PRESENCE: 2, PENALTY: 1, MONEY: 0, CONVERSATION: 0 },
  waitingByGroup: { STAFFING: 0, PRESENCE: 2, PENALTY: 0, MONEY: 0, CONVERSATION: 0 },
  watchingByGroup: { STAFFING: 0, PRESENCE: 0, PENALTY: 0, MONEY: 2, CONVERSATION: 0 },
  legacyByGroup: { STAFFING: 0, PRESENCE: 0, PENALTY: 50, MONEY: 7, CONVERSATION: 0 },
  visibleGroups: ["STAFFING", "PRESENCE", "PENALTY", "MONEY", "CONVERSATION"],
} satisfies Partial<CaseCounts>;

export function caseCounts(over: Partial<CaseCounts> = {}): CaseCounts {
  return {
    toDo: 15,
    now: 1,
    overdue: 3,
    waiting: 2,
    watching: 2,
    legacy: 57,
    mine: 3,
    unassigned: 9,
    byGroup: { STAFFING: 1, PRESENCE: 4, PENALTY: 7, MONEY: 2, CONVERSATION: 1 },
    byTopic: null,
    lateByGroup: null,
    waitingByGroup: null,
    watchingByGroup: null,
    legacyByGroup: null,
    visibleGroups: null,
    newSince: 0,
    closedTodayBySystem: 4,
    calculatedAt: "2026-12-29T17:05:00.000Z",
    howItCounts: "Casos que pedem alguém da equipe, sem os Antigos. Fonte: central de casos.",
    ...over,
  };
}

export function casePage(
  items: CaseListItem[] = [caseItem()],
  over: Partial<CaseListPage> & { total?: number; nextCursor?: string | null } = {},
): CaseListPage {
  const { total, nextCursor, ...rest } = over;
  return {
    items,
    unreadable: 0,
    meta: {
      total: total ?? items.length,
      nextCursor: nextCursor ?? null,
      limit: 50,
      readAt: "2026-12-29T17:05:00.000Z",
    },
    sources: [],
    fetchedAt: Date.now(),
    ...rest,
  };
}

export type CaseSignal = CaseDetail["stages"][number]["signals"][number];

export function caseSignal(over: Partial<CaseSignal> = {}): CaseSignal {
  return {
    id: "sig-1",
    source: "QUEUE_PRESENCE",
    sourceId: "fila-1",
    label: "A empresa disse que ele não chegou",
    openedAt: "2026-12-26T22:40:00.000Z",
    state: "OPEN",
    outcomeLabel: null,
    today: { label: "Fila do suporte", path: "/fila-do-suporte?caso=fila-1", warning: null },
    ...over,
  };
}

export type CaseChoice = CaseDetail["stages"][number]["choices"][number];

export function caseChoice(over: Partial<CaseChoice> = {}): CaseChoice {
  return {
    choice: "NO_SHOW",
    signalId: "sig-1",
    label: "Faltou",
    confirmLabel: "Confirmar falta e devolver R$ 149,15",
    enabled: true,
    disabledReason: null,
    disabledPath: null,
    needsNote: true,
    fields: [],
    suspensionOptions: [],
    amountInCents: 14915,
    effects: {
      money: "Voltam R$ 149,15 para a carteira da empresa. O freelancer não recebe.",
      penalty: "Freelancer perde 5 pontos, uma vez só.",
      notice: "A empresa e o freelancer recebem aviso no app.",
      undo: "O dinheiro não tem volta.",
    },
    ...over,
  };
}

export function caseStage(
  over: Partial<CaseDetail["stages"][number]> = {},
): CaseDetail["stages"][number] {
  return {
    stage: "PRESENCE",
    state: "OPEN",
    canDecide: true,
    blockedReason: null,
    signals: [caseSignal()],
    nextStep: null,
    choices: [],
    lastDecision: null,
    ...over,
  };
}

export function caseDetail(
  over: Partial<Omit<CaseDetail, "case">> & { case?: Partial<CaseDetail["case"]> } = {},
): CaseDetail {
  const { case: item, ...rest } = over;
  return {
    case: {
      ...caseItem(),
      contacts: {
        person: { name: "Freelancer Exemplo", phone: "11911112222" },
        company: { name: "Bar Exemplo", phone: "+5511933334444" },
      },
      ...item,
    },
    stages: [caseStage()],
    facts: [],
    timeline: [],
    timelineTruncated: false,
    links: [],
    pendingDecision: null,
    sources: [],
    ...rest,
  };
}
