import "@testing-library/jest-dom";
import { focusManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "inv-123" }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock("sonner", () => ({
  toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() },
}));
vi.mock("@/modules/auth/application/use-area-guard", () => ({
  useAreaGuard: () => ({ isChecking: false, allowed: true }),
}));
vi.mock("@/modules/admin/infrastructure/billing-api", () => ({
  getAdminInvoice: vi.fn(),
  getBillingSummary: vi.fn(),
  downloadAdminInvoicePdf: vi.fn(),
  downloadAdminInvoiceChargePdf: vi.fn(),
  downloadAdminInvoiceDebitNotePdf: vi.fn(),
  retryInvoiceOperation: vi.fn(),
  abandonInvoiceOperation: vi.fn(),
  closeInvoiceOperation: vi.fn(),
  resendInvoice: vi.fn(),
  issueSecondCopy: vi.fn(),
  markInvoicePaid: vi.fn(),
  reissueInvoiceNfse: vi.fn(),
}));

import { toast } from "sonner";
import { DETAIL, SUMMARY } from "@/modules/admin/application/billing.test-fixtures";
import {
  abandonInvoiceOperation,
  closeInvoiceOperation,
  getAdminInvoice,
  getBillingSummary,
  issueSecondCopy,
  markInvoicePaid,
  reissueInvoiceNfse,
  resendInvoice,
  retryInvoiceOperation,
  type AdminInvoiceDetail,
  type InvoiceOperationView,
} from "@/modules/admin/infrastructure/billing-api";
import InvoiceDetailPage from "../faturas/[id]/page";

function apiError(status: number, code: string, message = code): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("falhou", String(status), config, null, {
    status,
    statusText: "",
    headers: {},
    config,
    data: { error: { code, message } },
  });
}

// Rótulos inventados de propósito: a tela só pode repetir os que a API manda.
const operation = (over: Partial<InvoiceOperationView> = {}): InvoiceOperationView => ({
  id: "op-1",
  kind: "MERGE",
  status: "RUNNING",
  statusLabel: "Em andamento (da API)",
  steps: [
    { key: "NFSE_CANCEL", label: "Notas saindo (da API)", state: "DONE", detail: null },
    { key: "PIX", label: "Pix saindo (da API)", state: "NOW", detail: null },
    { key: "LEDGER", label: "Serviços (da API)", state: "WAITING", detail: null },
  ],
  sourceInvoice: { id: "inv-123", number: "FAT-2026-000123" },
  targetInvoice: { id: "inv-39", number: "FAT-2026-000039" },
  requestedBy: "Fulana",
  reason: "Cliente pediu uma fatura só",
  createdAt: "2026-10-16T17:32:00.000Z",
  finishedAt: null,
  canRetry: false,
  canAbandon: false,
  canClose: false,
  ...over,
});

const withOperation = (
  over: Partial<InvoiceOperationView> = {},
  detail: Partial<AdminInvoiceDetail> = {},
): AdminInvoiceDetail => ({ ...DETAIL, operation: operation(over), mergedInto: null, ...detail });

const DONE = { status: "DONE" as const, statusLabel: "Concluída" };
const ATTENTION = { status: "ATTENTION" as const, statusLabel: "Precisa de atenção" };

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <InvoiceDetailPage />
    </QueryClientProvider>,
  );
}

const block = () => screen.findByRole("region", { name: "Andamento da operação" });
const dialog = () => screen.getByRole("dialog");
const REASON = "Conferido com a loja";
const typeReason = () =>
  fireEvent.change(within(dialog()).getByLabelText("Motivo (obrigatório)"), {
    target: { value: REASON },
  });
const inDialog = (name: string) => within(dialog()).getByRole("button", { name });

afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAdminInvoice).mockResolvedValue(withOperation());
  vi.mocked(getBillingSummary).mockResolvedValue(SUMMARY);
});

