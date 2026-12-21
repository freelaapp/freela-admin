import "@testing-library/jest-dom";
import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const guard = vi.hoisted(() => ({ isChecking: false, allowed: true, askedFor: "" }));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: (permission: string) => {
    guard.askedFor = permission;
    return { isChecking: guard.isChecking, allowed: guard.allowed };
  },
}));
vi.mock("@/modules/admin/infrastructure/support-requests-api", () => ({
  listSupportRequests: vi.fn(),
}));

import { listSupportRequests } from "@/modules/admin/infrastructure/support-requests-api";
import {
  brt,
  supportRequestItem,
  supportRequestList,
} from "@/modules/admin/application/support-requests.test-fixtures";
import SolicitacoesPage from "../page";

function apiError(status: number, code?: string, message = "x") {
  return new AxiosError(message, "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: code ? { error: { code, message } } : { message: "Cannot GET /v1/admins/support-requests" },
  });
}

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <SolicitacoesPage />
    </QueryClientProvider>,
  );
}

/** A aba pedida em cada chamada à API. */
const askedFilters = () => vi.mocked(listSupportRequests).mock.calls.map((call) => call[0]);

beforeEach(() => {
  vi.clearAllMocks();
  guard.isChecking = false;
  guard.allowed = true;
  guard.askedFor = "";
  // Seg 21/12/2026, 11h05 (Brasília). Só o relógio de datas é falso: os timers seguem reais
  // (TanStack e findBy).
  vi.useFakeTimers({ toFake: ["Date"], now: brt("2026-12-21T11:05:00") });
});
afterEach(() => {
  vi.useRealTimers();
  focusManager.setFocused(undefined);
});
// Vários arquivos de teste no mesmo processo (singleFork): a limpeza automática da Testing Library
// só se registra para o primeiro deles. Aqui ela é pedida às claras, para valer em qualquer ordem.
afterEach(() => {
  cleanup();
});

