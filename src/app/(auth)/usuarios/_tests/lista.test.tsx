import "@testing-library/jest-dom";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const http = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() }));

vi.mock("@/modules/shared/infrastructure/authed-client", () => ({ createAuthedClient: () => http }));
vi.mock("next/navigation", () => import("@/modules/shared/application/fake-next-navigation"));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/application/use-admin-deletion-stats", () => ({
  useAdminDeletionStats: () => ({
    data: {
      totalDeleted: 905, pendingDeletion: 30, suspendedDeletion: 10, deletedThisMonth: 4, feedbackBreakdown: [],
    },
  }),
}));
vi.mock("@/components/admin/excluir-usuario-dialog", () => ({
  ExcluirUsuarioDialog: ({ userId, displayName }: { userId: string | null; displayName: string }) =>
    userId ? <p data-testid="excluir-nome">{displayName}</p> : null,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import UsuariosPage from "../page";

const LIST = "/bars-restaurants/admin/lists/users";

const rita = {
  id: "u1",
  email: "rita@exemplo.com",
  name: "Rita Alves",
  phone: "+5511999990000",
  isActive: true,
  emailConfirmed: true,
  status: "ACTIVE",
  deletionFeedback: null,
  deletionRequestedAt: null,
  deletionScheduledAt: null,
  deletedAt: null,
  createdAt: "2026-09-01T12:00:00.000Z",
  updatedAt: "2026-09-01T12:00:00.000Z",
  referredByConsultant: null,
  referredByPartnership: null,
  signupOrigin: null,
};

const answer = (data: unknown[], total = data.length) => ({
  data: { data, page: { limit: 50, nextCursor: null }, total: { value: total, approx: false } },
});

const lastParams = () => http.get.mock.calls.filter(([url]) => url === LIST).at(-1)?.[1].params;

function renderPage() {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <UsuariosPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  // O executor roda os arquivos num processo só: tira da tela o que o anterior deixou.
  cleanup();
  window.history.replaceState(null, "", "/usuarios");
  http.get.mockReset();
  http.get.mockResolvedValue(answer([rita]));
});
afterEach(cleanup);

describe("Usuários: lista do banco", () => {
  it("lê a rota nova; a busca e os filtros ficam na tela enquanto carrega", async () => {
    http.get.mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.getByLabelText("Buscar")).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Contas" })).toBeInTheDocument();
    expect(screen.getByText("Carregando usuários…")).toBeInTheDocument();
    expect(screen.getByText("Para telefone, comece pelo DDD.")).toBeInTheDocument();
    expect(http.get).toHaveBeenCalledWith(LIST, expect.anything());
  });

  it("as abas viram o filtro de situação, com a dica do 'Todos'", async () => {
    renderPage();
    await screen.findByText("rita@exemplo.com", { selector: "td" });
    expect(lastParams()).toEqual({ limit: 50, sort: "-createdAt" });
    expect(screen.getByText("Todos: contas que existem hoje. As excluídas ficam na aba ao lado.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Excluídos (905)" }));
    await waitFor(() => expect(lastParams()).toMatchObject({ status: "DELETED" }));
    fireEvent.click(screen.getByRole("radio", { name: "Exclusão pedida (40)" }));
    await waitFor(() => expect(lastParams()).toMatchObject({ status: "PENDING" }));
    expect(window.location.search).toBe("?status=PENDING");
  });

  it("?busca= entra como busca inicial", async () => {
    window.history.replaceState(null, "", "/usuarios?busca=rita");
    renderPage();
    await screen.findByText("rita@exemplo.com", { selector: "td" });
    expect(screen.getByLabelText("Buscar")).toHaveValue("rita");
    expect(lastParams()).toMatchObject({ q: "rita" });
  });

  it("conta sem nome e sem e-mail: a exclusão fala em 'esta conta', não em um nome vazio", async () => {
    http.get.mockResolvedValue(answer([{ ...rita, name: null, email: null }]));
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Ver detalhes" }));
    fireEvent.click(screen.getByRole("button", { name: /Excluir conta/ }));
    expect(screen.getByTestId("excluir-nome")).toHaveTextContent("esta conta");
  });

  it("Ver detalhes abre a conta; conta sem e-mail aparece com travessão", async () => {
    http.get.mockResolvedValue(answer([{ ...rita, email: null }]));
    renderPage();
    const row = (await screen.findByText("Rita Alves")).closest("tr")!;
    fireEvent.click(within(row).getByRole("button", { name: "Ver detalhes" }));
    expect(screen.getByText("Detalhes do Usuário")).toBeInTheDocument();
    expect(screen.getByText("E-mail de login").nextElementSibling).toHaveTextContent("—");
  });

  it("vazio e erro são telas diferentes", async () => {
    http.get.mockResolvedValue(answer([]));
    renderPage();
    expect(await screen.findByText("Nenhum usuário ainda.")).toBeInTheDocument();
    cleanup();
    http.get.mockRejectedValue(new Error("caiu"));
    renderPage();
    expect(
      await screen.findByText("Não conseguimos carregar os usuários. Confira a conexão e toque em Tentar de novo."),
    ).toBeInTheDocument();
  });
});
