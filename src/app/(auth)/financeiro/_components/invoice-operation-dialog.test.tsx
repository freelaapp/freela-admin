import "@testing-library/jest-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useParams: () => ({ id: "inv-123" }),
  useRouter: () => ({ push, replace: vi.fn() }),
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
  previewInvoiceOperation: vi.fn(),
  mergeInvoice: vi.fn(),
  cancelInvoice: vi.fn(),
}));

import { toast } from "sonner";
import { DETAIL, SUMMARY } from "@/modules/admin/application/billing.test-fixtures";
import {
  cancelInvoice,
  getAdminInvoice,
  getBillingSummary,
  mergeInvoice,
  previewInvoiceOperation,
  type AdminInvoiceDetail,
  type InvoiceOperationPreview,
  type InvoiceOperationResult,
  type InvoiceSide,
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

const networkError = () => new AxiosError("Network Error", "ERR_NETWORK");

const CANDIDATE = { id: "inv-39", number: "FAT-2026-000039", totalInCents: 120000, dueDate: "2026-10-19" };
const OTHER = { id: "inv-40", number: "FAT-2026-000040", totalInCents: 30000, dueDate: "2026-10-19" };

const withActions = (
  actions: Partial<AdminInvoiceDetail["actions"]>,
): AdminInvoiceDetail => ({ ...DETAIL, actions: { ...DETAIL.actions, ...actions } });

const AVAILABLE = withActions({
  merge: { enabled: true, reason: null, candidates: [CANDIDATE] },
  cancel: { enabled: true, reason: null },
});

const side = (over: Partial<InvoiceSide>): InvoiceSide => ({
  id: "inv-123",
  number: "FAT-2026-000123",
  status: "ISSUED",
  periodStart: "2026-10-09",
  periodEnd: "2026-10-15",
  dueDate: "2026-10-19",
  lineCount: 3,
  serviceCount: 2,
  totalInCents: 45000,
  ...over,
});

const EMPTIED = side({ status: "CANCELLED", lineCount: 0, serviceCount: 0, totalInCents: 0 });
const TARGET = side({ id: "inv-39", number: "FAT-2026-000039", lineCount: 5, serviceCount: 4, totalInCents: 120000 });

const MERGE_PREVIEW: InvoiceOperationPreview = {
  kind: "MERGE",
  allowed: true,
  blockers: [],
  source: { before: side({}), after: EMPTIED },
  // De propósito NÃO é a soma (165000): a tela só pode repetir o que a API mandou.
  target: { before: TARGET, after: { ...TARGET, lineCount: 8, serviceCount: 6, totalInCents: 164999 } },
  totalCalc: "FAT-2026-000039 R$ 1.200,00 + FAT-2026-000123 R$ 450,00 = R$ 1.649,99",
  effects: [
    "Os Pix de agora, das duas faturas, deixam de valer. Um novo é criado com R$ 1.649,99.",
    "A Nota de Débito é refeita com número novo. A antiga fica guardada.",
  ],
  expected: { sourceTotalInCents: 45000, sourceLineCount: 3, targetTotalInCents: 120000, targetLineCount: 5 },
};

const CANCEL_PREVIEW: InvoiceOperationPreview = {
  kind: "CANCEL",
  allowed: true,
  blockers: [],
  source: { before: side({}), after: EMPTIED },
  target: null,
  totalCalc: "FAT-2026-000123 R$ 450,00: cancelada, fica R$ 0,00",
  effects: ["O Pix desta fatura deixa de valer."],
  expected: { sourceTotalInCents: 45000, sourceLineCount: 3, targetTotalInCents: null, targetLineCount: null },
};

const result = (
  over: Partial<InvoiceOperationResult> = {},
): InvoiceOperationResult => ({
  status: "DONE",
  steps: [],
  sourceInvoice: { id: "inv-123", number: "FAT-2026-000123" },
  targetInvoice: { id: "inv-39", number: "FAT-2026-000039" },
  ...over,
});

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <InvoiceDetailPage />
    </QueryClientProvider>,
  );
}

const REASON = "Cliente pediu uma fatura só";
const actions = () => screen.findByRole("region", { name: "Ações" });
const dialog = () => screen.getByRole("dialog");
const typeReason = (text = REASON) =>
  fireEvent.change(within(dialog()).getByLabelText("Motivo (obrigatório)"), {
    target: { value: text },
  });
