import "@testing-library/jest-dom";
import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({
  isChecking: false,
  allowed: true,
  askedFor: "",
  permissions: [] as string[],
}));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: (permission: string) => {
    session.askedFor = permission;
    return { isChecking: session.isChecking, allowed: session.allowed };
  },
}));
vi.mock("@/modules/auth/application/use-auth", () => ({
  useAuth: () => ({
    user: { id: "adm-1", name: "Bruna Lima" },
    hasPermission: (p: string) => session.permissions.includes(p),
  }),
}));
vi.mock("next/navigation", () => ({ useParams: () => ({ id: "req-1" }) }));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn() },
}));
vi.mock("@/modules/admin/infrastructure/support-requests-api", () => ({
  listSupportRequests: vi.fn(),
  getSupportRequest: vi.fn(),
  replySupportRequest: vi.fn(),
  closeSupportRequest: vi.fn(),
  getUserRecentVacancies: vi.fn(),
  getCompanyPublishedVacancies: vi.fn(),
}));

import { toast } from "sonner";
import { takeSearch } from "@/modules/shared/application/search-handoff";
import {
  closeSupportRequest,
  getCompanyPublishedVacancies,
  getSupportRequest,
  getUserRecentVacancies,
  replySupportRequest,
} from "@/modules/admin/infrastructure/support-requests-api";
import {
  brt,
  companySupportRequestDetail,
  openSupportRequestDetail,
  publishedCompany,
  publishedVacancies,
  publishedVacancy,
  recentVacancy,
  supportRequestDetail,
  supportRequestItem,
  supportRequestMessage,
  supportRequester,
} from "@/modules/admin/application/support-requests.test-fixtures";
import SolicitacaoPage from "../page";

function apiError(status: number, code?: string, message = "x") {
  return new AxiosError(message, "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: code ? { error: { code, message } } : { message: "Cannot GET" },
  });
}

function renderPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, retryDelay: 0 } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <SolicitacaoPage />
    </QueryClientProvider>,
  );
}

/** O pedido depois de encerrado pela Bruna, às 11h10. */
function closedDetail() {
  const base = supportRequestDetail();
  return {
    ...base,
    request: {
      ...base.request,
      status: "CLOSED" as const,
      closedAt: brt("2026-12-21T11:10:00").toISOString(),
      closedByAdminId: "adm-1",
      closedByAdminName: "Bruna Lima",
    },
  };
}

const replyBox = () => screen.getByLabelText("Sua resposta") as HTMLTextAreaElement;
const sendButton = () => screen.getByRole("button", { name: "Enviar resposta" });
const closeButton = () => screen.getByRole("button", { name: "Encerrar solicitação" });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

