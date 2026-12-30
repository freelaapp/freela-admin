import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { createElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ getCaseCounts: vi.fn() }));
vi.mock("../infrastructure/cases-api", () => api);

import { caseCounts } from "./cases.test-fixtures";
import { useCaseListCounts } from "./use-cases";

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
