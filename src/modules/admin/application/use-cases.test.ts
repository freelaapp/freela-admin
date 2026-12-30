import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ getCaseCounts: vi.fn() }));
vi.mock("../infrastructure/cases-api", () => api);

import type { CaseListPage, CaseTopic } from "../infrastructure/cases-api";
import { DEFAULT_CASE_FILTERS } from "./cases-presentation";
import { caseCounts, caseDetail, caseItem, casePage } from "./cases.test-fixtures";
import { CASE_LIST_KEY, showSavedCase, useCaseListCounts } from "./use-cases";

const SINCE = "2026-12-29T17:05:00.000Z";

describe("useCaseListCounts", () => {
  beforeEach(() => void api.getCaseCounts.mockReset().mockResolvedValue(caseCounts()));
  afterEach(cleanup);

  it("trocar a pergunta lê os números de novo, com ela no pedido", async () => {
    const client = new QueryClient();
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client }, children);
    const { rerender } = renderHook(
      ({ topic }: { topic: "FAULT" | "TALK" }) => useCaseListCounts(SINCE, "PENALTY", true, topic),
      { wrapper, initialProps: { topic: "FAULT" } },
    );
    rerender({ topic: "TALK" });
    await waitFor(() => expect(api.getCaseCounts).toHaveBeenCalledTimes(2));
    expect(api.getCaseCounts.mock.calls.map(([query]) => query)).toEqual([
      { since: SINCE, group: "PENALTY", topic: "FAULT" },
      { since: SINCE, group: "PENALTY", topic: "TALK" },
    ]);
  });
});

describe("showSavedCase", () => {
  const KEY = [
    ...CASE_LIST_KEY,
    { ...DEFAULT_CASE_FILTERS, group: "PENALTY", topic: "DISAGREES" },
  ] as const;

  /** Sete casos em "O freelancer discorda"; o caso-3 volta da gravação com outra pergunta. */
  async function save(topic: CaseTopic | null) {
    const client = new QueryClient();
    const items = [1, 2, 3, 4, 5, 6, 7].map((n) =>
      caseItem({ id: `caso-${n}`, stage: "PENALTY", topic: "DISAGREES" }),
    );
    client.setQueryData(KEY, { pages: [casePage(items)], pageParams: [null] });
    await showSavedCase(
      client,
      "caso-3",
      caseDetail({ case: { id: "caso-3", version: 2, stage: "PENALTY", topic } }),
    );
    const [page] = client.getQueryData<{ pages: CaseListPage[] }>(KEY)!.pages;
    return { ids: page.items.map((i) => i.id), total: page.meta.total };
  }

  it.each([
    ["Suspenso, falta conversar", "TALK" as const],
    ["nenhuma: decisão para conferir", null],
  ])("continua para resolver, mas a pergunta agora é outra (%s): sai da lista", async (_n, topic) => {
    expect(await save(topic)).toEqual({
      ids: ["caso-1", "caso-2", "caso-4", "caso-5", "caso-6", "caso-7"],
      total: 6,
    });
  });

  it("a mesma pergunta: fica", async () => {
    expect(await save("DISAGREES")).toMatchObject({ total: 7 });
  });
});