beforeEach(() => {
  vi.clearAllMocks();
  session.isChecking = false;
  session.allowed = true;
  session.askedFor = "";
  session.permissions = ["JOBS", "USERS"];
  vi.mocked(getUserRecentVacancies).mockResolvedValue([]);
  vi.mocked(getCompanyPublishedVacancies).mockResolvedValue(publishedVacancies());
  // Seg 21/12/2026, 11h05 (Brasília). Só o relógio de datas é falso: os timers seguem reais.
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

describe("Solicitação (admin): estados da tela", () => {
  it("carregando: esqueleto e o link de voltar", async () => {
    vi.mocked(getSupportRequest).mockReturnValue(new Promise(() => {}));
    renderPage();
    expect(screen.getByTestId("support-request-skeleton")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voltar para as solicitações" })).toHaveAttribute(
      "href",
      "/fila-do-suporte/solicitacoes",
    );
    await waitFor(() => expect(getSupportRequest).toHaveBeenCalledTimes(1));
    expect(vi.mocked(getSupportRequest).mock.calls[0][0]).toBe("req-1");
  });

  it("chave da API desligada (404 FEATURE_DISABLED): avisa que não estão ligadas, sem erro e sem insistir", async () => {
    vi.mocked(getSupportRequest).mockRejectedValue(apiError(404, "FEATURE_DISABLED"));
    renderPage();
    expect(
      await screen.findByText("As solicitações ainda não estão ligadas."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Tentar de novo" })).not.toBeInTheDocument();
    expect(getSupportRequest).toHaveBeenCalledTimes(1);
    expect(getUserRecentVacancies).not.toHaveBeenCalled();
  });

  it("pedido que não existe (404 SUPPORT_REQUEST_NOT_FOUND): mensagem simples, sem insistir", async () => {
    vi.mocked(getSupportRequest).mockRejectedValue(apiError(404, "SUPPORT_REQUEST_NOT_FOUND"));
    renderPage();
    expect(await screen.findByText("Não encontramos esta solicitação.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(getSupportRequest).toHaveBeenCalledTimes(1);
  });

  it("erro: mensagem e Tentar de novo", async () => {
    vi.mocked(getSupportRequest).mockRejectedValue(new Error("Network Error"));
    renderPage();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(
      "Não foi possível carregar a solicitação. Confira a conexão e toque em Tentar de novo.",
    );
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    fireEvent.click(within(alert).getByRole("button", { name: "Tentar de novo" }));
    expect(
      await screen.findByRole("heading", { name: "Não recebi o pagamento" }),
    ).toBeInTheDocument();
  });

  it("sem a permissão de Vagas a tela não abre e nada é pedido à API", () => {
    session.allowed = false;
    renderPage();
    expect(session.askedFor).toBe("JOBS");
    expect(screen.queryByRole("link", { name: "Voltar para as solicitações" })).toBeNull();
    expect(getSupportRequest).not.toHaveBeenCalled();
    expect(getUserRecentVacancies).not.toHaveBeenCalled();
  });
});

describe("Solicitação (admin): a conversa", () => {
  it("cabeçalho e mensagens na ordem, com quem escreveu e quando", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    renderPage();
    expect(
      await screen.findByRole("heading", { name: "Não recebi o pagamento" }),
    ).toBeInTheDocument();
    const header = screen.getByTestId("support-request-header");
    expect(header).toHaveTextContent("Respondida");
    expect(header).toHaveTextContent("Ana Souza · Freelancer");
    expect(header).toHaveTextContent("Aberta hoje às 9h");
    expect(header).toHaveTextContent("Com Bruna Lima");

    const messages = within(screen.getByRole("list", { name: "Mensagens" })).getAllByRole(
      "listitem",
    );
    expect(messages).toHaveLength(2);
    expect(messages[0]).toHaveTextContent("Ana Souza · hoje às 9h");
    expect(messages[0]).toHaveTextContent("Trabalhei no sábado e o valor ainda não caiu.");
    expect(messages[1]).toHaveTextContent("Bruna Lima (suporte) · hoje às 9h20");
    expect(messages[1]).toHaveTextContent("Oi, Ana! Vou conferir e já te falo.");
  });

  it("pedido aberto: mostra há quanto tempo a pessoa espera", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(openSupportRequestDetail());
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    const header = screen.getByTestId("support-request-header");
    expect(header).toHaveTextContent("Esperando resposta");
    expect(header).toHaveTextContent("esperando há 2h05");
  });

  it("mensagem com HTML e quebras de linha aparece como texto puro, com as linhas", async () => {
    const content = 'Oi <b>suporte</b>\n<img src=x onerror="alert(1)">\nobrigada';
    vi.mocked(getSupportRequest).mockResolvedValue(
      openSupportRequestDetail({ messages: [supportRequestMessage({ content })] }),
    );
    const { container } = renderPage();
    const list = await screen.findByRole("list", { name: "Mensagens" });
    const text = within(list).getByText(/Oi <b>suporte<\/b>/);
    expect(text.textContent).toBe(content);
    expect(text).toHaveClass("whitespace-pre-wrap", "break-words");
    expect(container.querySelector("img")).toBeNull();
    expect(list.querySelector("b")).toBeNull();
  });
});

describe("Solicitação (admin): responder", () => {
  it("envia o texto aparado com o id do envio, limpa a caixa e mostra a resposta, sem ler o pedido de novo", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(openSupportRequestDetail());
    vi.mocked(replySupportRequest).mockResolvedValue(supportRequestDetail());
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    expect(sendButton()).toBeDisabled();
    fireEvent.change(replyBox(), { target: { value: "   " } });
    expect(sendButton()).toBeDisabled();

    fireEvent.change(replyBox(), { target: { value: "  Oi, Ana! Vou conferir e já te falo.  " } });
    expect(screen.getByText("39/2000")).toBeInTheDocument();
    fireEvent.click(sendButton());

    await waitFor(() =>
      expect(replySupportRequest).toHaveBeenCalledWith("req-1", {
        content: "Oi, Ana! Vou conferir e já te falo.",
        clientMessageId: expect.stringMatching(UUID),
      }),
    );
    await waitFor(() => expect(replyBox().value).toBe(""));
    expect(toast.success).toHaveBeenCalledWith("Resposta enviada.");
    const messages = within(screen.getByRole("list", { name: "Mensagens" })).getAllByRole(
      "listitem",
    );
    expect(messages).toHaveLength(2);
    expect(messages[1]).toHaveTextContent("Bruna Lima (suporte)");
    expect(screen.getByTestId("support-request-header")).toHaveTextContent("Respondida");
    expect(getSupportRequest).toHaveBeenCalledTimes(1);
  });

  it("erro: mostra a mensagem da API, mantém o texto e tentar de novo reusa o mesmo id do envio", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(openSupportRequestDetail());
    vi.mocked(replySupportRequest).mockRejectedValueOnce(
      apiError(422, "SUPPORT_REQUEST_TOO_LONG", "Esta conversa chegou ao limite de mensagens."),
    );
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    fireEvent.change(replyBox(), { target: { value: "Já conferi." } });
    fireEvent.click(sendButton());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Esta conversa chegou ao limite de mensagens."),
    );
    expect(replyBox().value).toBe("Já conferi.");
    expect(toast.success).not.toHaveBeenCalled();
    // A recusa pode ser sinal de tela atrasada: a conversa é lida de novo.
    await waitFor(() => expect(getSupportRequest).toHaveBeenCalledTimes(2));

    vi.mocked(replySupportRequest).mockResolvedValue(supportRequestDetail());
    fireEvent.click(sendButton());
    await waitFor(() => expect(replySupportRequest).toHaveBeenCalledTimes(2));
    const [first, second] = vi.mocked(replySupportRequest).mock.calls;
    expect(second[1].clientMessageId).toBe(first[1].clientMessageId);
    await waitFor(() => expect(replyBox().value).toBe(""));
  });

  it("erro sem mensagem da API: texto padrão; mudar o texto gera outro id do envio", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(openSupportRequestDetail());
    vi.mocked(replySupportRequest).mockRejectedValue(new Error("Network Error"));
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    fireEvent.change(replyBox(), { target: { value: "Primeira versão" } });
    fireEvent.click(sendButton());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Não foi possível enviar a resposta. Tente de novo.",
      ),
    );
    fireEvent.change(replyBox(), { target: { value: "Segunda versão" } });
    await waitFor(() => expect(sendButton()).toBeEnabled());
    fireEvent.click(sendButton());
    await waitFor(() => expect(replySupportRequest).toHaveBeenCalledTimes(2));
    const [first, second] = vi.mocked(replySupportRequest).mock.calls;
    expect(second[1].content).toBe("Segunda versão");
    expect(second[1].clientMessageId).not.toBe(first[1].clientMessageId);
  });

  it("a atualização da conversa não mexe no que está sendo escrito", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    fireEvent.change(replyBox(), { target: { value: "Rascunho pela metade" } });

    // A pessoa escreveu de novo; a tela relê a conversa ao voltar para a aba do navegador.
    const base = supportRequestDetail();
    vi.mocked(getSupportRequest).mockResolvedValue({
      ...base,
      request: {
        ...base.request,
        status: "OPEN",
        messageCount: 3,
        waitingSince: brt("2026-12-21T11:05:10").toISOString(),
      },
      messages: [
        ...base.messages,
        supportRequestMessage({
          id: "msg-3",
          content: "Obrigada, fico no aguardo.",
          createdAt: brt("2026-12-21T11:05:10").toISOString(),
        }),
      ],
    });
    vi.setSystemTime(brt("2026-12-21T11:05:20"));
    focusManager.setFocused(false);
    focusManager.setFocused(true);

    expect(await screen.findByText("Obrigada, fico no aguardo.")).toBeInTheDocument();
    expect(getSupportRequest).toHaveBeenCalledTimes(2);
    expect(replyBox().value).toBe("Rascunho pela metade");
    expect(screen.getByTestId("support-request-header")).toHaveTextContent("Esperando resposta");
  });
});