describe("Andamento da operação", () => {
  it("sem operação (ou API anterior): a tela é a de hoje", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(DETAIL);
    renderPage();

    await screen.findByRole("region", { name: "Ações" });
    expect(screen.queryByRole("region", { name: "Andamento da operação" })).not.toBeInTheDocument();
    expect(screen.queryByText(/foi juntada/)).not.toBeInTheDocument();
  });

  it("mostra situação, passos e textos como a API mandou, com quem pediu e o motivo", async () => {
    renderPage();

    const section = await block();
    expect(section).toHaveTextContent("Em andamento (da API)");
    const items = within(section).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      "Notas saindo (da API)Feito",
      "Pix saindo (da API)Agora",
      "Serviços (da API)Falta",
    ]);
    expect(section).toHaveTextContent("Pedido por Fulana em 16/10");
    expect(section).toHaveTextContent('Motivo: "Cliente pediu uma fatura só"');
    expect(within(section).queryByRole("button")).not.toBeInTheDocument();
  });

  it("aponta para a outra fatura (a desta página fica sem link)", async () => {
    renderPage();

    const section = await block();
    expect(within(section).getByRole("link", { name: "FAT-2026-000039" })).toHaveAttribute(
      "href",
      "/financeiro/faturas/inv-39",
    );
    expect(within(section).queryByRole("link", { name: "FAT-2026-000123" })).not.toBeInTheDocument();
    expect(section).toHaveTextContent("Juntar a fatura FAT-2026-000123 na FAT-2026-000039");
  });

  it("fatura juntada: aviso com o link da fatura que ficou", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(
      withOperation(DONE, { mergedInto: { id: "inv-39", number: "FAT-2026-000039" } }),
    );
    renderPage();

    const notice = await screen.findByTestId("merged-into");
    expect(notice).toHaveTextContent("Esta fatura foi juntada à fatura FAT-2026-000039. Nada a pagar aqui.");
    expect(within(notice).getByRole("link")).toHaveAttribute("href", "/financeiro/faturas/inv-39");
  });

  it("cancelamento parado: o detalhe do passo aparece e a situação desconhecida não quebra a tela", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(
      withOperation({
        kind: "CANCEL",
        targetInvoice: null,
        ...ATTENTION,
        steps: [
          { key: "NOVO_PASSO", label: "Passo novo", state: "OUTRO", detail: null },
          { key: "PIX", label: "Pix antigo cancelado", state: "FAILED", detail: "A Woovi não respondeu." },
        ],
      }),
    );
    renderPage();

    const section = await block();
    expect(section).toHaveTextContent("Cancelar a fatura FAT-2026-000123");
    expect(section).toHaveTextContent("Passo novo");
    expect(section).toHaveTextContent("Parou aqui");
    expect(section).toHaveTextContent("A Woovi não respondeu.");
  });

  it("esperando a prefeitura: diz que pode fechar a tela", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(
      withOperation({
        steps: [{ key: "NFSE_CANCEL", label: "Cancelando", state: "NOW", detail: null }],
      }),
    );
    renderPage();

    expect(await block()).toHaveTextContent("A prefeitura costuma levar alguns minutos por nota.");
  });
});

