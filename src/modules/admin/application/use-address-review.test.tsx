import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/modules/admin/infrastructure/address-review-api", () => ({
  getAddressReviewEnabled: vi.fn(),
  getLocationIssues: vi.fn(),
  pinContractorLocation: vi.fn().mockResolvedValue({ contractorId: "c1" }),
}));
vi.mock("../infrastructure/admin-api", () => ({
  getAdminContractors: vi.fn(),
  updateAdminContractor: vi.fn().mockResolvedValue({ data: { id: "c1" }, location: null }),
}));

import { getAddressReviewEnabled } from "@/modules/admin/infrastructure/address-review-api";
import { useAddressReviewEnabled, usePinContractorLocation } from "./use-address-review";
import { useAdminUpdateContractor } from "./use-admin-contractors";

function setup() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const spy = vi.spyOn(qc, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
  return { qc, spy, wrapper };
}

const keysOf = (spy: { mock: { calls: unknown[][] } }) =>
  spy.mock.calls.map((c) => (c[0] as { queryKey: unknown[] }).queryKey);

describe("Endereços a conferir: o que recarrega depois de gravar", () => {
  it("fixar no mapa recarrega a lista de endereços e a de Empresas", async () => {
    const { spy, wrapper } = setup();
    const { result } = renderHook(() => usePinContractorLocation(), { wrapper });
    await result.current.mutateAsync({ contractorId: "c1", body: { latitude: -23, longitude: -46, reason: "Liguei" } });
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    expect(keysOf(spy)).toEqual([
      ["admin", "location-issues", "list"],
      ["admin", "contractors"],
    ]);
  });

  it("salvar no Editar Empresa recarrega Empresas e Endereços a conferir", async () => {
    const { spy, wrapper } = setup();
    const { result } = renderHook(() => useAdminUpdateContractor(), { wrapper });
    await result.current.mutateAsync({ id: "c1", payload: { number: "10" } });
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));
    expect(keysOf(spy)).toEqual([
      ["admin", "contractors"],
      ["admin", "location-issues"],
    ]);
  });

  it("status: erro da API = desligado; sem a área Empresas não pergunta", async () => {
    vi.mocked(getAddressReviewEnabled).mockRejectedValueOnce(new Error("rede"));
    const { wrapper } = setup();
    const on = renderHook(() => useAddressReviewEnabled(true), { wrapper });
    await waitFor(() => expect(on.result.current.isLoading).toBe(false));
    expect(on.result.current.enabled).toBe(false);

    vi.mocked(getAddressReviewEnabled).mockClear();
    const off = renderHook(() => useAddressReviewEnabled(false), { wrapper: setup().wrapper });
    expect(off.result.current).toEqual({ enabled: false, isLoading: false });
    expect(getAddressReviewEnabled).not.toHaveBeenCalled();
  });
});