describe("Solicitações (admin): estados da tela", () => {
  it("carregando: 3 cartões-esqueleto", () => {
    vi.mocked(listSupportRequests).mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.getAllByTestId("support-request-skeleton")).toHaveLength(3);
  });

  it("chave da API desligada (404 FEATURE_DISABLED): avisa que não estão ligadas, sem erro e sem insistir", async () => {
    vi.mocked(listSupportRequests).mockRejectedValue(apiError(404, "FEATURE_DISABLED"));
    renderPage();
    expect(
      await screen.findByText("As solicitações ainda não estão ligadas."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Atualizar" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(listSupportRequests).toHaveBeenCalledTimes(1);
  });

  it("API que ainda não tem a rota (404 sem código): o mesmo aviso, sem tela de erro", async () => {
    vi.mocked(listSupportRequests).mockRejectedValue(apiError(404));
    renderPage();
    expect(
      await screen.findByText("As solicitações ainda não estão ligadas."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(listSupportRequests).toHaveBeenCalledTimes(1);
  });

  it("erro: mensagem e Tentar de novo", async () => {
    vi.mocked(listSupportRequests).mockRejectedValue(new Error("Network Error"));
    renderPage();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Não foi possível carregar as solicitações. Confira a conexão e toque em Tentar de novo.",
    );
    vi.mocked(listSupportRequests).mockResolvedValue(
      supportRequestList({ items: [], counts: { open: 0, answered: 0, closed: 0 } }),
    );
    fireEvent.click(within(alert).getByRole("button", { name: "Tentar de novo" }));
    expect(
      await screen.findByText("Nenhuma solicitação esperando resposta."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("sem a permissão de Vagas a tela não abre e nada é pedido à API", () => {
    guard.allowed = false;
    renderPage();
    expect(guard.askedFor).toBe("JOBS");
    expect(screen.queryByRole("heading", { name: "Solicitações" })).not.toBeInTheDocument();
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(listSupportRequests).not.toHaveBeenCalled();
  });
});

describe("Solicitações (admin): abas e lista", () => {
  it("abas com contadores; cada aba pede a sua lista e tem o seu texto de vazio", async () => {
    vi.mocked(listSupportRequests).mockResolvedValue(
      supportRequestList({ items: [], counts: { open: 0, answered: 4, closed: 12 } }),
    );
    renderPage();
    expect(
      await screen.findByText("Nenhuma solicitação esperando resposta."),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Abertas 0" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Respondidas 4" })).toHaveAttribute(
      "aria-selected",
      "false",
    );

    fireEvent.click(screen.getByRole("tab", { name: "Respondidas 4" }));
    // Enquanto a lista da aba nova carrega, os contadores continuam na tela.
    expect(screen.getAllByTestId("support-request-skeleton")).toHaveLength(3);
    expect(screen.getByRole("tab", { name: "Abertas 0" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Encerradas 12" })).toBeInTheDocument();
    expect(await screen.findByText("Nenhuma solicitação respondida.")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Respondidas 4" })).toHaveAttribute(
      "aria-selected",
      "true",
    );

    fireEvent.click(screen.getByRole("tab", { name: "Encerradas 12" }));
    expect(
      await screen.findByText("Nenhuma solicitação encerrada nos últimos 30 dias."),
    ).toBeInTheDocument();
    expect(askedFilters()).toEqual(["open", "answered", "closed"]);
  });

  it("aberta: quem pediu, Freelancer, assunto, começo da mensagem, há quanto tempo espera e o link da conversa", async () => {
    vi.mocked(listSupportRequests).mockResolvedValue(
      supportRequestList({ counts: { open: 1, answered: 0, closed: 0 } }),
    );
    renderPage();
    const card = await screen.findByRole("article", {
      name: "Ana Souza · Não recebi o pagamento",
    });
    expect(card).toHaveTextContent("Freelancer");
    expect(card).toHaveTextContent("Trabalhei no sábado e o valor ainda não caiu.");
    expect(card).toHaveTextContent("esperando há 2h05");
    expect(card).toHaveTextContent("1 mensagem");
    expect(card).not.toHaveTextContent(/Com [A-Z]/);
    expect(card.closest("a")).toHaveAttribute("href", "/fila-do-suporte/solicitacoes/req-1");
    expect(screen.getByRole("tab", { name: "Abertas 1" })).toHaveAttribute("aria-selected", "true");
  });

  it("fatia 3: pedido de empresa mostra Empresa · loja e em que condição a pessoa abriu; freelancer como antes", async () => {
    vi.mocked(listSupportRequests).mockResolvedValue(
      supportRequestList({
        items: [
          supportRequestItem({
            id: "req-5",
            subject: "Freelancer não chegou",
            requesterName: "Carlos Melo",
            requesterRole: "CONTRACTOR",
            requesterCapacity: "STORE_MEMBER",
            companyName: "Bar do Zé",
          }),
          supportRequestItem({
            id: "req-6",
            subject: "Troca de plano",
            requesterName: "Rita Alves",
            requesterRole: "CONTRACTOR",
            requesterCapacity: "OWNER",
            companyName: null,
          }),
          supportRequestItem(),
        ],
        counts: { open: 3, answered: 0, closed: 0 },
      }),
    );
    renderPage();
    const store = await screen.findByRole("article", {
      name: "Carlos Melo · Freelancer não chegou",
    });
    expect(store).toHaveTextContent("Empresa · Bar do Zé");
    expect(store).toHaveTextContent("Usuário da loja");

    const owner = screen.getByRole("article", { name: "Rita Alves · Troca de plano" });
    expect(owner).toHaveTextContent("Empresa");
    expect(owner).not.toHaveTextContent("Empresa ·");
    expect(owner).toHaveTextContent("Dono da conta");

    const freelancer = screen.getByRole("article", { name: "Ana Souza · Não recebi o pagamento" });
    expect(freelancer).toHaveTextContent("Freelancer");
    expect(freelancer).not.toHaveTextContent("Empresa");
    expect(freelancer).not.toHaveTextContent("Abriu como");
  });

  it("respondida: com quem está e a última mensagem do suporte; encerrada: quem encerrou e quando", async () => {
    vi.mocked(listSupportRequests).mockResolvedValue(
      supportRequestList({
        items: [
          supportRequestItem({
            id: "req-2",
            status: "ANSWERED",
            waitingSince: null,
            messageCount: 2,
            lastMessagePreview: "Oi, Ana! Vou conferir e já te falo.",
            lastMessageSenderKind: "SUPPORT",
            lastMessageAt: brt("2026-12-21T09:20:00").toISOString(),
            assignedAdminName: "Bruna Lima",
          }),
          supportRequestItem({
            id: "req-3",
            subject: "Troca de e-mail",
            requesterName: null,
            status: "CLOSED",
            waitingSince: null,
            messageCount: 4,
            assignedAdminName: "Bruna Lima",
            closedAt: brt("2026-12-20T18:00:00").toISOString(),
            closedByAdminName: "Carla Dias",
          }),
        ],
        counts: { open: 0, answered: 1, closed: 1 },
      }),
    );
    renderPage();
    const answered = await screen.findByRole("article", {
      name: "Ana Souza · Não recebi o pagamento",
    });
    expect(answered).toHaveTextContent("Respondida");
    expect(answered).toHaveTextContent("Com Bruna Lima");
    expect(answered).toHaveTextContent("Suporte: Oi, Ana! Vou conferir e já te falo.");
    expect(answered).toHaveTextContent("Última mensagem hoje às 9h20");
    expect(answered).not.toHaveTextContent("esperando há");
    // Sem `autoCloseAt` (API antiga ou chave desligada): sem a linha do encerramento sozinho.
    expect(answered).not.toHaveTextContent("Encerra sozinha");

    const closed = screen.getByRole("article", {
      name: "Pessoa sem nome no cadastro · Troca de e-mail",
    });
    expect(closed).toHaveTextContent("Encerrada por Carla Dias, ontem às 18h");
    expect(closed).toHaveTextContent("4 mensagens");
    expect(closed.closest("a")).toHaveAttribute("href", "/fila-do-suporte/solicitacoes/req-3");
  });

  it("fatia 2: respondida mostra quando encerra sozinha; encerrada pela pessoa e encerrada sozinha", async () => {
    vi.mocked(listSupportRequests).mockResolvedValue(
      supportRequestList({
        items: [
          supportRequestItem({
            id: "req-2",
            status: "ANSWERED",
            waitingSince: null,
            messageCount: 2,
            lastMessagePreview: "Oi, Ana! Vou conferir e já te falo.",
            lastMessageSenderKind: "SUPPORT",
            lastMessageAt: brt("2026-12-21T09:20:00").toISOString(),
            assignedAdminName: "Bruna Lima",
            autoCloseAt: brt("2026-12-28T09:20:00").toISOString(),
          }),
          supportRequestItem({
            id: "req-3",
            subject: "Troca de e-mail",
            status: "CLOSED",
            waitingSince: null,
            messageCount: 3,
            assignedAdminName: "Bruna Lima",
            closedAt: brt("2026-12-20T18:00:00").toISOString(),
            closedBy: "REQUESTER",
          }),
          supportRequestItem({
            id: "req-4",
            subject: "Documento recusado",
            status: "CLOSED",
            waitingSince: null,
            messageCount: 2,
            assignedAdminName: "Bruna Lima",
            closedAt: brt("2026-12-21T07:30:00").toISOString(),
            closedBy: "AUTO",
          }),
        ],
        counts: { open: 0, answered: 1, closed: 2 },
      }),
    );
    renderPage();
    const answered = await screen.findByRole("article", {
      name: "Ana Souza · Não recebi o pagamento",
    });
    expect(answered).toHaveTextContent("Encerra sozinha em 28/12 se a pessoa não responder.");
    expect(answered).toHaveTextContent("Última mensagem hoje às 9h20");

    const byPerson = screen.getByRole("article", { name: "Ana Souza · Troca de e-mail" });
    expect(byPerson).toHaveTextContent("Encerrada pela pessoa, ontem às 18h");
    expect(byPerson).not.toHaveTextContent("Encerra sozinha");

    const auto = screen.getByRole("article", { name: "Ana Souza · Documento recusado" });
    expect(auto).toHaveTextContent(
      "Encerrada sozinha (7 dias sem resposta da pessoa), hoje às 7h30",
    );
  });

  it("assunto e mensagem com HTML aparecem como texto, sem virar elemento da página", async () => {
    vi.mocked(listSupportRequests).mockResolvedValue(
      supportRequestList({
        items: [
          supportRequestItem({
            subject: '<img src=x onerror="alert(1)">',
            lastMessagePreview: "<script>alert(2)</script> oi",
          }),
        ],
      }),
    );
    const { container } = renderPage();
    expect(await screen.findByText('<img src=x onerror="alert(1)">')).toBeInTheDocument();
    expect(screen.getByText("<script>alert(2)</script> oi")).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
  });

  it("lista cortada em 200: avisa que só as 200 primeiras aparecem", async () => {
    const many = Array.from({ length: 200 }, (_, i) => supportRequestItem({ id: `req-${i}` }));
    vi.mocked(listSupportRequests).mockResolvedValue(
      supportRequestList({ items: many, counts: { open: 230, answered: 0, closed: 0 } }),
    );
    renderPage();
    expect(
      await screen.findByText(/A lista mostra só as 200 primeiras solicitações desta aba/),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Abertas 230" })).toBeInTheDocument();
  });
});

describe("Solicitações (admin): atualização sozinha", () => {
  it('"Atualizado agora" e, ao voltar para a aba do navegador com a lista velha, recarrega sozinha', async () => {
    vi.mocked(listSupportRequests).mockResolvedValue(supportRequestList());
    renderPage();
    expect(await screen.findByTestId("support-requests-updated-ago")).toHaveTextContent(
      "Atualizado agora",
    );
    expect(listSupportRequests).toHaveBeenCalledTimes(1);
    vi.setSystemTime(brt("2026-12-21T11:05:20"));
    focusManager.setFocused(false);
    focusManager.setFocused(true);
    await waitFor(() => expect(listSupportRequests).toHaveBeenCalledTimes(2));
  });

  it("o botão Atualizar pede a lista de novo", async () => {
    vi.mocked(listSupportRequests).mockResolvedValue(supportRequestList());
    renderPage();
    await screen.findByRole("article");
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    await waitFor(() => expect(listSupportRequests).toHaveBeenCalledTimes(2));
  });
});
