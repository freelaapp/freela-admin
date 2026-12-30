import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { caseCounts } from "@/modules/admin/application/cases.test-fixtures";

const api = vi.hoisted(() => ({ getCaseCounts: vi.fn(), listCases: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/cases-api", () => api);
const nav = vi.hoisted(() => ({ pathname: "/ocorrencias" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname }));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({ hasPermission: (p: string) => p === "JOBS" || p === "FREELANCERS" }),
}));
// Só para o teste do layout: o que interessa ali é a ordem das faixas.
vi.mock("@/modules/auth/application/use-auth-guard", () => ({
  useAuthGuard: () => ({ isHydrated: true, mustChangePassword: false }),
}));
vi.mock("@/components/shared/meta-health-strip", () => ({
  MetaHealthStrip: () => <p>faixa da Meta</p>,
}));
vi.mock("@/components/shared/admin-layout", () => ({
  AdminLayout: ({ notice, children }: { notice: ReactNode; children: ReactNode }) => (
    <>
      <div data-testid="notice">{notice}</div>
      {children}
    </>
  ),
}));

import AuthLayout from "@/app/(auth)/layout";
import { BackToCases } from "./back-to-cases";

const COUNTS_KEY = ["admin", "cases", "counts"];
const httpError = (status: number, code?: string) =>
  new AxiosError("x", "ERR", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: code ? { error: { code, message: "x" } } : {},
  });

function mount(ui: ReactNode = <BackToCases />) {
  const qc = new QueryClient();
  const view = render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
  return { ...view, qc };
}
const status = (qc: QueryClient) => qc.getQueryState(COUNTS_KEY)?.status;
const link = () => screen.queryByRole("link", { name: "Voltar para Casos" });

afterEach(cleanup);
beforeEach(() => {
  nav.pathname = "/ocorrencias";
  api.getCaseCounts.mockReset().mockResolvedValue(caseCounts());
});

describe("faixa de volta para Casos", () => {
  it.each([
    ["/suspensoes", "Suspensões agora faz parte de Casos, em Punição.", "/casos?assunto=punicao"],
    ["/ocorrencias", "Ocorrências agora faz parte de Casos, em Punição.", "/casos?assunto=punicao"],
    ["/ocorrencias/abc", "Ocorrências agora faz parte de Casos, em Punição.", "/casos?assunto=punicao"],
    ["/fila-do-suporte", "Fila do suporte agora faz parte de Casos.", "/casos"],
    [
      "/fila-do-suporte/solicitacoes",
      "Solicitações agora faz parte de Casos, em Conversas.",
      "/casos?assunto=conversas",
    ],
    ["/contestacoes", "Contestações agora faz parte de Casos, em Presença.", "/casos?assunto=presenca"],
  ])("em %s: %s", async (path, text, href) => {
    nav.pathname = path;
    mount();
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(link()).toHaveAttribute("href", href);
  });

  it("o link tem 44 px, a faixa não sai na impressão e não interrompe o leitor de tela", async () => {
    mount();
    await waitFor(() => expect(link()).not.toBeNull());
    expect(link()).toHaveClass("min-h-11");
    expect(link()!.closest(".print\\:hidden")).not.toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each(["/casos", "/casos/abc", "/dashboard", "/verificacao-servicos", "/financeiro"])(
    "em %s não aparece",
    async (path) => {
      nav.pathname = path;
      const { qc, container } = mount();
      await waitFor(() => expect(status(qc)).toBe("success"));
      expect(container).toBeEmptyDOMElement();
    },
  );

  it("carregando não aparece", () => {
    api.getCaseCounts.mockReturnValue(new Promise(() => {}));
    const { container } = mount();
    expect(api.getCaseCounts).toHaveBeenCalledTimes(1);
    expect(container).toBeEmptyDOMElement();
  });

  it.each([
    ["Central desligada", httpError(404, "FEATURE_DISABLED")],
    ["API antiga", httpError(404)],
    ["erro antes da primeira resposta", httpError(500)],
  ])("%s: não aparece", async (_nome, err) => {
    api.getCaseCounts.mockRejectedValue(err);
    const { qc, container } = mount();
    await waitFor(() => expect(status(qc)).toBe("error"));
    expect(container).toBeEmptyDOMElement();
  });

  it("depois de ligada: erro de rede não tira a faixa; o 404 tira", async () => {
    const { qc } = mount();
    await waitFor(() => expect(link()).not.toBeNull());

    api.getCaseCounts.mockRejectedValue(httpError(500));
    await act(() => qc.refetchQueries({ queryKey: COUNTS_KEY }));
    await waitFor(() => expect(status(qc)).toBe("error"));
    expect(link()).not.toBeNull();

    api.getCaseCounts.mockRejectedValue(httpError(404, "FEATURE_DISABLED"));
    await act(() => qc.refetchQueries({ queryKey: COUNTS_KEY }));
    await waitFor(() => expect(link()).toBeNull());
  });

  it("no painel, fica abaixo da faixa da Meta e fora do conteúdo", async () => {
    mount(<AuthLayout>conteúdo</AuthLayout>);
    await waitFor(() => expect(link()).not.toBeNull());
    expect(screen.getByTestId("notice").textContent).toBe(
      "faixa da MetaOcorrências agora faz parte de Casos, em Punição.Voltar para Casos",
    );
  });
});
