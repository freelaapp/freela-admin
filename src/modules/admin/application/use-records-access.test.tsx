import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ isSuperAdmin: false, permissions: [] as string[] }));
const catalog = vi.hoisted(() => ({ get: vi.fn() }));

vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ isSuperAdmin: auth.isSuperAdmin, permissions: auth.permissions }),
}));
vi.mock("@/modules/admin/infrastructure/panel-users-api", () => ({
  getPanelUserPermissions: catalog.get,
}));

import { useRecordsAccess } from "./use-records-access";

function wrapper({ children }: { children: ReactNode }) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
}

describe("useRecordsAccess (A3, Q29)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.isSuperAdmin = false;
    auth.permissions = [];
  });

  it("admin sem RECORDS: false, sem ler o catálogo", () => {
    auth.permissions = ["FREELANCERS", "COMPANIES"];
    const { result } = renderHook(() => useRecordsAccess(), { wrapper });
    expect(result.current).toBe(false);
    expect(catalog.get).not.toHaveBeenCalled();
  });

  it("admin com RECORDS na sessão (chave ligada): true", () => {
    auth.permissions = ["FREELANCERS", "RECORDS"];
    const { result } = renderHook(() => useRecordsAccess(), { wrapper });
    expect(result.current).toBe(true);
  });

  it("super-admin com a chave desligada (catálogo sem RECORDS): false", async () => {
    auth.isSuperAdmin = true;
    catalog.get.mockResolvedValue([{ key: "FREELANCERS", label: "Freelancers" }]);
    const { result } = renderHook(() => useRecordsAccess(), { wrapper });
    await waitFor(() => expect(catalog.get).toHaveBeenCalled());
    expect(result.current).toBe(false);
  });

  it("super-admin com a chave ligada (catálogo com RECORDS): true", async () => {
    auth.isSuperAdmin = true;
    catalog.get.mockResolvedValue([{ key: "RECORDS", label: "Registros de prova" }]);
    const { result } = renderHook(() => useRecordsAccess(), { wrapper });
    await waitFor(() => expect(result.current).toBe(true));
  });

  it("catálogo com erro: false", async () => {
    auth.isSuperAdmin = true;
    catalog.get.mockRejectedValue(new Error("rede"));
    const { result } = renderHook(() => useRecordsAccess(), { wrapper });
    await waitFor(() => expect(catalog.get).toHaveBeenCalled());
    expect(result.current).toBe(false);
  });
});
