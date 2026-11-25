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

const report = (statuses: Array<"LIMIT" | "OVER" | "WARN" | null>, key?: string) => ({
  mode: "ENFORCE",
  window: "LONG",
  params: null,
  page: 1,
  total: statuses.length,
  summary: null,
  byEmployer: [],
  items: statuses.map((status, n) => ({
    status,
    ...(key ? { providerGlobalId: "pg-1", employerGroup: { key: `${key}${n}` } } : {}),
  })),
});

/** O relatório responde por janela: `long` e `short` são as listas de cada uma. */
function byWindow(long: ReturnType<typeof report>, short: ReturnType<typeof report>) {
  vi.mocked(getRotationReport).mockImplementation((async (f: { window?: string }) =>
    f.window === "SHORT" ? short : long) as never);
}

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
    byWindow(report(["LIMIT", "WARN"], "k"), report([null, null], "k"));
    renderIt();
    expect(await screen.findByText("Limite de turnos: no limite com 1 empresa · perto com 1 empresa")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver no rodízio" })).toHaveAttribute("href", "/rodizio?providerGlobalId=pg-1");
    expect(getRotationReport).toHaveBeenCalledWith(expect.objectContaining({ providerGlobalId: "pg-1" }));
  });

  it("barrado SÓ pela janela curta (2 em 7 dias): aparece na ficha e o atalho abre a janela de 7 dias", async () => {
    byWindow(report([null], "k"), report(["LIMIT"], "k"));
    renderIt();
    expect(await screen.findByText("Limite de turnos: no limite com 1 empresa · perto com 0 empresas")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver no rodízio" })).toHaveAttribute(
      "href",
      "/rodizio?providerGlobalId=pg-1&window=SHORT",
    );
    expect(getRotationReport).toHaveBeenCalledWith(expect.objectContaining({ window: "SHORT" }));
    expect(getRotationReport).toHaveBeenCalledWith(expect.objectContaining({ window: "LONG" }));
  });

  it("a mesma empresa nas duas janelas conta uma vez, pela pior situação", async () => {
    byWindow(report(["WARN"], "k"), report(["LIMIT"], "k"));
    renderIt();
    expect(await screen.findByText("Limite de turnos: no limite com 1 empresa · perto com 0 empresas")).toBeInTheDocument();
  });

  it("nada a dizer (ninguém perto): a ficha fica como era", async () => {
    byWindow(report([null], "k"), report([null], "k"));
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
