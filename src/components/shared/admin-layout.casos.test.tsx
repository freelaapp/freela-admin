import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { caseCounts } from "@/modules/admin/application/cases.test-fixtures";
import { productIdFromPath } from "@/modules/shared/domain/products";

const api = vi.hoisted(() => ({ getCaseCounts: vi.fn(), listCases: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/cases-api", () => api);
vi.mock("@/modules/admin/infrastructure/pending-counts-api", () => ({
  getPendingCounts: () => Promise.reject(new Error("fora do teste")),
}));
const nav = vi.hoisted(() => ({ pathname: "/dashboard" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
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
const auth = vi.hoisted(() => ({ permissions: ["JOBS"] }));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({
    user: { id: "adm-1", name: "Bruna", email: "bruna@freela.test" },
    logout: () => {},
    isSuperAdmin: false,
    hasPermission: (p: string) => auth.permissions.includes(p),
  }),
}));

import { AdminLayout } from "./admin-layout";

const httpError = (status: number, code?: string) =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: code ? { error: { code, message: "x" } } : {},
  });

function renderLayout() {
  const qc = new QueryClient();
  const view = render(
    <QueryClientProvider client={qc}>
      <AdminLayout>
        <div />
      </AdminLayout>
    </QueryClientProvider>,
  );
  return { ...view, qc };
}

const item = (href: string) => document.querySelector(`nav a[href="${href}"]`);
const shortcut = () => document.querySelector('header a[href="/casos"]');

describe("menu do painel: Casos (fatia 3b)", () => {
  afterEach(() => cleanup());
  beforeEach(() => {
    nav.pathname = "/dashboard";
    auth.permissions = ["JOBS"];
    api.getCaseCounts.mockReset().mockResolvedValue(caseCounts({ toDo: 96 }));
  });

  it("aparece depois da primeira resposta, abaixo do Dashboard, com o número e o atalho", async () => {
    renderLayout();
    expect(item("/casos")).toBeNull();

    await waitFor(() => expect(item("/casos")).toHaveTextContent("96"));
    expect(item("/casos")).toHaveAccessibleName(/^Casos ?, 96 para resolver$/);
    expect(item("/dashboard")!.nextElementSibling).toBe(item("/casos"));
    expect(screen.getByRole("link", { name: "Casos, 96 para resolver" })).toBe(shortcut());
    expect(shortcut()).toHaveClass("min-h-11", "min-w-11");
    expect(api.getCaseCounts).toHaveBeenCalledTimes(1);
  });

  it("o primeiro Tab pula o menu e vai para o conteúdo", async () => {
    renderLayout();
    const skip = screen.getByRole("link", { name: "Pular para o conteúdo" });
    const first = document.querySelector<HTMLElement>("a[href], button, input");
    expect(skip).toBe(first);
    fireEvent.click(skip);
    expect(screen.getByRole("main")).toHaveFocus();
  });

  it("zero não mostra número", async () => {
    api.getCaseCounts.mockResolvedValue(caseCounts({ toDo: 0 }));
    renderLayout();
    await waitFor(() => expect(item("/casos")).not.toBeNull());
    expect(item("/casos")!.textContent).toBe("Casos");
    expect(shortcut()).toHaveAccessibleName("Casos");
  });

  it.each([
    ["com FEATURE_DISABLED", httpError(404, "FEATURE_DISABLED")],
    ["API antiga", httpError(404)],
    ["erro antes da primeira resposta", httpError(500)],
  ])("%s: nem item nem atalho", async (_nome, err) => {
    api.getCaseCounts.mockRejectedValue(err);
    const { qc } = renderLayout();
    await waitFor(() => expect(qc.isFetching()).toBe(0));
    expect(item("/casos")).toBeNull();
    expect(shortcut()).toBeNull();
  });

  it("erro de rede depois da primeira resposta não esconde; o 404 esconde", async () => {
    const { qc } = renderLayout();
    await waitFor(() => expect(item("/casos")).not.toBeNull());

    api.getCaseCounts.mockRejectedValue(httpError(500));
    await qc.refetchQueries({ queryKey: ["admin", "cases", "counts"] });
    expect(item("/casos")).toHaveTextContent("96");

    api.getCaseCounts.mockRejectedValue(httpError(404, "FEATURE_DISABLED"));
    await qc.refetchQueries({ queryKey: ["admin", "cases", "counts"] });
    await waitFor(() => expect(item("/casos")).toBeNull());
    expect(shortcut()).toBeNull();
  });

  it("aceso em /casos/abc, e a Fila do suporte apagada numa solicitação", async () => {
    nav.pathname = "/casos/abc";
    renderLayout();
    await waitFor(() => expect(item("/casos")).not.toBeNull());
    expect(item("/casos")).toHaveClass("bg-[#eca826]");
    expect(productIdFromPath("/casos/abc")).toBe("servicos");
  });

  it("a Fila do suporte segue acendendo só no caminho exato", () => {
    nav.pathname = "/fila-do-suporte/solicitacoes/abc";
    renderLayout();
    expect(item("/fila-do-suporte")).not.toHaveClass("bg-[#eca826]");
  });

  // Branco sobre o amarelo dá 2,06:1; o texto escuro dá 8,2:1.
  it.each([
    ["/casos", "/casos"],
    ["/dashboard", "/dashboard"],
  ])("item aceso (%s) tem texto escuro sobre o amarelo", async (path, href) => {
    nav.pathname = path;
    renderLayout();
    await waitFor(() => expect(item("/casos")).not.toBeNull());
    expect(item(href)).toHaveClass("bg-[#eca826]", "text-[#1d1d1b]");
    expect(item(href)).not.toHaveClass("text-white");
  });

  it("o produto escolhido no seletor também tem texto escuro", () => {
    renderLayout();
    fireEvent.click(screen.getByRole("button", { name: /Serviços/ }));
    const chosen = [...document.querySelectorAll("a")].find((a) =>
      a.classList.contains("bg-[#eca826]") && !a.closest("nav"),
    );
    expect(chosen).toHaveClass("text-[#1d1d1b]");
    expect(chosen).not.toHaveClass("text-white");
  });

  it("sem nenhuma das três áreas, não pergunta nada", () => {
    auth.permissions = [];
    renderLayout();
    expect(api.getCaseCounts).not.toHaveBeenCalled();
    expect(shortcut()).toBeNull();
  });
});

const REPLACED = [
  "/suspensoes",
  "/ocorrencias",
  "/fila-do-suporte",
  "/fila-do-suporte/solicitacoes",
  "/contestacoes",
];
const COUNTS_KEY = { queryKey: ["admin", "cases", "counts"] };
/** Os que estão no menu, dos cinco, na ordem do menu. */
const replacedInMenu = () =>
  [...document.querySelectorAll("nav a")]
    .map((a) => a.getAttribute("href") ?? "")
    .filter((href) => REPLACED.includes(href));

describe("menu único: os cinco itens que viraram Casos", () => {
  afterEach(() => {
    vi.useRealTimers();
    cleanup();
  });
  beforeEach(() => {
    nav.pathname = "/dashboard";
    auth.permissions = ["JOBS", "FREELANCERS", "FINANCE"];
    api.getCaseCounts.mockReset().mockResolvedValue(caseCounts({ toDo: 96 }));
  });

  it("carregando ficam; com a primeira resposta boa, os cinco somem e só eles", async () => {
    let answer: (value: unknown) => void = () => {};
    api.getCaseCounts.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    renderLayout();
    const before = [...document.querySelectorAll("nav a")].map((a) => a.getAttribute("href"));
    expect(replacedInMenu()).toEqual(REPLACED);
    expect(item("/casos")).toBeNull();

    await act(async () => answer(caseCounts({ toDo: 96 })));

    await waitFor(() => expect(item("/casos")).not.toBeNull());
    const after = [...document.querySelectorAll("nav a")].map((a) => a.getAttribute("href"));
    expect(after.filter((href) => href !== "/casos")).toEqual(
      before.filter((href) => !REPLACED.includes(href ?? "")),
    );
    expect(after).toContain("/verificacao-servicos");
    expect(after).toContain("/financeiro");
  });

  it.each([
    ["Central desligada (FEATURE_DISABLED)", httpError(404, "FEATURE_DISABLED")],
    ["API antiga (404)", httpError(404)],
    ["erro antes da primeira resposta", httpError(500)],
  ])("%s: os cinco continuam", async (_nome, err) => {
    api.getCaseCounts.mockRejectedValue(err);
    const { qc } = renderLayout();
    await waitFor(() => expect(qc.getQueryState(COUNTS_KEY.queryKey)?.status).toBe("error"));
    expect(item("/casos")).toBeNull();
    expect(replacedInMenu()).toEqual(REPLACED);
  });

  it("sem o provider de consultas, os cinco continuam", () => {
    render(
      <AdminLayout>
        <div />
      </AdminLayout>,
    );
    expect(replacedInMenu()).toEqual(REPLACED);
    expect(api.getCaseCounts).not.toHaveBeenCalled();
  });

  it("depois de ligada: erro de rede não traz os cinco de volta; o 404 traz", async () => {
    const { qc } = renderLayout();
    await waitFor(() => expect(replacedInMenu()).toEqual([]));

    api.getCaseCounts.mockRejectedValue(httpError(500));
    await act(() => qc.refetchQueries(COUNTS_KEY));
    await waitFor(() => expect(qc.getQueryState(COUNTS_KEY.queryKey)?.status).toBe("error"));
    expect(item("/casos")).toHaveTextContent("96");
    expect(replacedInMenu()).toEqual([]);

    api.getCaseCounts.mockRejectedValue(httpError(404, "FEATURE_DISABLED"));
    await act(() => qc.refetchQueries(COUNTS_KEY));
    await waitFor(() => expect(replacedInMenu()).toEqual(REPLACED));
    expect(item("/casos")).toBeNull();
  });

  it.each([...REPLACED, "/ocorrencias/abc", "/fila-do-suporte/solicitacoes/abc"])(
    "em %s, Casos fica aceso",
    async (path) => {
      nav.pathname = path;
      renderLayout();
      await waitFor(() => expect(item("/casos")).not.toBeNull());
      expect(item("/casos")).toHaveClass("bg-[#eca826]", "text-[#1d1d1b]");
    },
  );

  it.each(["/verificacao-servicos", "/financeiro"])("em %s, Casos fica apagado", async (path) => {
    nav.pathname = path;
    renderLayout();
    await waitFor(() => expect(item("/casos")).not.toBeNull());
    expect(item("/casos")).not.toHaveClass("bg-[#eca826]");
    expect(item(path)).toHaveClass("bg-[#eca826]");
  });

  it("os cinco itens perguntam juntos: um pedido ao abrir e um por minuto", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    renderLayout();
    await waitFor(() => expect(replacedInMenu()).toEqual([]));
    expect(api.getCaseCounts).toHaveBeenCalledTimes(1);

    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(api.getCaseCounts).toHaveBeenCalledTimes(2);
  });
});