describe("Solicitação (admin): encerrar", () => {
  it("pedido aberto: Encerrar desligado, com a explicação", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(openSupportRequestDetail());
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    expect(closeButton()).toBeDisabled();
    expect(closeButton()).toHaveAccessibleDescription("Responda à pessoa antes de encerrar.");
    expect(screen.getByText("Responda à pessoa antes de encerrar.")).toBeInTheDocument();
  });

  it("pedido respondido: Encerrar ligado; confirma, encerra e a caixa de resposta some", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    vi.mocked(closeSupportRequest).mockResolvedValue(closedDetail());
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    expect(closeButton()).toBeEnabled();
    expect(screen.queryByText("Responda à pessoa antes de encerrar.")).toBeNull();

    fireEvent.click(closeButton());
    const dialog = await screen.findByRole("dialog", { name: "Encerrar esta solicitação?" });
    expect(closeSupportRequest).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Encerrar solicitação" }));

    await waitFor(() => expect(closeSupportRequest).toHaveBeenCalledWith("req-1"));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Solicitação encerrada."));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByTestId("support-request-closed")).toHaveTextContent(
      "Encerrada por Bruna Lima, hoje às 11h10. Se ainda precisar de ajuda, a pessoa abre uma nova solicitação.",
    );
    expect(screen.queryByLabelText("Sua resposta")).toBeNull();
    expect(screen.queryByRole("button", { name: "Enviar resposta" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Encerrar solicitação" })).toBeNull();
    expect(screen.getByTestId("support-request-header")).toHaveTextContent("Encerrada");
  });

  it("Voltar no diálogo não encerra nada", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    fireEvent.click(closeButton());
    const dialog = await screen.findByRole("dialog", { name: "Encerrar esta solicitação?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Voltar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(closeSupportRequest).not.toHaveBeenCalled();
  });

  it("a API recusou (a pessoa escreveu de novo): mostra a mensagem da API e relê a conversa", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    vi.mocked(closeSupportRequest).mockRejectedValue(
      apiError(
        422,
        "SUPPORT_REQUEST_REPLY_REQUIRED",
        "Responda à pessoa antes de encerrar a solicitação.",
      ),
    );
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    fireEvent.click(closeButton());
    const dialog = await screen.findByRole("dialog", { name: "Encerrar esta solicitação?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Encerrar solicitação" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Responda à pessoa antes de encerrar a solicitação.",
      ),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await waitFor(() => expect(getSupportRequest).toHaveBeenCalledTimes(2));
  });

  it("pedido já encerrado: só a conversa e como terminou, sem caixa de resposta nem Encerrar", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(closedDetail());
    renderPage();
    expect(await screen.findByTestId("support-request-closed")).toHaveTextContent(
      "Encerrada por Bruna Lima, hoje às 11h10.",
    );
    expect(screen.getAllByRole("listitem").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByLabelText("Sua resposta")).toBeNull();
    expect(screen.queryByRole("button", { name: "Encerrar solicitação" })).toBeNull();
  });

  it("conversa no teto de 100 mensagens: sem caixa de resposta, com o aviso e o Encerrar ligado", async () => {
    const base = supportRequestDetail();
    vi.mocked(getSupportRequest).mockResolvedValue({
      ...base,
      request: supportRequestItem({ ...base.request, messageCount: 100 }),
    });
    renderPage();
    expect(
      await screen.findByText(/Esta conversa chegou ao limite de 100 mensagens/),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Sua resposta")).toBeNull();
    expect(screen.queryByRole("button", { name: "Enviar resposta" })).toBeNull();
    expect(closeButton()).toBeEnabled();
  });
});

describe("Solicitação (admin): fatia 2", () => {
  /** A resposta que a API manda hoje no 409 (fala com a pessoa, não com o atendente). */
  const API_CLOSED_MESSAGE =
    "Esta solicitação já foi encerrada. Abra uma nova se ainda precisar de ajuda.";

  /** O pedido depois que a pessoa tocou em "Resolvido, obrigado", às 11h04. */
  function closedByPersonDetail() {
    const base = supportRequestDetail();
    return {
      ...base,
      request: {
        ...base.request,
        status: "CLOSED" as const,
        closedAt: brt("2026-12-21T11:04:00").toISOString(),
        closedBy: "REQUESTER",
      },
    };
  }

  it("respondida com autoCloseAt: a linha de quando encerra sozinha, abaixo da conversa", async () => {
    const base = supportRequestDetail();
    vi.mocked(getSupportRequest).mockResolvedValue({
      ...base,
      request: { ...base.request, autoCloseAt: brt("2026-12-28T09:20:00").toISOString() },
    });
    renderPage();
    expect(await screen.findByTestId("support-request-auto-close")).toHaveTextContent(
      "Encerra sozinha em 28/12 se a pessoa não responder.",
    );
    // A caixa de resposta e o Encerrar continuam como antes.
    expect(replyBox()).toBeInTheDocument();
    expect(closeButton()).toBeEnabled();
  });

  it("respondida sem autoCloseAt (API antiga ou chave desligada): sem a linha", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    expect(screen.queryByTestId("support-request-auto-close")).toBeNull();
  });

  it("encerrada pela pessoa: diz isso, sem nome de atendente e sem a linha do encerramento sozinho", async () => {
    const detail = closedByPersonDetail();
    vi.mocked(getSupportRequest).mockResolvedValue({
      ...detail,
      request: { ...detail.request, autoCloseAt: brt("2026-12-28T09:20:00").toISOString() },
    });
    renderPage();
    expect(await screen.findByTestId("support-request-closed")).toHaveTextContent(
      "Encerrada pela pessoa, hoje às 11h04. Se ainda precisar de ajuda, a pessoa abre uma nova solicitação.",
    );
    expect(screen.queryByTestId("support-request-auto-close")).toBeNull();
    expect(screen.queryByLabelText("Sua resposta")).toBeNull();
  });

  it("encerrada sozinha: diz que foram 7 dias sem resposta da pessoa", async () => {
    const base = supportRequestDetail();
    vi.mocked(getSupportRequest).mockResolvedValue({
      ...base,
      request: {
        ...base.request,
        status: "CLOSED",
        closedAt: brt("2026-12-21T07:30:00").toISOString(),
        closedBy: "AUTO",
      },
    });
    renderPage();
    expect(await screen.findByTestId("support-request-closed")).toHaveTextContent(
      "Encerrada sozinha (7 dias sem resposta da pessoa), hoje às 7h30.",
    );
  });

  it("responder num pedido que a pessoa acabou de encerrar (409): aviso curto e a conversa é lida de novo", async () => {
    vi.mocked(getSupportRequest)
      .mockResolvedValueOnce(supportRequestDetail())
      .mockResolvedValue(closedByPersonDetail());
    vi.mocked(replySupportRequest).mockRejectedValue(
      apiError(409, "SUPPORT_REQUEST_CLOSED", API_CLOSED_MESSAGE),
    );
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    fireEvent.change(replyBox(), { target: { value: "Conseguiu resolver?" } });
    fireEvent.click(sendButton());
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Esta solicitação já foi encerrada."),
    );
    expect(toast.error).not.toHaveBeenCalledWith(API_CLOSED_MESSAGE);
    await waitFor(() => expect(getSupportRequest).toHaveBeenCalledTimes(2));
    expect(await screen.findByTestId("support-request-closed")).toHaveTextContent(
      "Encerrada pela pessoa, hoje às 11h04.",
    );
  });

  it("encerrar um pedido que já foi encerrado (409): o mesmo aviso curto", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    vi.mocked(closeSupportRequest).mockRejectedValue(
      apiError(409, "SUPPORT_REQUEST_CLOSED", API_CLOSED_MESSAGE),
    );
    renderPage();
    await screen.findByRole("heading", { name: "Não recebi o pagamento" });
    fireEvent.click(closeButton());
    const dialog = await screen.findByRole("dialog", { name: "Encerrar esta solicitação?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Encerrar solicitação" }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("Esta solicitação já foi encerrada."),
    );
    expect(toast.error).not.toHaveBeenCalledWith(API_CLOSED_MESSAGE);
    await waitFor(() => expect(getSupportRequest).toHaveBeenCalledTimes(2));
  });
});

