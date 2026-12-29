import type { CaseCounts, CaseListItem, CaseListPage } from "../infrastructure/cases-api";

/** Dados inventados para os testes da Central. */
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