const confirm = (name: string) => within(dialog()).getByRole("button", { name });

async function open(button: "Juntar com outra fatura" | "Cancelar fatura") {
  fireEvent.click(within(await actions()).getByRole("button", { name: button }));
  return dialog();
}

/** Abre o diálogo de juntar com a prévia na tela e o motivo escrito. */
async function readyToMerge() {
  await open("Juntar com outra fatura");
  await within(dialog()).findByText(MERGE_PREVIEW.effects[0]);
  typeReason();
}

// Os dois arquivos da operação rodam no mesmo processo: sem isto sobra tela do teste anterior.
afterEach(cleanup);

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getAdminInvoice).mockResolvedValue(AVAILABLE);
  vi.mocked(getBillingSummary).mockResolvedValue(SUMMARY);
  vi.mocked(previewInvoiceOperation).mockImplementation(async (_id, input) =>
    input.kind === "MERGE" ? MERGE_PREVIEW : CANCEL_PREVIEW,
  );
  vi.mocked(mergeInvoice).mockResolvedValue(result());
  vi.mocked(cancelInvoice).mockResolvedValue(result({ targetInvoice: null }));
});

describe("Juntar e cancelar fatura — quando aparece", () => {
  it("API que está no ar (sem actions.merge/cancel): nenhum botão e nenhuma prévia", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(DETAIL);
    renderPage();

    const section = await actions();
    expect(within(section).queryByRole("button", { name: "Juntar com outra fatura" })).not.toBeInTheDocument();
    expect(within(section).queryByRole("button", { name: "Cancelar fatura" })).not.toBeInTheDocument();
    expect(section).not.toHaveTextContent(/Juntar|Cancelar fatura/);
    expect(previewInvoiceOperation).not.toHaveBeenCalled();
  });

  it("desabilitados pela API: botão cinza com o porquê embaixo", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(
      withActions({
        merge: { enabled: false, reason: "Não há outra fatura em aberto.", candidates: [] },
        cancel: { enabled: false, reason: "Só dá para fazer isso com fatura em aberto." },
      }),
    );
    renderPage();

    const section = await actions();
    expect(within(section).getByRole("button", { name: "Juntar com outra fatura" })).toBeDisabled();
    expect(within(section).getByRole("button", { name: "Cancelar fatura" })).toBeDisabled();
    expect(section).toHaveTextContent("Juntar com outra fatura: Não há outra fatura em aberto.");
    expect(section).toHaveTextContent("Cancelar fatura: Só dá para fazer isso com fatura em aberto.");
  });
});

