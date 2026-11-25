import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const auth = vi.hoisted(() => ({ jobs: true }));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ hasPermission: (p: string) => p === "JOBS" && auth.jobs }),
}));
vi.mock("@/modules/admin/infrastructure/rotation-api", () => ({ getRotationReport: vi.fn() }));

import { getRotationReport } from "@/modules/admin/infrastructure/rotation-api";
import { ProviderRotationSection } from "../_components/rotation-section";

const report = (statuses: Array<"LIMIT" | "OVER" | "WARN" | null>) => ({
  mode: "ENFORCE",
  window: "LONG",
  params: null,
  page: 1,
  total: statuses.length,
  summary: null,
  byEmployer: [],
  items: statuses.map((status) => ({ status })),
});

function renderIt(id: string | null = "pg-1") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ProviderRotationSection providerGlobalId={id} />
    </QueryClientProvider>,
  );
}

describe("ProviderRotationSection (A6)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.jobs = true;
  });

  it("mostra 'no limite com 1 empresa · perto com 1 empresa' e o atalho filtrado pela pessoa", async () => {
    vi.mocked(getRotationReport).mockResolvedValue(report(["LIMIT", "WARN"]) as never);
    renderIt();
    expect(await screen.findByText("Limite de turnos: no limite com 1 empresa · perto com 1 empresa")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver no rodízio" })).toHaveAttribute("href", "/rodizio?providerGlobalId=pg-1");
    expect(getRotationReport).toHaveBeenCalledWith(expect.objectContaining({ providerGlobalId: "pg-1" }));
  });

  it("nada a dizer (ninguém perto): a ficha fica como era", async () => {
    vi.mocked(getRotationReport).mockResolvedValue(report([null]) as never);
    renderIt();
    await waitFor(() => expect(getRotationReport).toHaveBeenCalled());
    expect(screen.queryByTestId("provider-rotation")).not.toBeInTheDocument();
  });

  it("sem permissão de Vagas ou sem id global: nem consulta", () => {
    auth.jobs = false;
    renderIt();
    expect(getRotationReport).not.toHaveBeenCalled();
    expect(screen.queryByTestId("provider-rotation")).not.toBeInTheDocument();
    auth.jobs = true;
    renderIt(null);
    expect(getRotationReport).not.toHaveBeenCalled();
  });

  it("chave desligada (404) ou erro: não aparece nada e nada quebra", async () => {
    vi.mocked(getRotationReport).mockRejectedValue(
      new AxiosError("x", "ERR", undefined, undefined, {
        status: 404,
        statusText: "",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { error: { code: "FEATURE_DISABLED", message: "x" } },
      }),
    );
    renderIt();
    await waitFor(() => expect(getRotationReport).toHaveBeenCalled());
    expect(screen.queryByTestId("provider-rotation")).not.toBeInTheDocument();
  });
});