describe("Tentar de novo, desistir e encerrar", () => {
  const ALL = [
    ["Tentar de novo", "canRetry", retryInvoiceOperation],
    ["Desistir da operação", "canAbandon", abandonInvoiceOperation],
    ["Encerrar com pendência", "canClose", closeInvoiceOperation],
  ] as const;

  it.each(ALL)("%s: só aparece com %s e envia o motivo", async (label, flag, call) => {
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation({ ...ATTENTION, [flag]: true }));
    vi.mocked(call).mockResolvedValue(operation(DONE));
    renderPage();

    const section = await block();
    expect(within(section).getAllByRole("button").map((b) => b.textContent)).toEqual([label]);
    fireEvent.click(within(section).getByRole("button", { name: label }));
    expect(inDialog(label)).toBeDisabled();
    typeReason();
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation(DONE));
    fireEvent.click(inDialog(label));
    fireEvent.click(inDialog("Enviando..."));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(call).toHaveBeenCalledTimes(1);
    expect(call).toHaveBeenCalledWith("op-1", { reason: REASON });
    // Relido: o bloco mostra o que a API diz agora.
    await waitFor(async () => expect(await block()).toHaveTextContent("Concluída"));
  });

  it("textos de confirmação do contrato", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(
      withOperation({ ...ATTENTION, canAbandon: true, canClose: true }),
    );
    renderPage();
    const section = await block();

    fireEvent.click(within(section).getByRole("button", { name: "Desistir da operação" }));
    expect(dialog()).toHaveTextContent(
      "As faturas continuam separadas. Se alguma nota já foi cancelada, sai outra igual, com número novo.",
    );
    fireEvent.click(inDialog("Voltar"));
    fireEvent.click(within(section).getByRole("button", { name: "Encerrar com pendência" }));
    expect(dialog()).toHaveTextContent(
      "Nada mais será feito sozinho nesta fatura. Escreva o que ficou para resolver.",
    );
  });

  it("recusa da API: mostra a mensagem dela, relê e trava o que deixou de valer", async () => {
    const message = "As faturas já foram juntadas. Não dá mais para desistir.";
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation({ canAbandon: true }));
    vi.mocked(abandonInvoiceOperation).mockRejectedValue(
      apiError(409, "OPERATION_PAST_NO_RETURN", message),
    );
    renderPage();
    fireEvent.click(within(await block()).getByRole("button", { name: "Desistir da operação" }));
    typeReason();
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation({ canAbandon: false }));
    fireEvent.click(inDialog("Desistir da operação"));

    expect(await within(dialog()).findByRole("alert")).toHaveTextContent(message);
    await waitFor(() => expect(inDialog("Desistir da operação")).toBeDisabled());
    expect(dialog()).toHaveTextContent("Esta opção não vale mais. Feche e confira o andamento.");
  });

  it("sem resposta do servidor: avisa que o pedido pode ter chegado", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation({ ...ATTENTION, canRetry: true }));
    vi.mocked(retryInvoiceOperation).mockRejectedValue(new AxiosError("Network Error", "ERR_NETWORK"));
    renderPage();
    fireEvent.click(within(await block()).getByRole("button", { name: "Tentar de novo" }));
    typeReason();
    fireEvent.click(inDialog("Tentar de novo"));

    expect(await within(dialog()).findByRole("alert")).toHaveTextContent(
      "Não veio resposta do servidor. O pedido pode ter chegado: confira o andamento antes de repetir.",
    );
    await waitFor(() => expect(getAdminInvoice).toHaveBeenCalledTimes(2));
  });

  it("chave desligada: avisa com o texto da API e fecha", async () => {
    const message = "Juntar e cancelar fatura está desligado no servidor.";
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation({ ...ATTENTION, canRetry: true }));
    vi.mocked(retryInvoiceOperation).mockRejectedValue(apiError(404, "FEATURE_DISABLED", message));
    renderPage();
    fireEvent.click(within(await block()).getByRole("button", { name: "Tentar de novo" }));
    typeReason();
    fireEvent.click(inDialog("Tentar de novo"));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("continua parada: avisa com o motivo, sem dizer que concluiu", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation({ ...ATTENTION, canRetry: true }));
    vi.mocked(retryInvoiceOperation).mockResolvedValue(
      operation({
        ...ATTENTION,
        steps: [{ key: "PIX", label: "Pix", state: "FAILED", detail: "A Woovi não respondeu." }],
      }),
    );
    renderPage();
    fireEvent.click(within(await block()).getByRole("button", { name: "Tentar de novo" }));
    typeReason();
    fireEvent.click(inDialog("Tentar de novo"));

    await waitFor(() =>
      expect(toast.warning).toHaveBeenCalledWith(
        "A operação parou e precisa de atenção.",
        expect.objectContaining({ description: "A Woovi não respondeu." }),
      ),
    );
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("consulta de tempos em tempos", () => {
  const show = (state: "visible" | "hidden") => {
    Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
    window.dispatchEvent(new Event("visibilitychange"));
  };
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  const reads = () => vi.mocked(getAdminInvoice).mock.calls.length;

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    show("visible");
    focusManager.setFocused(undefined);
    vi.useRealTimers();
  });

  it("RUNNING e aba visível: relê a cada 5 s; escondida não; volta ao aparecer; para quando termina", async () => {
    renderPage();
    await wait(10);
    expect(reads()).toBe(1);
    await wait(5000);
    expect(reads()).toBe(2);
    await wait(5000);
    expect(reads()).toBe(3);

    act(() => show("hidden"));
    await wait(30000);
    expect(reads()).toBe(3);

    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation(DONE));
    act(() => show("visible"));
    await wait(10);
    expect(screen.getByRole("region", { name: "Andamento da operação" })).toHaveTextContent("Concluída");
    // A volta relê; o fim da operação relê mais uma vez o que depende da fatura.
    const settled = reads();
    await wait(60000);
    act(() => show("hidden"));
    act(() => show("visible"));
    await wait(60000);
    expect(reads()).toBe(settled);
  });

  it("juntada que fica pronta pela releitura avisa que é preciso reenviar", async () => {
    renderPage();
    await wait(10);
    expect(toast.success).not.toHaveBeenCalled();
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation(DONE));
    await wait(5000);
    await wait(10);

    expect(toast.success).toHaveBeenCalledTimes(1);
    expect(toast.success).toHaveBeenCalledWith(
      "Faturas juntadas. Clique em Reenviar cobrança na fatura FAT-2026-000039: o Pix que a loja recebeu não vale mais.",
      expect.objectContaining({ action: expect.objectContaining({ label: "Abrir fatura" }) }),
    );
  });

  it("desfeita vista pela releitura, com o Pix já mexido: avisa do reenvio", async () => {
    renderPage();
    await wait(10);
    vi.mocked(getAdminInvoice).mockResolvedValue(
      withOperation({
        status: "ABORTED",
        steps: [{ key: "PIX", label: "Pix", state: "DONE", detail: null }],
      }),
    );
    await wait(5000);
    await wait(10);

    expect(toast.warning).toHaveBeenCalledWith(
      "A operação foi desfeita.",
      expect.objectContaining({
        description:
          "O Pix que a loja recebeu pode não valer mais. Clique em Reenviar cobrança nas faturas que seguem em aberto.",
      }),
    );
  });

  it.each(["ATTENTION", "DONE", "ABORTED", "CLOSED"] as const)("%s não consulta", async (status) => {
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation({ status }));
    renderPage();
    await wait(10);
    await wait(60000);
    expect(reads()).toBe(1);
  });

  it("uma consulta que falha não apaga a tela e a próxima tenta de novo", async () => {
    renderPage();
    await wait(10);
    vi.mocked(getAdminInvoice).mockRejectedValue(apiError(500, "X", "caiu"));
    // A leitura dos 5 s e as duas repetições dela (1 s e 2 s depois).
    await wait(8100);
    expect(screen.getByRole("region", { name: "Andamento da operação" })).toBeInTheDocument();
    expect(screen.getByText(/Não deu para atualizar agora/)).toBeInTheDocument();
    const failed = reads();
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation());
    await wait(5000);
    expect(reads()).toBeGreaterThan(failed);
    expect(screen.queryByText(/Não deu para atualizar agora/)).not.toBeInTheDocument();
  });
});

