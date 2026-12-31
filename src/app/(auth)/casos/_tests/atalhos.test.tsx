import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  CASE_SUBJECT_NUMBERS,
  caseCounts,
  caseItem,
  casePage,
} from "@/modules/admin/application/cases.test-fixtures";

const api = vi.hoisted(() => ({ listCases: vi.fn(), getCaseCounts: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/cases-api", () => ({ ...api, CASE_PAGE_SIZE: 50 }));
const suspensions = vi.hoisted(() => ({ listSuspensions: vi.fn() }));
vi.mock("@/modules/admin/infrastructure/suspensions-api", () => suspensions);
// O lote tem teste próprio (`lote.test.tsx`): aqui a rota dele não responde.
vi.mock("@/modules/admin/infrastructure/case-batch-api", () => ({
  getCaseBatchOptions: vi.fn().mockRejectedValue(new Error("desligado")),
}));

const nav = vi.hoisted(() => ({ url: "/casos" }));
vi.mock("next/navigation", () => ({
  usePathname: () => nav.url.split("?")[0],
  useSearchParams: () => new URLSearchParams(nav.url.split("?")[1] ?? ""),
  useSelectedLayoutSegment: () => null,
  useRouter: () => ({ replace: vi.fn() }),
}));
const auth = vi.hoisted(() => ({ permissions: [] as string[], requests: true }));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({
    user: { id: "adm-1", name: "Bruna" },
    hasPermission: (p: string) => auth.permissions.includes(p),
  }),
}));
vi.mock("@/modules/auth/application/use-any-area-guard", () => ({
  useAnyAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/application/use-support-requests", () => ({
  useSupportRequestsEnabled: (enabled: boolean) => ({
    enabled: enabled && auth.requests,
    isLoading: false,
  }),
}));
vi.mock("@/modules/admin/application/use-cities-catalog", () => ({
  useCitiesCatalog: () => ({ data: [] }),
}));

import CasesLayout from "../layout";

/** Abre a tela no endereço e espera a lista, os números e as suspensões chegarem. */
async function open(url = "/casos") {
  nav.url = url;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CasesLayout>
        <p>coluna do caso</p>
      </CasesLayout>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.queryByLabelText("Carregando os casos")).toBeNull());
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
}
const row = (id = "caso-1") => document.querySelector<HTMLElement>(`[data-case-id="${id}"]`)!;
const suspendButton = () => screen.queryByRole("button", { name: "Suspender alguém" });
const suspendedLink = () => screen.queryByRole("link", { name: "Ver quem está suspenso" });
const oldScreens = () => screen.queryByRole("list", { name: "Telas de antes" });

beforeEach(() => {
  auth.permissions = ["JOBS", "FREELANCERS", "FINANCE"];
  auth.requests = true;
  api.listCases.mockReset().mockResolvedValue(casePage());
  api.getCaseCounts.mockReset().mockResolvedValue(caseCounts(CASE_SUBJECT_NUMBERS));
  suspensions.listSuspensions.mockReset().mockResolvedValue({ items: [], legalNotice: "" });
});

