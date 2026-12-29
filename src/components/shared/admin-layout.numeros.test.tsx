import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({ getPendingCounts: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/pending-counts-api", () => api);
vi.mock("next/navigation", () => ({ usePathname: () => "/dashboard" }));
vi.mock("@/modules/admin/application/use-map-enabled", () => ({
  useMapEnabled: () => ({ enabled: false, isLoading: false }),
}));
vi.mock("@/modules/admin/application/use-address-review", () => ({
  useAddressReviewEnabled: () => ({ enabled: false, isLoading: false }),
}));
vi.mock("@/modules/admin/application/use-support-requests", () => ({
  useSupportRequestsEnabled: () => ({ enabled: true, isLoading: false }),
}));
vi.mock("@/modules/admin/application/use-new-vacancy-chime", () => ({
  useNewVacancyChime: () => ({ ativo: false, alternar: () => {}, bloqueado: false }),
}));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({
    user: { id: "adm-1", name: "Bruna", email: "bruna@freela.test" },
    logout: () => {},
    isSuperAdmin: true,
    hasPermission: () => true,
  }),
}));

import { AdminLayout } from "./admin-layout";

const counts = (over: Record<string, unknown> = {}) => ({
  supportQueue: { count: 22, label: "22 casos abertos. Fonte: Fila do suporte." },
  attendance: null,
  occurrences: { count: 0, label: "0 faltas. Fonte: Ocorrências." },
  suspensions: { count: 1, label: "1 suspensão espera conversa. Fonte: Suspensões." },
  companyContests: null,
  supportRequests: { count: 6, label: "6 solicitações sem resposta. Fonte: Solicitações." },
  finance: {
    count: 25,
    withdrawals: 10,
    refusedNotes: 15,
    label: "10 saques com falha e 15 notas recusadas. Fonte: Financeiro.",
  },
  ...over,
});

function renderLayout() {
  const qc = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } });
  return render(
    <QueryClientProvider client={qc}>
      <AdminLayout>
        <div />
      </AdminLayout>
    </QueryClientProvider>,
  );
}

const item = (href: string) =>
  document.querySelector(`nav a[href="${href}"]`) as HTMLAnchorElement;

describe("menu do painel: números das pendências (fatia 1c)", () => {
  beforeEach(() => {
    api.getPendingCounts.mockReset();
  });

  it("cada item mostra o seu número, com a frase para o leitor de tela e um pedido só", async () => {
    api.getPendingCounts.mockResolvedValue(counts());
    renderLayout();

    await waitFor(() => expect(item("/fila-do-suporte")).toHaveTextContent("22"));
    expect(item("/fila-do-suporte")).toHaveAccessibleName(
      /^Fila do suporte ?, 22 pendências\. 22 casos abertos\. Fonte: Fila do suporte\.$/,
    );
    expect(item("/fila-do-suporte").querySelector("[title]")).toHaveAttribute(
      "title",
      "22 casos abertos. Fonte: Fila do suporte.",
    );
    expect(item("/suspensoes")).toHaveAccessibleName(/, 1 pendência\./);
    expect(item("/fila-do-suporte/solicitacoes")).toHaveTextContent("6");
    // Financeiro: a soma, com a conta na frase.
    expect(item("/financeiro")).toHaveAccessibleName(
      /^Financeiro ?, 25 pendências\. 10 saques com falha e 15 notas recusadas\. Fonte: Financeiro\.$/,
    );
    expect(api.getPendingCounts).toHaveBeenCalledTimes(1);
  });

  it("null e zero não mostram número", async () => {
    api.getPendingCounts.mockResolvedValue(counts());
    renderLayout();

    await waitFor(() => expect(item("/fila-do-suporte")).toHaveTextContent("22"));
    expect(item("/verificacao-servicos").textContent).toBe("Verificação de serviços");
    expect(item("/ocorrencias").textContent).toBe("Ocorrências");
    expect(item("/contestacoes").textContent).toBe("Contestações");
    expect(item("/jobs").textContent).toBe("Vagas Empresa");
  });

  it.each([
    ["erro", 500],
    ["API antiga (404)", 404],
  ])("%s: nenhum número, e nunca 0", async (_nome, status) => {
    api.getPendingCounts.mockRejectedValue(
      new AxiosError("x", "ERR", undefined, undefined, {
        status,
        statusText: "",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: {},
      }),
    );
    renderLayout();

    await waitFor(() => expect(api.getPendingCounts).toHaveBeenCalled());
    expect(item("/fila-do-suporte").textContent).toBe("Fila do suporte");
    expect(item("/financeiro").textContent).toBe("Financeiro");
  });

  it("o sino morto saiu e o som de vaga nova continua no topo", () => {
    api.getPendingCounts.mockResolvedValue(counts());
    renderLayout();

    expect(screen.getByRole("button", { name: "Alerta sonoro de vaga nova" })).toBeInTheDocument();
    expect(document.querySelector("header .lucide-bell")).toBeNull();
  });
});