describe("juntada pronta: a cobrança tem de ser reenviada", () => {
  const NOTICE = "Reenvie a cobrança na fatura FAT-2026-000123: o Pix que a loja recebeu não vale mais.";
  const TOAST =
    "Faturas juntadas. Clique em Reenviar cobrança na fatura FAT-2026-000039: o Pix que a loja recebeu não vale mais.";
  /** A tela é a da fatura que ficou. */
  const onTarget = (over: Partial<InvoiceOperationView> = {}, detail: Partial<AdminInvoiceDetail> = {}) =>
    withOperation(
      {
        ...DONE,
        sourceInvoice: { id: "inv-40", number: "FAT-2026-000040" },
        targetInvoice: { id: "inv-123", number: "FAT-2026-000123" },
        createdAt: "2026-10-21T12:00:00.000Z",
        finishedAt: "2026-10-21T12:05:00.000Z",
        ...over,
      },
      detail,
    );

  it("na fatura que ficou: aviso fixo com o botão que abre o reenvio", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(onTarget());
    renderPage();

    const section = await block();
    expect(section).toHaveTextContent(NOTICE);
    fireEvent.click(within(section).getByRole("button", { name: "Reenviar cobrança" }));
    expect(dialog()).toHaveAccessibleName(/Reenviar a cobrança de/);
  });

  it("na fatura que foi juntada: aponta para a outra", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation(DONE));
    renderPage();

    const section = await block();
    expect(section).toHaveTextContent(
      "Se a cobrança ainda não foi reenviada, reenvie na fatura FAT-2026-000039: o Pix que a loja recebeu não vale mais.",
    );
    expect(within(section).queryByRole("button")).not.toBeInTheDocument();
  });

  it.each([
    ["já reenviada depois de pronta", onTarget({ finishedAt: "2026-10-20T10:00:00.000Z" })],
    ["paga", onTarget({}, { invoice: { ...DETAIL.invoice, status: "PAID" } })],
    ["cancelamento", onTarget({ kind: "CANCEL", targetInvoice: null })],
    ["ainda em andamento", onTarget({ status: "RUNNING" })],
  ])("sem aviso: %s", async (_name, data) => {
    vi.mocked(getAdminInvoice).mockResolvedValue(data);
    renderPage();

    expect(await block()).not.toHaveTextContent(/[Rr]eenvie/);
  });

  it("'Tentar de novo' que conclui a juntada manda reenviar", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation({ ...ATTENTION, canRetry: true }));
    vi.mocked(retryInvoiceOperation).mockResolvedValue(operation(DONE));
    renderPage();
    fireEvent.click(within(await block()).getByRole("button", { name: "Tentar de novo" }));
    typeReason();
    fireEvent.click(inDialog("Tentar de novo"));

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        TOAST,
        expect.objectContaining({ action: expect.objectContaining({ label: "Abrir fatura" }) }),
      ),
    );
    expect(toast.success).not.toHaveBeenCalledWith("Operação concluída.");
  });
});

