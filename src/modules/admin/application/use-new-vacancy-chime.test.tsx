import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ bell: vi.fn(), toast: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: h.toast } }));
vi.mock("@/modules/admin/infrastructure/admin-lists-api", () => ({ getOpenVacanciesBell: h.bell }));

import { useNewVacancyChime } from "./use-new-vacancy-chime";

const row = (id: string, company: string | null, title: string) => ({ id, company, title });

describe("sino de vaga nova", () => {
  beforeEach(() => vi.clearAllMocks());
  afterEach(cleanup);

  it("a primeira carga não avisa; a vaga nova avisa com a empresa, ou o título", async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    h.bell.mockResolvedValue({ data: [row("v1", "Bar A", "Garçom")], truncated: false });
    renderHook(() => useNewVacancyChime(), {
      wrapper: ({ children }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>,
    });
    await waitFor(() => expect(h.bell).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(qc.isFetching()).toBe(0));
    expect(h.toast).not.toHaveBeenCalled();

    h.bell.mockResolvedValue({
      data: [row("v1", "Bar A", "Garçom"), row("v2", "Bar B", "Cumim"), row("v3", null, "Barman")],
      truncated: false,
    });
    await act(() => qc.refetchQueries());
    await waitFor(() => expect(h.toast).toHaveBeenCalled());
    expect(h.toast).toHaveBeenCalledWith("2 novas vagas abertas", expect.objectContaining({ description: "Bar B, Barman" }));
  });
});
