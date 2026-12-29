import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
  inactiveMonths: 12,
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
  beforeEach(() => {
    vi.clearAllMocks();
    // "hoje" fixo: os meses parados são a conta do último sinal até hoje (achado 6)
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-29T12:00:00Z"));
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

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
    // a API manda inactiveMonths = 12 (o parâmetro); a tela conta os meses reais (14) e cita a regra
    expect(
      screen.getByText(/Sem nenhum uso há 14 meses \(último sinal em 10\/09\/2025\)\. A regra anonimiza a partir de 12 meses\./),
    ).toBeInTheDocument();
    expect(screen.getByText(/Última atividade: 10\/09\/2025/)).toBeInTheDocument();
    expect(screen.getByTestId("inactive-count")).toHaveTextContent('1 conta em "Na lista".');
    expect(screen.queryByRole("button", { name: /aplicar|anonimizar agora|rodar/i })).toBeNull();
  });

  it("APPLY recusado (sem a guarda dos registros): a tela avisa e o total real aparece quando a lista é cortada", async () => {
    const items = Array.from({ length: 500 }, (_, i) => ({ ...ROW, userId: `u${i}`, name: `Pessoa ${i}` }));
    vi.mocked(api.listInactiveAccounts).mockResolvedValue({
      mode: "REPORT",
      applyRefused: "HIRING_RECORDS_OFF",
      totals: { REPORTED: 1200, BLOCKED: 40 },
      items,
    });
    renderPage();
    expect(await screen.findByTestId("inactive-apply-refused")).toHaveTextContent("HIRING_RECORDS_ENABLED");
    expect(screen.getByText("A lista mostra 500 de 1200 contas (as de uso mais antigo primeiro).")).toBeInTheDocument();
  });

  it("conta barrada mostra o motivo da pendência", async () => {
    vi.mocked(api.listInactiveAccounts).mockResolvedValue({
      mode: "REPORT",
      items: [{ ...ROW, status: "BLOCKED", blockedReason: "ACTIVE_SUBSCRIPTION", blockedLabel: "Tem plano pago em vigor" }],
    });
    renderPage();
    expect(await screen.findByText(/Não entra na anonimização agora: tem plano pago em vigor\./)).toBeInTheDocument();
  });

  const pageOf = (ids: string[], nextCursor: string | null, total: number | null) => ({
    mode: "REPORT" as const,
    totals: { REPORTED: 3 },
    items: ids.map((userId) => ({ ...ROW, userId, name: `Pessoa ${userId}` })),
    page: { limit: 50, nextCursor },
    total: total === null ? null : { value: total, approx: false },
  });

  it("em páginas: Mostrando X de Y, Carregar mais sem repetir e sem aviso de corte", async () => {
    vi.mocked(api.listInactiveAccounts)
      .mockResolvedValueOnce(pageOf(["a", "b"], "c2", 3))
      .mockResolvedValueOnce(pageOf(["b", "c"], null, null));
    renderPage();
    expect(await screen.findByText("Mostrando 2 de 3 contas")).toBeInTheDocument();
    expect(screen.getByTestId("inactive-count")).toHaveTextContent('3 contas em "Na lista".');

    fireEvent.click(screen.getByRole("button", { name: "Carregar mais" }));
    expect(await screen.findByText("Mostrando todas as 3 contas")).toBeInTheDocument();
    expect(screen.getAllByText("Pessoa b")).toHaveLength(1);
    expect(api.listInactiveAccounts).toHaveBeenLastCalledWith("open", "c2");
    // o total da primeira página continua valendo
    expect(screen.getByTestId("inactive-count")).toHaveTextContent('3 contas em "Na lista".');
    expect(screen.queryByText(/veio cortada|A lista mostra/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Carregar mais" })).not.toBeInTheDocument();
  });

  it("Carregar mais que falha mantém as linhas e tenta de novo", async () => {
    vi.mocked(api.listInactiveAccounts)
      .mockResolvedValueOnce(pageOf(["a"], "c2", 2))
      .mockRejectedValueOnce(new Error("rede"))
      .mockRejectedValueOnce(new Error("rede"))
      .mockResolvedValueOnce(pageOf(["b"], null, null));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Carregar mais" }));
    expect(
      await screen.findByText(/Não conseguimos carregar mais/, undefined, { timeout: 4000 }),
    ).toBeInTheDocument();
    expect(screen.getByText("Pessoa a")).toBeInTheDocument();
    expect(screen.queryByText(/Não foi possível carregar a lista/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    expect(await screen.findByText("Pessoa b")).toBeInTheDocument();
  });

  it("trocar a aba volta à primeira página", async () => {
    vi.mocked(api.listInactiveAccounts).mockResolvedValue(pageOf(["a"], null, 1));
    renderPage();
    await screen.findByText("Pessoa a");
    fireEvent.click(screen.getByRole("tab", { name: "Barradas" }));
    await waitFor(() => expect(api.listInactiveAccounts).toHaveBeenLastCalledWith("blocked", undefined));
  });
});