describe("a linha", () => {
  it("diz o que fazer agora, no lugar do motivo", async () => {
    api.listCases.mockResolvedValue(
      casePage([caseItem({ nextAction: "Ligue para os dois e marque se ele foi" })]),
    );
    await open();
    const action = within(row()).getByText("Ligue para os dois e marque se ele foi");
    expect(row()).not.toHaveTextContent("O freelancer não respondeu");
    // A seta é desenho: o leitor de tela lê só a frase.
    expect(action.parentElement!.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
  });

  it("sem o que fazer (outra situação ou API de antes), mostra o motivo", async () => {
    await open();
    expect(row()).toHaveTextContent("O freelancer não respondeu");
  });

  it("em falta de gente mostra só a empresa; nos outros assuntos continua dizendo que não sabe quem é", async () => {
    const nobody = { person: null };
    api.listCases.mockResolvedValue(
      casePage([
        caseItem({ id: "vaga", stage: "STAFFING", ...nobody }),
        caseItem({ id: "sem-empresa", stage: "STAFFING", company: null, reason: "", ...nobody }),
        caseItem({ id: "presenca", ...nobody }),
      ]),
    );
    await open();
    expect(within(row("vaga")).getByText("Bar Exemplo")).toBeInTheDocument();
    expect(row("vaga")).not.toHaveTextContent("Ninguém identificado");
    expect(row("sem-empresa")).not.toHaveTextContent("Ninguém identificado");
    expect(row("presenca")).toHaveTextContent("Ninguém identificado · Bar Exemplo");
  });
});

describe("atalhos de Punição", () => {
  it("suspender alguém abre o quadro que já existe, e fechar devolve o foco ao botão", async () => {
    await open("/casos?assunto=punicao");
    expect(suspendedLink()).toHaveAttribute("href", "/suspensoes");
    expect(suspensions.listSuspensions).toHaveBeenCalledWith("active");

    fireEvent.click(suspendButton()!);
    const dialog = screen.getByRole("dialog", { name: "Suspender freelancer" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(suspendButton()).toHaveFocus();
  });

  it("no celular e na coluna do computador, abrem do botão Mais", async () => {
    await open("/casos?assunto=punicao");
    const more = screen.getByRole("button", { name: "Mais ações de Punição" });
    const box = suspendedLink()!.parentElement!;
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(box).toHaveClass("hidden", "sm:flex", "xl:hidden");
    fireEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    expect(box).not.toHaveClass("hidden");
  });

  it("com a escada desligada, só o link", async () => {
    suspensions.listSuspensions.mockRejectedValue(
      new AxiosError("x", "ERR", undefined, undefined, {
        status: 404,
        statusText: "",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: { error: { code: "FEATURE_DISABLED", message: "x" } },
      }),
    );
    await open("/casos?assunto=punicao");
    expect(suspendButton()).toBeNull();
    expect(suspendedLink()).toBeInTheDocument();
  });

  it("enquanto não se sabe se a escada está ligada, só o link", async () => {
    suspensions.listSuspensions.mockReturnValue(new Promise(() => {}));
    await open("/casos?assunto=punicao");
    expect(suspendButton()).toBeNull();
    expect(suspendedLink()).toBeInTheDocument();
  });

  it.each([
    ["sem Freelancers", ["JOBS", "FINANCE"], "/casos?assunto=punicao"],
    ["em outro assunto", ["JOBS", "FREELANCERS"], "/casos?assunto=presenca"],
    ["com todos os assuntos", ["JOBS", "FREELANCERS"], "/casos"],
  ])("%s não aparecem, e nada é pedido à API", async (_nome, permissions, url) => {
    auth.permissions = permissions;
    await open(url);
    expect(row()).toBeInTheDocument();
    expect(suspendButton()).toBeNull();
    expect(suspendedLink()).toBeNull();
    expect(suspensions.listSuspensions).not.toHaveBeenCalled();
  });
});

describe("telas de antes", () => {
  const links = () =>
    within(oldScreens()!)
      .getAllByRole("link")
      .map((l) => [l.textContent, l.getAttribute("href")]);

  it.each([
    ["Resolvidos", "/casos?situacao=resolvidos"],
    ["Antigos", "/casos?antigos=1"],
  ])("em %s, as cinco que viraram Casos, sem Verificação nem Financeiro", async (_nome, url) => {
    await open(url);
    expect(links()).toEqual([
      ["Solicitações", "/fila-do-suporte/solicitacoes"],
      ["Fila do suporte", "/fila-do-suporte"],
      ["Ocorrências", "/ocorrencias"],
      ["Suspensões", "/suspensoes"],
      ["Contestações", "/contestacoes"],
    ]);
    expect(screen.getByText("Telas de antes").closest("details")).not.toHaveAttribute("open");
    expect(
      screen.getByText("O que foi decidido antes de a aba Casos existir está nestas telas."),
    ).toBeInTheDocument();
    // No fim: depois da última linha da lista.
    expect(
      row().compareDocumentPosition(oldScreens()!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("aparece também com a lista vazia: é quando mais se procura o que é de antes", async () => {
    api.listCases.mockResolvedValue(casePage([], { total: 0 }));
    await open("/casos?situacao=resolvidos");
    expect(screen.getByText("Nenhum caso resolvido ainda.")).toBeInTheDocument();
    expect(oldScreens()).toBeInTheDocument();
  });

  it("só as que a pessoa abre; Solicitações só com a chave dela ligada", async () => {
    auth.permissions = ["JOBS"];
    auth.requests = false;
    await open("/casos?situacao=resolvidos");
    expect(links().map(([label]) => label)).toEqual(["Fila do suporte", "Contestações"]);
  });

  it("quem não abre nenhuma não vê o quadro", async () => {
    auth.permissions = ["FINANCE"];
    await open("/casos?situacao=resolvidos");
    expect(row()).toBeInTheDocument();
    expect(screen.queryByText("Telas de antes")).toBeNull();
  });

  it.each(["/casos", "/casos?situacao=esperando", "/casos?situacao=cuidando"])(
    "não aparece em %s",
    async (url) => {
      await open(url);
      expect(row()).toBeInTheDocument();
      expect(screen.queryByText("Telas de antes")).toBeNull();
    },
  );

  it("na busca, que olha todas as situações, não aparece", async () => {
    await open("/casos?situacao=resolvidos");
    expect(oldScreens()).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Buscar pessoa, empresa ou telefone"), {
      target: { value: "ana" },
    });
    await waitFor(() => expect(screen.queryByText("Telas de antes")).toBeNull());
  });
});
