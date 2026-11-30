import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAnyAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/infrastructure/inactive-accounts-api", () => ({
  listInactiveAccounts: vi.fn(),
}));

import * as api from "@/modules/admin/infrastructure/inactive-accounts-api";
import ContasParadasPage from "../page";

const ROW = {
  userId: "u1",
  status: "REPORTED",
  lastActivityAt: "2025-09-10T12:00:00.000Z",
  inactiveMonths: 14,
  hasEmail: true,
  blockedReason: null,
  blockedLabel: null,
  firstFlaggedAt: "2026-11-29T06:30:00.000Z",
  notifiedAt: null,
  anonymizeAfter: null,
  anonymizedAt: null,
  name: "Ana Souza",
  email: "ana@exemplo.com",
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ContasParadasPage />
    </QueryClientProvider>,
  );
}

describe("Contas paradas (B6, D3)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("modo OFF: diz que a rotina está desligada e não lista nada", async () => {
    vi.mocked(api.listInactiveAccounts).mockResolvedValue({ mode: "OFF", items: [] });
    renderPage();
    expect(await screen.findByTestId("inactive-mode")).toHaveTextContent("desligada");
    expect(screen.queryByText("Nenhuma conta na lista.")).toBeNull();
  });

  it("modo REPORT: lista quem, por quê (com a conta dos meses) e a última atividade; sem botão de aplicar", async () => {
    vi.mocked(api.listInactiveAccounts).mockResolvedValue({ mode: "REPORT", items: [ROW] });
    renderPage();
    expect(await screen.findByText("Ana Souza")).toBeInTheDocument();
    expect(screen.getByTestId("inactive-mode")).toHaveTextContent("Nenhuma conta é alterada");
    expect(screen.getByText(/Sem nenhum uso há 14 meses \(último sinal em 10\/09\/2025\)/)).toBeInTheDocument();
    expect(screen.getByText(/Última atividade: 10\/09\/2025/)).toBeInTheDocument();
    expect(screen.getByTestId("inactive-count")).toHaveTextContent('1 conta em "Na lista".');
    expect(screen.queryByRole("button", { name: /aplicar|anonimizar agora|rodar/i })).toBeNull();
  });

  it("conta barrada mostra o motivo da pendência", async () => {
    vi.mocked(api.listInactiveAccounts).mockResolvedValue({
      mode: "REPORT",
      items: [{ ...ROW, status: "BLOCKED", blockedReason: "ACTIVE_SUBSCRIPTION", blockedLabel: "Tem plano pago em vigor" }],
    });
    renderPage();
    expect(await screen.findByText(/Não entra na anonimização agora: tem plano pago em vigor\./)).toBeInTheDocument();
  });
});