describe("Juntar fatura", () => {
  it("mostra a prévia como a API mandou e envia o expected dela", async () => {
    renderPage();
    await open("Juntar com outra fatura");

    await within(dialog()).findByText(MERGE_PREVIEW.effects[0]);
    expect(previewInvoiceOperation).toHaveBeenCalledWith("inv-123", {
      kind: "MERGE",
      targetInvoiceId: "inv-39",
    });
    expect(dialog()).toHaveTextContent(MERGE_PREVIEW.effects[1]);
    expect(dialog()).toHaveTextContent(MERGE_PREVIEW.totalCalc);
    expect(dialog()).toHaveTextContent("R$ 1.649,99");
    expect(dialog()).not.toHaveTextContent("R$ 1.650,00");
    expect(dialog()).toHaveTextContent(
      "A loja não é avisada agora. Depois de pronto, clique em Reenviar cobrança: o Pix que ela recebeu não vale mais.",
    );
    expect(confirm("Juntar faturas")).toBeDisabled();
    typeReason(`  ${REASON}  `);
    fireEvent.click(confirm("Juntar faturas"));

    await waitFor(() => expect(mergeInvoice).toHaveBeenCalledTimes(1));
    expect(mergeInvoice).toHaveBeenCalledWith("inv-123", {
      requestId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      targetInvoiceId: "inv-39",
      reason: REASON,
      expected: MERGE_PREVIEW.expected,
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith(
      "Faturas juntadas. Clique em Reenviar cobrança na fatura FAT-2026-000039: o Pix que a loja recebeu não vale mais.",
      expect.objectContaining({ action: expect.objectContaining({ label: "Abrir fatura" }) }),
    );
  });

  it("com mais de uma candidata, só busca a prévia depois da escolha", async () => {
    vi.mocked(getAdminInvoice).mockResolvedValue(
      withActions({ merge: { enabled: true, reason: null, candidates: [CANDIDATE, OTHER] } }),
    );
    renderPage();
    await open("Juntar com outra fatura");

    expect(dialog()).toHaveTextContent("Escolha a fatura para ver a prévia.");
    expect(previewInvoiceOperation).not.toHaveBeenCalled();
    typeReason();
    expect(confirm("Juntar faturas")).toBeDisabled();
    fireEvent.change(within(dialog()).getByLabelText("Juntar em qual fatura"), {
      target: { value: "inv-40" },
    });
    await waitFor(() =>
      expect(previewInvoiceOperation).toHaveBeenCalledWith("inv-123", {
        kind: "MERGE",
        targetInvoiceId: "inv-40",
      }),
    );
  });

  it("prévia que não deixa: mostra o motivo, sem efeitos, e não envia", async () => {
    vi.mocked(previewInvoiceOperation).mockResolvedValue({
      ...MERGE_PREVIEW,
      allowed: false,
      blockers: [{ code: "NFSE_IN_FLIGHT", message: "A nota fiscal ainda está saindo na prefeitura." }],
      effects: [],
    });
    renderPage();
    await open("Juntar com outra fatura");

    await within(dialog()).findByText("A nota fiscal ainda está saindo na prefeitura.");
    expect(within(dialog()).getByRole("alert")).toHaveTextContent("Não dá para fazer agora");
    typeReason();
    expect(confirm("Juntar faturas")).toBeDisabled();
    expect(dialog()).not.toHaveTextContent("A loja não é avisada agora");

    vi.mocked(previewInvoiceOperation).mockResolvedValue(MERGE_PREVIEW);
    fireEvent.click(within(dialog()).getByRole("button", { name: "Atualizar prévia" }));
    await within(dialog()).findByText(MERGE_PREVIEW.effects[0]);
  });

  it("prévia com erro: a mensagem e o 'Tentar de novo'", async () => {
    vi.mocked(previewInvoiceOperation).mockRejectedValueOnce(
      apiError(404, "INVOICE_NOT_FOUND", "Fatura não encontrada."),
    );
    renderPage();
    await open("Juntar com outra fatura");

    await within(dialog()).findByText("Fatura não encontrada.");
    expect(within(dialog()).getByRole("alert")).toHaveTextContent("Fatura não encontrada.");
    typeReason();
    expect(confirm("Juntar faturas")).toBeDisabled();
    fireEvent.click(within(dialog()).getByRole("button", { name: "Tentar de novo" }));
    await within(dialog()).findByText(MERGE_PREVIEW.effects[0]);
  });

  it("clique duplo manda um pedido só", async () => {
    vi.mocked(mergeInvoice).mockReturnValue(new Promise(() => {}));
    renderPage();
    await readyToMerge();

    const button = confirm("Juntar faturas");
    fireEvent.click(button);
    fireEvent.click(button);

    await waitFor(() => expect(mergeInvoice).toHaveBeenCalledTimes(1));
  });

  it("queda de rede: a nova tentativa repete o requestId e o corpo, sem refazer a prévia", async () => {
    vi.mocked(mergeInvoice).mockRejectedValueOnce(networkError());
    renderPage();
    await readyToMerge();
    fireEvent.click(confirm("Juntar faturas"));

    await within(dialog()).findByText(
      "Não veio resposta do servidor. O pedido pode ter chegado: antes de repetir, confira o andamento na fatura.",
    );
    fireEvent.click(confirm("Juntar faturas"));
    await waitFor(() => expect(mergeInvoice).toHaveBeenCalledTimes(2));
    const [first, second] = vi.mocked(mergeInvoice).mock.calls;
    expect(second[1]).toEqual(first[1]);
    // A da abertura e a releitura da primeira confirmação; a repetição não relê.
    expect(previewInvoiceOperation).toHaveBeenCalledTimes(2);
  });

  it("a prévia mudou desde a abertura (mesmos números, outros efeitos): não envia e mostra a nova", async () => {
    const newEffects = ["A nota fiscal nº 55 será cancelada na prefeitura."];
    renderPage();
    await readyToMerge();
    vi.mocked(previewInvoiceOperation).mockResolvedValue({ ...MERGE_PREVIEW, effects: newEffects });
    fireEvent.click(confirm("Juntar faturas"));

    await within(dialog()).findByText(newEffects[0]);
    expect(within(dialog()).getByRole("alert")).toHaveTextContent(
      "A prévia mudou desde que você abriu. Confira o que vai acontecer agora e confirme de novo.",
    );
    expect(mergeInvoice).not.toHaveBeenCalled();
    await waitFor(() => expect(confirm("Juntar faturas")).toBeEnabled());
    fireEvent.click(confirm("Juntar faturas"));
    await waitFor(() => expect(mergeInvoice).toHaveBeenCalledTimes(1));
  });

  it("a releitura da confirmação falha: nada é enviado", async () => {
    renderPage();
    await readyToMerge();
    vi.mocked(previewInvoiceOperation).mockRejectedValueOnce(
      apiError(500, "X", "Não deu para calcular."),
    );
    fireEvent.click(confirm("Juntar faturas"));

    expect(await within(dialog()).findByRole("alert")).toHaveTextContent("Não deu para calcular.");
    expect(mergeInvoice).not.toHaveBeenCalled();
  });

  it("diz de quando é a prévia", async () => {
    renderPage();
    await readyToMerge();

    expect(dialog()).toHaveTextContent(/Fonte: prévia do servidor de \d{2}\/\d{2}.*\d{2}[:h]\d{2}/);
    expect(dialog()).not.toHaveTextContent("itens de agora");
  });

  it("sem resposta, fechar e reabrir: o mesmo corpo repete o requestId", async () => {
    vi.mocked(mergeInvoice).mockRejectedValueOnce(apiError(500, "X"));
    renderPage();
    await readyToMerge();
    fireEvent.click(confirm("Juntar faturas"));
    await within(dialog()).findByRole("alert");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Voltar" }));

    await readyToMerge();
    fireEvent.click(confirm("Juntar faturas"));
    await waitFor(() => expect(mergeInvoice).toHaveBeenCalledTimes(2));
    const [first, second] = vi.mocked(mergeInvoice).mock.calls;
    expect(second[1].requestId).toBe(first[1].requestId);
  });

  it("com resposta (desfeita), a nova tentativa igual é outro pedido", async () => {
    vi.mocked(mergeInvoice).mockResolvedValue(result({ status: "ABORTED" }));
    renderPage();
    await readyToMerge();
    fireEvent.click(confirm("Juntar faturas"));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    await readyToMerge();
    fireEvent.click(confirm("Juntar faturas"));
    await waitFor(() => expect(mergeInvoice).toHaveBeenCalledTimes(2));
    const [first, second] = vi.mocked(mergeInvoice).mock.calls;
    expect(second[1].requestId).not.toBe(first[1].requestId);
  });

  it("fatura mudou: busca a prévia de novo e a nova confirmação leva o expected e o requestId novos", async () => {
    const changed: InvoiceOperationPreview = {
      ...MERGE_PREVIEW,
      effects: ["Um novo Pix é criado com R$ 1.700,00."],
      expected: { ...MERGE_PREVIEW.expected, sourceTotalInCents: 50000 },
    };
    const message = "A fatura mudou desde que você abriu esta tela. Confira os números e confirme de novo.";
    // A fatura muda entre a releitura e o pedido.
    vi.mocked(mergeInvoice).mockImplementationOnce(async () => {
      vi.mocked(previewInvoiceOperation).mockResolvedValue(changed);
      throw apiError(409, "INVOICE_CHANGED", message);
    });
    renderPage();
    await readyToMerge();
    fireEvent.click(confirm("Juntar faturas"));

    await within(dialog()).findByText(changed.effects[0]);
    expect(dialog()).toHaveTextContent(message);
    // Nada é reenviado sozinho: a pessoa confirma de novo.
    expect(mergeInvoice).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(confirm("Juntar faturas")).toBeEnabled());
    fireEvent.click(confirm("Juntar faturas"));
    await waitFor(() => expect(mergeInvoice).toHaveBeenCalledTimes(2));
    const [first, second] = vi.mocked(mergeInvoice).mock.calls;
    expect(second[1].expected).toEqual(changed.expected);
    expect(second[1].requestId).not.toBe(first[1].requestId);
  });

  it("chave desligada no meio: avisa com o texto da API (não o do faturamento)", async () => {
    const message = "Juntar e cancelar fatura está desligado no servidor.";
    vi.mocked(mergeInvoice).mockRejectedValueOnce(apiError(404, "FEATURE_DISABLED", message));
    renderPage();
    await readyToMerge();
    vi.mocked(getAdminInvoice).mockResolvedValue(DETAIL);
    fireEvent.click(confirm("Juntar faturas"));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it.each([
    [
      "RUNNING",
      [{ key: "NFSE_CANCEL", label: "Cancelando as notas na prefeitura", state: "NOW", detail: null }],
      "info",
      "Pedido registrado. A operação está em andamento.",
      "A prefeitura costuma levar alguns minutos por nota. Pode fechar esta tela: o sistema continua sozinho. As faturas seguem como estão até ela responder.",
    ],
    [
      "ATTENTION",
      [{ key: "PIX", label: "Pix antigo cancelado", state: "FAILED", detail: "A Woovi não respondeu." }],
      "warning",
      "A operação parou e precisa de atenção.",
      "A Woovi não respondeu.",
    ],
    [
      "ABORTED",
      [{ key: "UNDO", label: "Desfazendo a operação", state: "DONE", detail: "A fatura foi paga. Nada foi juntado." }],
      "error",
      "A operação foi desfeita.",
      "A fatura foi paga. Nada foi juntado.",
    ],
  ] as const)("resposta %s: não diz que juntou", async (status, steps, kind, title, description) => {
    vi.mocked(mergeInvoice).mockResolvedValue(result({ status, steps: [...steps] }));
    renderPage();
    await readyToMerge();
    fireEvent.click(confirm("Juntar faturas"));

    await waitFor(() =>
      expect(toast[kind]).toHaveBeenCalledWith(title, expect.objectContaining({ description })),
    );
    expect(toast.success).not.toHaveBeenCalled();
  });
});

describe("Cancelar fatura", () => {
  it("confirmação, aviso fixo e corpo sem destino", async () => {
    renderPage();
    await open("Cancelar fatura");

    await within(dialog()).findByText(CANCEL_PREVIEW.effects[0]);
    expect(dialog()).toHaveAccessibleName("Cancelar a fatura FAT-2026-000123?");
    expect(dialog()).toHaveTextContent("Os serviços voltam para a próxima fatura.");
    expect(dialog()).toHaveTextContent(
      "A loja não é avisada agora. O Pix que ela recebeu não vale mais; a próxima fatura chega com outro.",
    );
    expect(previewInvoiceOperation).toHaveBeenCalledWith("inv-123", { kind: "CANCEL" });
    expect(within(dialog()).queryByRole("button", { name: "Cancelar" })).not.toBeInTheDocument();
    typeReason();
    fireEvent.click(confirm("Cancelar fatura"));

    await waitFor(() =>
      expect(cancelInvoice).toHaveBeenCalledWith("inv-123", {
        requestId: expect.any(String),
        reason: REASON,
        expected: CANCEL_PREVIEW.expected,
      }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Fatura FAT-2026-000123 cancelada. Os serviços voltam para a próxima fatura.",
      ),
    );
  });

  it("fatura sem serviço (só mensalidade): fala em itens", async () => {
    vi.mocked(previewInvoiceOperation).mockResolvedValue({
      ...CANCEL_PREVIEW,
      source: { before: side({ serviceCount: 0 }), after: EMPTIED },
    });
    renderPage();
    await open("Cancelar fatura");
    await within(dialog()).findByText(CANCEL_PREVIEW.effects[0]);
    expect(dialog()).toHaveTextContent("Os itens voltam para a próxima fatura.");
    expect(dialog()).not.toHaveTextContent("Os serviços voltam");
    typeReason();
    fireEvent.click(confirm("Cancelar fatura"));

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Fatura FAT-2026-000123 cancelada. Os itens voltam para a próxima fatura.",
      ),
    );
  });

  it("'Voltar' fecha sem enviar", async () => {
    renderPage();
    await open("Cancelar fatura");
    fireEvent.click(within(dialog()).getByRole("button", { name: "Voltar" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(cancelInvoice).not.toHaveBeenCalled();
  });
});