describe("Solicitação (admin): painel da pessoa", () => {
  it("quem é: nome, telefone com WhatsApp, e-mail, cidade, situação da conta e o link do cadastro", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    renderPage();
    const who = await screen.findByRole("region", { name: "Quem é" });
    expect(who).toHaveTextContent("Ana Souza");
    expect(who).toHaveTextContent("Freelancer");
    expect(within(who).getByRole("link", { name: "(11) 98888-7777" })).toHaveAttribute(
      "href",
      "tel:+5511988887777",
    );
    expect(within(who).getByRole("link", { name: "WhatsApp" })).toHaveAttribute(
      "href",
      "https://wa.me/5511988887777",
    );
    expect(within(who).getByRole("link", { name: "ana@exemplo.com" })).toHaveAttribute(
      "href",
      "mailto:ana@exemplo.com",
    );
    expect(who).toHaveTextContent("Campinas / SP");
    expect(who).toHaveTextContent("Conta ativa · Cadastro em 12/03/2026");
    // O e-mail não vai no endereço: a lista o recebe pela memória da página.
    const profile = within(who).getByRole("link", { name: "Abrir o cadastro" });
    expect(profile).toHaveAttribute("href", "/usuarios");
    fireEvent.click(profile);
    expect(takeSearch("/usuarios")).toBe("ana@exemplo.com");
  });

  it("cadastro incompleto: diz o que falta; sem a permissão de Usuários, não oferece o link do cadastro", async () => {
    session.permissions = ["JOBS"];
    vi.mocked(getSupportRequest).mockResolvedValue(
      supportRequestDetail({
        requester: supportRequester({
          name: null,
          phone: null,
          email: null,
          city: null,
          state: null,
          accountStatus: "PENDING_DELETION",
        }),
      }),
    );
    renderPage();
    const who = await screen.findByRole("region", { name: "Quem é" });
    expect(who).toHaveTextContent("Pessoa sem nome no cadastro");
    expect(who).toHaveTextContent("Sem telefone no cadastro");
    expect(who).toHaveTextContent("Sem e-mail no cadastro");
    expect(who).toHaveTextContent("Sem cidade no cadastro");
    expect(who).toHaveTextContent("Exclusão da conta pedida");
    expect(within(who).queryByRole("link", { name: "Abrir o cadastro" })).toBeNull();
    expect(within(who).queryByRole("link", { name: "WhatsApp" })).toBeNull();
  });

  it("com e-mail e sem a permissão de Usuários: o link do cadastro não aparece", async () => {
    session.permissions = ["JOBS"];
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    renderPage();
    const who = await screen.findByRole("region", { name: "Quem é" });
    expect(within(who).queryByRole("link", { name: "Abrir o cadastro" })).toBeNull();
    expect(within(who).getByRole("link", { name: "ana@exemplo.com" })).toBeInTheDocument();
  });

  it("vagas recentes: vaga, empresa, dia e horas, situação e o link para a vaga", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    vi.mocked(getUserRecentVacancies).mockResolvedValue([
      recentVacancy(),
      recentVacancy({
        candidacyId: "cand-2",
        vacancyId: "vac-2",
        title: "Cumim",
        companyName: null,
        candidacyStatus: "PENDING",
        vacancyStatus: "OPEN",
        jobStatus: null,
      }),
    ]);
    renderPage();
    const panel = await screen.findByRole("region", { name: "Vagas recentes" });
    const items = await within(panel).findAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Garçom · Bar do Zé");
    expect(items[0]).toHaveTextContent("19/12/2026 · 18:00 às 23:00");
    expect(items[0]).toHaveTextContent("Candidatura: Aceita · Vaga: Concluída");
    expect(within(items[0]).getByRole("link", { name: "Abrir a vaga Garçom" })).toHaveAttribute(
      "href",
      "/jobs?vaga=vac-1",
    );
    expect(items[1]).toHaveTextContent("Cumim");
    expect(items[1]).toHaveTextContent("Candidatura: Aguardando · Vaga: Aberta");
    expect(within(items[1]).getByRole("link", { name: "Abrir a vaga Cumim" })).toHaveAttribute(
      "href",
      "/jobs?vaga=vac-2",
    );
    expect(vi.mocked(getUserRecentVacancies).mock.calls[0][0]).toBe("user-1");
    // Vagas no relógio de Brasília: sem a nota do fuso.
    expect(within(panel).queryByTestId("vacancy-clock-note")).toBeNull();
  });

  it("vaga de outro fuso (tzShiftMinutes 60): mostra a hora da cidade da vaga, sem somar, com a nota", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    vi.mocked(getUserRecentVacancies).mockResolvedValue([
      recentVacancy({ title: "Garçom em Manaus", tzShiftMinutes: 60 }),
      recentVacancy({ candidacyId: "cand-2", vacancyId: "vac-2", title: "Garçom em Campinas" }),
    ]);
    renderPage();
    const panel = await screen.findByRole("region", { name: "Vagas recentes" });
    const [manaus, campinas] = await within(panel).findAllByRole("listitem");
    expect(manaus).toHaveTextContent("19/12/2026 · 18:00 às 23:00");
    expect(within(manaus).getByTestId("vacancy-clock-note")).toHaveTextContent(
      "horário da cidade da vaga",
    );
    expect(campinas).toHaveTextContent("19/12/2026 · 18:00 às 23:00");
    expect(within(campinas).queryByTestId("vacancy-clock-note")).toBeNull();
  });

  it("pessoa sem vagas: diz isso", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    renderPage();
    const panel = await screen.findByRole("region", { name: "Vagas recentes" });
    expect(
      await within(panel).findByText("Esta pessoa ainda não se candidatou a vagas."),
    ).toBeInTheDocument();
  });

  it("falha das vagas não derruba a conversa: aviso só no bloco, responder continua funcionando", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(openSupportRequestDetail());
    vi.mocked(getUserRecentVacancies).mockRejectedValue(new Error("Network Error"));
    vi.mocked(replySupportRequest).mockResolvedValue(supportRequestDetail());
    renderPage();
    const panel = await screen.findByRole("region", { name: "Vagas recentes" });
    const alert = await within(panel).findByRole("alert");
    expect(alert).toHaveTextContent(
      "Não foi possível carregar as vagas desta pessoa. A conversa continua funcionando.",
    );
    // A conversa está inteira e aceita resposta.
    expect(
      within(screen.getByRole("list", { name: "Mensagens" })).getAllByRole("listitem"),
    ).toHaveLength(1);
    fireEvent.change(replyBox(), { target: { value: "Oi!" } });
    fireEvent.click(sendButton());
    await waitFor(() => expect(replySupportRequest).toHaveBeenCalledTimes(1));

    vi.mocked(getUserRecentVacancies).mockResolvedValue([recentVacancy()]);
    fireEvent.click(within(alert).getByRole("button", { name: "Tentar de novo" }));
    expect(await within(panel).findByText("Garçom · Bar do Zé")).toBeInTheDocument();
    expect(within(panel).queryByRole("alert")).toBeNull();
  });
});

