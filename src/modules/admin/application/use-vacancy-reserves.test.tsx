import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../infrastructure/admin-api", () => ({
  adminOpenReserveCall: vi.fn().mockRejectedValue(new Error("422")),
  adminCancelReserveCall: vi.fn(),
  adminReinstateReserve: vi.fn(),
  adminReplaceReserves: vi.fn(),
  getVacancyReserves: vi.fn(),
}));

import { useOpenReserveCall } from "./use-vacancy-reserves";

describe("useOpenReserveCall (F2: pedido de OK aberto no 422)", () => {
  it("mesmo com erro, invalida a lista de pedidos de OK da vaga (e só dela)", async () => {
    const client = new QueryClient();
    const spy = vi.spyOn(client, "invalidateQueries");
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    const { result } = renderHook(() => useOpenReserveCall("vac-1"), { wrapper });
    result.current.mutate({ reason: "NO_SHOW" as never, idempotencyKey: "k" });
    await waitFor(() => expect(result.current.isError).toBe(true));
    const keys = spy.mock.calls.map((c) => c[0]?.queryKey);
    expect(keys).toContainEqual(["admin", "reserve-approvals", "vac-1"]);
    expect(keys).toContainEqual(["admin", "vacancy-reserves", "vac-1"]);
  });
});