describe("desistir depois que o Pix já foi mexido", () => {
  const WARN = "O Pix que a loja recebeu pode não valer mais: depois de desistir, clique em Reenviar cobrança nas duas faturas.";
  const AFTER = "O Pix que a loja recebeu pode não valer mais. Clique em Reenviar cobrança nas faturas que seguem em aberto.";
  const steps = (pix: "DONE" | "NOW" | "FAILED" | "WAITING" | "SKIPPED") => [
    { key: "PIX", label: "Pix antigo cancelado", state: pix, detail: null },
  ];
  const undone = (over: Partial<InvoiceOperationView> = {}) =>
    operation({
      status: "ABORTED",
      statusLabel: "Desfeita",
      finishedAt: "2026-10-21T12:05:00.000Z",
      steps: [
        ...steps("FAILED"),
        { key: "UNDO", label: "Desfazendo", state: "DONE", detail: "Nada foi juntado." },
      ],
      ...over,
    });
  const abandon = async () => {
    fireEvent.click(within(await block()).getByRole("button", { name: "Desistir da operação" }));
    typeReason();
    fireEvent.click(inDialog("Desistir da operação"));
  };

  it.each(["DONE", "NOW", "FAILED"] as const)("Pix %s: a confirmação avisa do reenvio", async (pix) => {
    vi.mocked(getAdminInvoice).mockResolvedValue(
      withOperation({ ...ATTENTION, canAbandon: true, steps: steps(pix) }),
    );
    renderPage();
    fireEvent.click(within(await block()).getByRole("button", { name: "Desistir da operação" }));

    expect(dialog()).toHaveTextContent(WARN);
  });

  it("antes do Pix: a confirmação não fala de reenvio", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(
      withOperation({ ...ATTENTION, canAbandon: true, steps: steps("WAITING") }),
    );
    renderPage();
    fireEvent.click(within(await block()).getByRole("button", { name: "Desistir da operação" }));

    expect(dialog()).not.toHaveTextContent("Reenviar cobrança");
  });

  it("desfeita na hora: o aviso fala do reenvio e não repete o 'Nada foi' da API", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation({ ...ATTENTION, canAbandon: true }));
    vi.mocked(abandonInvoiceOperation).mockResolvedValue(undone());
    renderPage();
    await abandon();

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Operação desfeita.",
        // O mesmo id do aviso da releitura: não empilham.
        expect.objectContaining({ id: "invoice-undone-op-1", description: AFTER }),
      ),
    );
  });

  it("ainda desfazendo: já avisa que vai precisar reenviar", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation({ ...ATTENTION, canAbandon: true }));
    vi.mocked(abandonInvoiceOperation).mockResolvedValue(operation({ status: "RUNNING" }));
    renderPage();
    await abandon();

    await waitFor(() =>
      expect(toast.info).toHaveBeenCalledWith(
        "Pedido registrado. A operação está sendo desfeita.",
        expect.objectContaining({ id: "invoice-undone-op-1", description: AFTER }),
      ),
    );
  });

  it("desfeita sem ter sido pedida: mantém o motivo da API e acrescenta o reenvio", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation({ ...ATTENTION, canRetry: true }));
    vi.mocked(retryInvoiceOperation).mockResolvedValue(undone());
    renderPage();
    fireEvent.click(within(await block()).getByRole("button", { name: "Tentar de novo" }));
    typeReason();
    fireEvent.click(inDialog("Tentar de novo"));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "A operação foi desfeita.",
        expect.objectContaining({
          id: "invoice-undone-op-1",
          description: `Nada foi juntado. ${AFTER}`,
        }),
      ),
    );
  });

  it("desfeita com a fatura em aberto: aviso fixo com o botão de reenvio", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation(undone()));
    renderPage();

    const section = await block();
    expect(section).toHaveTextContent(
      "Reenvie a cobrança da fatura FAT-2026-000123: o Pix que a loja recebeu pode não valer mais.",
    );
    expect(within(section).getByRole("button", { name: "Reenviar cobrança" })).toBeInTheDocument();
  });

  it("desfeita antes do Pix: sem aviso", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(withOperation(undone({ steps: steps("SKIPPED") })));
    renderPage();

    expect(await block()).not.toHaveTextContent(/[Rr]eenvie/);
  });
});