describe("Solicitação (admin): pedido de empresa (fatia 3)", () => {
  it("cabeçalho com a loja; bloco Empresa com o que veio do pedido e, da rota nova, razão social, contato e cidade", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(companySupportRequestDetail());
    renderPage();
    expect(await screen.findByTestId("support-request-header")).toHaveTextContent(
      "Ana Souza · Empresa · Bar do Zé",
    );

    // "Quem é" continua sendo a pessoa.
    const who = screen.getByRole("region", { name: "Quem é" });
    expect(who).toHaveTextContent("Ana Souza");
    expect(who).toHaveTextContent("Empresa");
    expect(within(who).getByRole("link", { name: "ana@exemplo.com" })).toBeInTheDocument();

    const company = screen.getByRole("region", { name: "Empresa" });
    expect(company).toHaveTextContent("Bar do Zé");
    expect(company).toHaveTextContent("CNPJ12.345.678/0001-90");
    expect(company).toHaveTextContent("RedeZé Bares");
    expect(company).toHaveTextContent("SituaçãoAtiva");
    expect(company).toHaveTextContent("Abriu comoUsuário da loja");
    // Da rota nova, quando ela responde.
    expect(await within(company).findByText("Zé Comércio de Bebidas Ltda")).toBeInTheDocument();
    expect(company).toHaveTextContent("CidadeCampinas / SP");
    expect(company).toHaveTextContent("José Lima");
    expect(within(company).getByRole("link", { name: "(11) 97777-6666" })).toHaveAttribute(
      "href",
      "tel:+5511977776666",
    );
    expect(within(company).getByRole("link", { name: "WhatsApp da empresa" })).toHaveAttribute(
      "href",
      "https://wa.me/5511977776666",
    );
    expect(within(company).getByRole("link", { name: "contato@bardoze.com" })).toHaveAttribute(
      "href",
      "mailto:contato@bardoze.com",
    );
  });

  it("Vagas publicadas pela rota nova, com o id da empresa; a rota de candidaturas não é chamada", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(companySupportRequestDetail());
    vi.mocked(getCompanyPublishedVacancies).mockResolvedValue(
      publishedVacancies({
        items: [
          publishedVacancy(),
          publishedVacancy({
            vacancyId: "vac-11",
            title: "Cumim",
            vacancyStatus: "CLOSED",
            jobStatus: "COMPLETED",
            publishedByUserId: "user-2",
          }),
          publishedVacancy({ vacancyId: "vac-12", title: "Barman", publishedByUserId: null }),
        ],
      }),
    );
    renderPage();
    const panel = await screen.findByRole("region", { name: "Vagas publicadas" });
    const items = await within(panel).findAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Garçom");
    expect(items[0]).toHaveTextContent("22/12/2026 · 18:00 às 23:00");
    expect(items[0]).toHaveTextContent("Vaga: Aberta");
    expect(items[0]).toHaveTextContent("Publicada por esta pessoa");
    expect(within(items[0]).getByRole("link", { name: "Abrir a vaga Garçom" })).toHaveAttribute(
      "href",
      "/jobs?vaga=vac-10",
    );
    expect(items[1]).toHaveTextContent("Vaga: Concluída");
    expect(items[1]).not.toHaveTextContent("Publicada por esta pessoa");
    expect(items[2]).not.toHaveTextContent("Publicada por esta pessoa");

    expect(getCompanyPublishedVacancies).toHaveBeenCalledTimes(1);
    expect(vi.mocked(getCompanyPublishedVacancies).mock.calls[0][0]).toBe("company-user-1");
    expect(getUserRecentVacancies).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Vagas recentes" })).toBeNull();
  });

  it("empresa sem vagas publicadas: diz isso, sem o texto de candidatura", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(companySupportRequestDetail());
    vi.mocked(getCompanyPublishedVacancies).mockResolvedValue(
      publishedVacancies({ items: [] }),
    );
    renderPage();
    const panel = await screen.findByRole("region", { name: "Vagas publicadas" });
    expect(
      await within(panel).findByText("Esta empresa ainda não publicou vagas."),
    ).toBeInTheDocument();
    expect(screen.queryByText("Esta pessoa ainda não se candidatou a vagas.")).toBeNull();
  });

  it("empresa sem linha em shared.stores: nome e CNPJ vêm da rota nova", async () => {
    const detail = companySupportRequestDetail();
    vi.mocked(getSupportRequest).mockResolvedValue({
      ...detail,
      request: { ...detail.request, companyName: null, requesterCapacity: "OWNER" },
      company: {
        ...detail.company!,
        capacity: "OWNER",
        storeId: null,
        name: null,
        cnpj: null,
        isActive: null,
        networkName: null,
      },
    });
    vi.mocked(getCompanyPublishedVacancies).mockResolvedValue(
      publishedVacancies({ company: publishedCompany({ companyName: "Zé do Bar" }) }),
    );
    renderPage();
    const company = await screen.findByRole("region", { name: "Empresa" });
    expect(await within(company).findByText("Zé do Bar")).toBeInTheDocument();
    expect(company).not.toHaveTextContent("Empresa sem nome no cadastro");
    expect(company).toHaveTextContent("CNPJ12.345.678/0001-90");
    expect(company).toHaveTextContent("Abriu comoDono da conta");
    expect(company).not.toHaveTextContent("Rede");
    expect(screen.getByTestId("support-request-header")).toHaveTextContent("Ana Souza · Empresa");
  });

  it("pedido de freelancer: a rota antiga, como hoje; sem bloco Empresa e sem a rota nova", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(supportRequestDetail());
    vi.mocked(getUserRecentVacancies).mockResolvedValue([recentVacancy()]);
    renderPage();
    const panel = await screen.findByRole("region", { name: "Vagas recentes" });
    expect(await within(panel).findByText("Garçom · Bar do Zé")).toBeInTheDocument();
    expect(screen.getByTestId("support-request-header")).toHaveTextContent("Ana Souza · Freelancer");
    expect(screen.queryByRole("region", { name: "Empresa" })).toBeNull();
    expect(screen.queryByRole("region", { name: "Vagas publicadas" })).toBeNull();
    expect(vi.mocked(getUserRecentVacancies).mock.calls[0][0]).toBe("user-1");
    expect(getCompanyPublishedVacancies).not.toHaveBeenCalled();
  });

  it("rota nova fora do ar (404): o painel avisa, sem Tentar de novo; o bloco Empresa fica com o pedido e responder continua", async () => {
    // O pedido de empresa ainda esperando o suporte (só a mensagem da pessoa).
    const open = openSupportRequestDetail();
    vi.mocked(getSupportRequest).mockResolvedValue({
      ...companySupportRequestDetail(),
      request: {
        ...open.request,
        requesterRole: "CONTRACTOR",
        requesterCapacity: "STORE_MEMBER",
        companyName: "Bar do Zé",
      },
      messages: open.messages,
    });
    vi.mocked(getCompanyPublishedVacancies).mockRejectedValue(apiError(404));
    vi.mocked(replySupportRequest).mockResolvedValue(companySupportRequestDetail());
    renderPage();
    const panel = await screen.findByRole("region", { name: "Vagas publicadas" });
    const alert = await within(panel).findByRole("alert");
    expect(alert).toHaveTextContent(
      "As vagas publicadas ainda não aparecem aqui. A conversa continua funcionando.",
    );
    expect(within(alert).queryByRole("button", { name: "Tentar de novo" })).toBeNull();

    const company = screen.getByRole("region", { name: "Empresa" });
    expect(company).toHaveTextContent("Bar do Zé");
    expect(company).toHaveTextContent("Abriu comoUsuário da loja");
    expect(company).not.toHaveTextContent("Razão social");

    expect(
      within(screen.getByRole("list", { name: "Mensagens" })).getAllByRole("listitem"),
    ).toHaveLength(1);
    fireEvent.change(replyBox(), { target: { value: "Oi!" } });
    fireEvent.click(sendButton());
    await waitFor(() => expect(replySupportRequest).toHaveBeenCalledTimes(1));
    expect(getUserRecentVacancies).not.toHaveBeenCalled();
  });

  it("falha de rede na rota nova: avisa com Tentar de novo, que busca de novo", async () => {
    vi.mocked(getSupportRequest).mockResolvedValue(companySupportRequestDetail());
    vi.mocked(getCompanyPublishedVacancies).mockRejectedValue(new Error("Network Error"));
    renderPage();
    const panel = await screen.findByRole("region", { name: "Vagas publicadas" });
    const alert = await within(panel).findByRole("alert");
    expect(alert).toHaveTextContent(
      "Não foi possível carregar as vagas desta empresa. A conversa continua funcionando.",
    );
    vi.mocked(getCompanyPublishedVacancies).mockResolvedValue(publishedVacancies());
    fireEvent.click(within(alert).getByRole("button", { name: "Tentar de novo" }));
    expect(await within(panel).findByText("Publicada por esta pessoa")).toBeInTheDocument();
    expect(within(panel).queryByRole("alert")).toBeNull();
  });
});