describe("releitura que falha em fatura sem operação", () => {
  it("é a tela de erro de hoje, sem o aviso de última leitura", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(DETAIL);
    vi.mocked(resendInvoice).mockResolvedValue({ channels: {} } as never);
    renderPage();
    fireEvent.click(
      within(await screen.findByRole("region", { name: "Ações" })).getByRole("button", {
        name: "Reenviar cobrança",
      }),
    );
    typeReason();
    vi.mocked(getAdminInvoice).mockRejectedValue(apiError(403, "FORBIDDEN"));
    fireEvent.click(inDialog("Reenviar por push e e-mail"));

    expect(await screen.findByText("Não conseguimos carregar a fatura.")).toBeInTheDocument();
    expect(screen.queryByText(/Não deu para atualizar agora/)).not.toBeInTheDocument();
  });
});

describe("outros botões recusados durante a operação", () => {
  const message =
    "Já existe uma operação em andamento nesta empresa, pedida por Fulana às 14h32. Espere terminar.";
  const busy = () => apiError(409, "INVOICE_OPERATION_IN_PROGRESS", message);
  const action = async (name: string) =>
    fireEvent.click(within(await screen.findByRole("region", { name: "Ações" })).getByRole("button", { name }));

  it.each([
    ["Reenviar cobrança", "Reenviar por push e e-mail", resendInvoice],
    ["Gerar 2ª via do Pix", "Gerar novo código", issueSecondCopy],
    ["Dar baixa manual", /^Dar baixa de/, markInvoicePaid],
  ] as const)("%s mostra o motivo que a API mandou", async (button, submit, call) => {
    vi.mocked(getAdminInvoice).mockResolvedValue(
      withOperation({}, { actions: { ...DETAIL.actions, secondCopy: { enabled: true, reason: null } } }),
    );
    vi.mocked(call).mockRejectedValue(busy());
    renderPage();
    await action(button);
    typeReason();
    fireEvent.click(within(dialog()).getByRole("button", { name: submit }));

    expect(await within(dialog()).findByRole("alert")).toHaveTextContent(message);
  });

  it("Reemitir nota mostra o motivo que a API mandou", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue({
      ...withOperation(),
      actions: { ...DETAIL.actions, nfseReissue: { enabled: true, reason: null } },
    });
    vi.mocked(reissueInvoiceNfse).mockRejectedValue(busy());
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Reemitir nota" }));
    typeReason();
    fireEvent.click(inDialog("Reemitir nota"));

    expect(await within(dialog()).findByRole("alert")).toHaveTextContent(message);
  });
});
