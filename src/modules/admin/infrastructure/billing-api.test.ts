import { AxiosError, AxiosHeaders } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));

vi.mock("@/modules/shared/infrastructure/authed-client", () => ({
  createAuthedClient: () => ({ get, post }),
}));

import {
  cancelInvoice,
  mergeInvoice,
  retryInvoiceOperation,
  abandonInvoiceOperation,
  closeInvoiceOperation,
  previewInvoiceOperation,
  billingErrorOf,
  closeInvoiceNow,
  createBillingAdjustment,
  downloadAdminInvoiceChargePdf,
  downloadAdminInvoiceDebitNotePdf,
  downloadAdminInvoiceDebitNoteVersionPdf,
  downloadAdminInvoicePdf,
  getAdminInvoice,
  getBillingSummary,
  issueSecondCopy,
  listAdminInvoices,
  markInvoicePaid,
  refreshInvoiceDebitNote,
  reissueInvoiceNfse,
  resendInvoice,
  waiveInvoiceBlock,
} from "./billing-api";

function axiosError(status: number, data: unknown): AxiosError {
  const config = { headers: new AxiosHeaders() };
  return new AxiosError("falhou", String(status), config, null, {
    status,
    statusText: "",
    headers: {},
    config,
    data,
  });
}

describe("billing-api", () => {
  beforeEach(() => {
    get.mockReset().mockResolvedValue({ data: { data: { ok: true } } });
    post.mockReset().mockResolvedValue({ data: { data: { ok: true } } });
  });

  it("lista com situação, ciclo, busca e período (sem mandar filtro vazio)", async () => {
    get.mockResolvedValueOnce({
      data: {
        data: [{ id: "inv-1" }],
        meta: { page: 2, pageSize: 20, total: 21, hasMore: false },
      },
    });

    const result = await listAdminInvoices({
      situation: "VENCIDA",
      mode: "INVOICED_7",
      search: " 12.345.678/0001-90 ",
      closedFrom: "2026-10-01",
      closedTo: "",
      page: 2,
    });

    expect(get).toHaveBeenCalledWith("/billing/invoices", {
      params: {
        situation: "VENCIDA",
        mode: "INVOICED_7",
        search: "12.345.678/0001-90",
        closedFrom: "2026-10-01",
        page: 2,
      },
    });
    expect(result).toEqual({
      items: [{ id: "inv-1" }],
      page: 2,
      pageSize: 20,
      total: 21,
      hasMore: false,
    });
  });

  it("detalhe, PDF (blob), reenviar, 2ª via, baixa, liberar, ajuste, fechar agora, resumo", async () => {
    await expect(getAdminInvoice("inv 1")).resolves.toEqual({ ok: true, nfse: null });
    expect(get).toHaveBeenLastCalledWith("/billing/invoices/inv%201");

    const pdf = new Blob(["%PDF"], { type: "application/pdf" });
    get.mockResolvedValueOnce({ data: pdf });
    await expect(downloadAdminInvoicePdf("inv-1")).resolves.toBe(pdf);
    expect(get).toHaveBeenLastCalledWith("/billing/invoices/inv-1/pdf", { responseType: "blob" });

    // AD-D (api #629): Cobrança e Nota de Débito da fatura, com o token.
    get.mockResolvedValueOnce({ data: pdf });
    await expect(downloadAdminInvoiceChargePdf("inv-1")).resolves.toBe(pdf);
    expect(get).toHaveBeenLastCalledWith("/billing/invoices/inv-1/charge.pdf", { responseType: "blob" });
    get.mockResolvedValueOnce({ data: pdf });
    await expect(downloadAdminInvoiceDebitNotePdf("inv-1")).resolves.toBe(pdf);
    expect(get).toHaveBeenLastCalledWith("/billing/invoices/inv-1/debit-note.pdf", { responseType: "blob" });

    await resendInvoice("inv-1", { reason: " Cliente pediu ", channels: ["email"] });
    expect(post).toHaveBeenLastCalledWith("/billing/invoices/inv-1/resend", {
      reason: "Cliente pediu",
      channels: ["email"],
    });

    await issueSecondCopy("inv-1", { reason: "Código expirou" });
    expect(post).toHaveBeenLastCalledWith("/billing/invoices/inv-1/charges", {
      reason: "Código expirou",
    });

    await markInvoicePaid("inv-1", {
      reason: "Transferência recebida",
      paidAt: "2026-10-20",
      amountInCents: 124860,
    });
    expect(post).toHaveBeenLastCalledWith("/billing/invoices/inv-1/mark-paid", {
      reason: "Transferência recebida",
      paidAt: "2026-10-20",
      amountInCents: 124860,
    });

    await waiveInvoiceBlock("inv-1", { reason: "Cliente vai pagar amanhã", until: "2026-10-25" });
    expect(post).toHaveBeenLastCalledWith("/billing/invoices/inv-1/waive-block", {
      reason: "Cliente vai pagar amanhã",
      until: "2026-10-25",
    });

    await createBillingAdjustment("owner 1", {
      direction: "CREDIT",
      amountInCents: 4860,
      reason: "Desconto combinado",
      vacancyId: "",
      requestId: "7d3c1b9e-2f4a-4c1e-9b7a-1a2b3c4d5e6f",
    });
    expect(post).toHaveBeenLastCalledWith("/billing/contractors/owner%201/adjustments", {
      direction: "CREDIT",
      amountInCents: 4860,
      reason: "Desconto combinado",
      requestId: "7d3c1b9e-2f4a-4c1e-9b7a-1a2b3c4d5e6f",
    });

    await closeInvoiceNow("owner-1", { reason: "Fim do contrato" });
    expect(post).toHaveBeenLastCalledWith("/billing/contractors/owner-1/close-now", {
      reason: "Fim do contrato",
    });

    await getBillingSummary();
    expect(get).toHaveBeenLastCalledWith("/billing/summary", { params: {} });
    await getBillingSummary({ period: "custom", from: "2026-10-01", to: "2026-10-31" });
    expect(get).toHaveBeenLastCalledWith("/billing/summary", {
      params: { period: "custom", from: "2026-10-01", to: "2026-10-31" },
    });
  });

  it("detalhe com nfse e failureReason (o motivo, até quando e a próxima tentativa)", async () => {
    const nfse = {
      status: "FAILED",
      number: null,
      pdfUrl: null,
      issuedAt: null,
      amountInCents: 4240,
      competenceDate: "2026-10-23",
      calc: "24,96 + (24,96 − cupom PROMO10 20,00 = 4,96) + 12,48 = 42,40",
      source: "Taxa de intermediação de cada serviço desta fatura.",
      failureReason: "Inscrição municipal do prestador inválida",
      retryUntil: "2026-11-09",
      nextRetryAt: "2026-10-26T14:20:00.000Z",
    };
    get.mockResolvedValueOnce({ data: { data: { invoice: { id: "inv-1" }, nfse } } });

    await expect(getAdminInvoice("inv-1")).resolves.toEqual({ invoice: { id: "inv-1" }, nfse });
  });

  it("detalhe: nota emitida passa inteira; sem o campo (API anterior) ou com forma estranha vira null", async () => {
    const issued = {
      status: "ISSUED",
      number: "123",
      pdfUrl: "https://nfse.example/123.pdf",
      issuedAt: "2026-10-26T13:15:00.000Z",
      amountInCents: 4240,
      competenceDate: "2026-10-23",
      calc: "24,96 + 4,96 + 12,48 = 42,40",
      source: "Taxa de intermediação de cada serviço desta fatura.",
      failureReason: null,
      retryUntil: null,
      nextRetryAt: null,
    };
    get.mockResolvedValueOnce({ data: { data: { nfse: issued } } });
    await expect(getAdminInvoice("inv-1")).resolves.toEqual({ nfse: issued });

    // Sem os campos do admin (failureReason, retryUntil, nextRetryAt): ficam null.
    const { failureReason, retryUntil, nextRetryAt, ...contractorShape } = issued;
    void failureReason;
    void retryUntil;
    void nextRetryAt;
    get.mockResolvedValueOnce({ data: { data: { nfse: contractorShape } } });
    await expect(getAdminInvoice("inv-1")).resolves.toEqual({ nfse: issued });

    get.mockResolvedValueOnce({ data: { data: { invoice: { id: "inv-1" } } } });
    await expect(getAdminInvoice("inv-1")).resolves.toEqual({ invoice: { id: "inv-1" }, nfse: null });

    get.mockResolvedValueOnce({ data: { data: { nfse: { status: "CANCELLED" } } } });
    await expect(getAdminInvoice("inv-1")).resolves.toEqual({ nfse: null });
  });

  it("nota cancelada de propósito e nota em troca: as marcas chegam à tela", async () => {
    get.mockResolvedValueOnce({ data: { data: { nfse: { status: "FAILED", cancelled: true } } } });
    expect((await getAdminInvoice("inv-1")).nfse).toMatchObject({ status: "FAILED", cancelled: true });

    get.mockResolvedValueOnce({ data: { data: { nfse: { status: "PENDING", replacing: true } } } });
    expect((await getAdminInvoice("inv-1")).nfse).toMatchObject({ status: "PENDING", replacing: true });

    // Fora da situação em que valem, são descartadas.
    get.mockResolvedValueOnce({
      data: { data: { nfse: { status: "ISSUED", cancelled: true, replacing: true } } },
    });
    const issued = (await getAdminInvoice("inv-1")).nfse;
    expect(issued).not.toHaveProperty("cancelled");
    expect(issued).not.toHaveProperty("replacing");
  });

  it("detalhe: PDF da nota só com https (javascript:, data: e http: viram null)", async () => {
    const base = {
      status: "ISSUED",
      number: "123",
      issuedAt: "2026-10-26T13:15:00.000Z",
      amountInCents: 4240,
      competenceDate: "2026-10-23",
      calc: "42,40",
      source: "Fonte.",
    };
    for (const pdfUrl of [
      "javascript:alert(1)",
      " JavaScript:alert(document.cookie)",
      "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
      "http://nfse.example/123.pdf",
      "//nfse.example/123.pdf",
      "não é url",
    ]) {
      get.mockResolvedValueOnce({ data: { data: { nfse: { ...base, pdfUrl } } } });
      const detail = await getAdminInvoice("inv-1");
      expect(detail.nfse?.pdfUrl, pdfUrl).toBeNull();
      expect(detail.nfse?.status).toBe("ISSUED");
    }

    get.mockResolvedValueOnce({
      data: { data: { nfse: { ...base, pdfUrl: "https://nfse.example/123.pdf" } } },
    });
    expect((await getAdminInvoice("inv-1")).nfse?.pdfUrl).toBe("https://nfse.example/123.pdf");
  });

  it("detalhe: valor ou competência malformados viram null (a tela mostra '—'); a situação fica", async () => {
    get.mockResolvedValueOnce({
      data: {
        data: {
          nfse: {
            status: "FAILED",
            amountInCents: "4240",
            competenceDate: "23/10/2026",
            calc: "42,40",
            source: "Fonte.",
          },
        },
      },
    });
    const detail = await getAdminInvoice("inv-1");
    expect(detail.nfse).toMatchObject({ status: "FAILED", amountInCents: null, competenceDate: null });

    for (const [amountInCents, competenceDate] of [
      [Number.NaN, ""],
      [-1, "2026-13"],
      [42.5, null],
    ] as const) {
      get.mockResolvedValueOnce({ data: { data: { nfse: { status: "PENDING", amountInCents, competenceDate } } } });
      expect((await getAdminInvoice("inv-1")).nfse).toMatchObject({
        status: "PENDING",
        amountInCents: null,
        competenceDate: null,
      });
    }
  });

  it("reemitir a nota: POST /nfse/reissue com o motivo limpo; devolve situação, número e motivo", async () => {
    post.mockResolvedValueOnce({
      data: { data: { status: "PENDING", number: null, failureReason: null } },
    });
    await expect(
      reissueInvoiceNfse("inv 1", { reason: "  Telefone corrigido no cadastro  " }),
    ).resolves.toEqual({ status: "PENDING", number: null, failureReason: null });
    expect(post).toHaveBeenLastCalledWith("/billing/invoices/inv%201/nfse/reissue", {
      reason: "Telefone corrigido no cadastro",
    });

    post.mockResolvedValueOnce({ data: { data: { status: "ISSUED", number: "456", failureReason: null } } });
    await expect(reissueInvoiceNfse("inv-1", { reason: "Dados corrigidos" })).resolves.toEqual({
      status: "ISSUED",
      number: "456",
      failureReason: null,
    });

    post.mockResolvedValueOnce({
      data: { data: { status: "FAILED", number: "", failureReason: "CEP do tomador não encontrado" } },
    });
    await expect(reissueInvoiceNfse("inv-1", { reason: "Dados corrigidos" })).resolves.toEqual({
      status: "FAILED",
      number: null,
      failureReason: "CEP do tomador não encontrado",
    });
  });

  it("reemitir a nota: situação desconhecida ou corpo vazio viram null (a tela não afirma 'emitida')", async () => {
    post.mockResolvedValueOnce({ data: { data: { status: "NONE", number: 123 } } });
    await expect(reissueInvoiceNfse("inv-1", { reason: "Dados corrigidos" })).resolves.toEqual({
      status: null,
      number: null,
      failureReason: null,
    });
    post.mockResolvedValueOnce({ data: { data: null } });
    await expect(reissueInvoiceNfse("inv-1", { reason: "Dados corrigidos" })).resolves.toEqual({
      status: null,
      number: null,
      failureReason: null,
    });
  });

  it("reemitir a nota: o erro da API chega inteiro para a tela ler a mensagem", async () => {
    post.mockRejectedValueOnce(
      axiosError(409, {
        error: { code: "NFSE_NOT_FAILED", message: "A nota desta fatura não está recusada." },
      }),
    );
    const err = await reissueInvoiceNfse("inv-1", { reason: "Dados corrigidos" }).catch((e) => e);
    expect(billingErrorOf(err)).toEqual({
      status: 409,
      code: "NFSE_NOT_FAILED",
      message: "A nota desta fatura não está recusada.",
    });
  });

  it("2ª via sem cobrança devolve null", async () => {
    post.mockResolvedValueOnce({ data: { data: null } });
    await expect(issueSecondCopy("inv-1", { reason: "Código expirou" })).resolves.toBeNull();
  });
});

describe("billingErrorOf", () => {
  it("corpo de erro plano vira {status, code, message}", () => {
    expect(
      billingErrorOf(
        axiosError(409, {
          code: "INVOICE_NOT_OPEN",
          message: "Esta fatura já foi paga ou cancelada. Recarregue a página.",
          status: "PAID",
        }),
      ),
    ).toEqual({
      status: 409,
      code: "INVOICE_NOT_OPEN",
      message: "Esta fatura já foi paga ou cancelada. Recarregue a página.",
    });
  });

  it("o corpo do filtro global (`{ error }`) também", () => {
    expect(
      billingErrorOf(
        axiosError(503, {
          error: { code: "CHARGE_PROVIDER_UNAVAILABLE", message: "Cobrança Pix fora do ar." },
        }),
      ),
    ).toEqual({
      status: 503,
      code: "CHARGE_PROVIDER_UNAVAILABLE",
      message: "Cobrança Pix fora do ar.",
    });
    expect(billingErrorOf(new Error("rede"))).toEqual({ status: null, code: null, message: null });
  });
});

describe("detalhe da fatura: campos novos da nota (contrato 07, T1)", () => {
  const NOTE = {
    status: "FAILED",
    number: "149",
    pdfUrl: null,
    issuedAt: null,
    amountInCents: 9600,
    competenceDate: "2026-12-28",
    calc: "conta",
    source: "fonte",
    failureReason: "Cobrança errada - NFS-e n. 149",
    retryUntil: null,
    nextRetryAt: null,
  };
  const PLAN = {
    lineId: "l1",
    planName: "Vip",
    status: "ISSUED",
    label: "Nota fiscal da mensalidade nº 154",
    statusLabel: "Emitida em 27/12/2026",
    number: "154",
    pdfUrl: "https://nfse.example/154.pdf",
    issuedAt: "2026-12-27T13:00:00.000Z",
    amountInCents: 19900,
    calc: "mensalidade do plano Vip = R$ 199,00",
    source: "Mensalidade do plano, linha desta fatura.",
    failureReason: null,
  };
  const detailWith = (data: Record<string, unknown>) => {
    get.mockReset().mockResolvedValue({ data: { data } });
    return getAdminInvoice("inv-1");
  };

  it("contra a API no ar (sem os campos novos) o objeto é o de hoje, sem chave a mais", async () => {
    const raw = { invoice: { id: "inv-1" }, nfse: NOTE, actions: {}, links: {} };

    await expect(detailWith(raw)).resolves.toStrictEqual(raw);
  });

  it("nota cancelada de propósito: o leitor não descarta `cancelled`", async () => {
    const detail = await detailWith({ nfse: { ...NOTE, cancelled: true } });

    expect(detail.nfse?.cancelled).toBe(true);
  });

  it("`cancelled` só vale como `true` e na nota recusada", async () => {
    expect((await detailWith({ nfse: { ...NOTE, cancelled: "sim" } })).nfse).not.toHaveProperty(
      "cancelled",
    );
    expect(
      (await detailWith({ nfse: { ...NOTE, status: "ISSUED", cancelled: true } })).nfse,
    ).not.toHaveProperty("cancelled");
  });

  it("notas da mensalidade lidas uma a uma; a quebrada sai e o PDF só aceita https", async () => {
    const detail = await detailWith({
      subscriptionNfse: [
        PLAN,
        { ...PLAN, lineId: "l2", pdfUrl: "javascript:alert(1)", amountInCents: "19900" },
        { lineId: "l3" },
        null,
      ],
    });

    expect(detail.subscriptionNfse).toStrictEqual([
      PLAN,
      { ...PLAN, lineId: "l2", pdfUrl: null, amountInCents: null },
    ]);
  });

  it("lê `cancelled` da nota da mensalidade só quando é `true` numa nota que falhou", async () => {
    const detail = await detailWith({
      subscriptionNfse: [
        { ...PLAN, status: "FAILED", cancelled: true },
        { ...PLAN, lineId: "l2", status: "ISSUED", cancelled: true },
        { ...PLAN, lineId: "l3", status: "FAILED", cancelled: "true" },
      ],
    });

    expect(detail.subscriptionNfse?.map((note) => note.cancelled)).toStrictEqual([
      true,
      undefined,
      undefined,
    ]);
  });

  it("`subscriptionNfse` que não é lista vira lista vazia", async () => {
    expect((await detailWith({ subscriptionNfse: {} })).subscriptionNfse).toStrictEqual([]);
  });
});

describe("Nota de Débito desatualizada e versões (contrato 07, T2)", () => {
  beforeEach(() => {
    get.mockReset().mockResolvedValue({ data: { data: {} } });
    post.mockReset();
  });
  const detailWith = (data: Record<string, unknown>) => {
    get.mockResolvedValueOnce({ data: { data } });
    return getAdminInvoice("inv-1");
  };
  const VERSION = {
    version: 1,
    number: "ND-2026-000196",
    issuedAt: "2026-12-21T09:00:00.000Z",
    replacedAt: "2026-12-29T14:00:00.000Z",
    reason: "Vencimento mudou",
  };

  it("sem o campo (API no ar ou chave desligada) não cria `debitNote`", async () => {
    await expect(detailWith({})).resolves.not.toHaveProperty("debitNote");
  });

  it("`null` = a fatura não tem Nota de Débito", async () => {
    expect((await detailWith({ debitNote: null })).debitNote).toBeNull();
  });

  it("lê as mudanças e as versões, descartando o que veio quebrado", async () => {
    const detail = await detailWith({
      debitNote: {
        outdated: ["Vencimento: 22/12/2026 → 28/12/2026", 7],
        versions: [VERSION, { ...VERSION, version: 2, number: null, issuedAt: null }, { version: "3" }],
      },
    });

    expect(detail.debitNote).toStrictEqual({
      outdated: ["Vencimento: 22/12/2026 → 28/12/2026"],
      versions: [VERSION, { ...VERSION, version: 2, number: null, issuedAt: null }],
    });
  });

  it("atualizar manda o motivo para a rota e lê só o que conhece", async () => {
    post.mockResolvedValueOnce({
      data: {
        data: {
          status: "UPDATED",
          number: "ND-2",
          previousNumber: "ND-1",
          changes: ["Os serviços da fatura mudaram.", 7],
          version: 1,
        },
      },
    });

    await expect(
      refreshInvoiceDebitNote("inv 1", {
        reason: "  venceu errado ",
        expected: { changes: ["Os serviços da fatura mudaram."] },
      }),
    ).resolves.toEqual({
      status: "UPDATED",
      number: "ND-2",
      previousNumber: "ND-1",
      changes: ["Os serviços da fatura mudaram."],
    });
    expect(post).toHaveBeenCalledWith("/billing/invoices/inv%201/debit-note/refresh", {
      reason: "venceu errado",
      expected: { changes: ["Os serviços da fatura mudaram."] },
    });
  });

  it("situação desconhecida vira `null`", async () => {
    post.mockResolvedValueOnce({ data: { data: { status: "OUTRA" } } });

    await expect(refreshInvoiceDebitNote("inv-1", { reason: "motivo", expected: { changes: [] } })).resolves.toEqual({
      status: null,
      number: null,
      previousNumber: null,
      changes: [],
    });
  });

  it("PDF de uma versão anterior", async () => {
    await downloadAdminInvoiceDebitNoteVersionPdf("inv-1", 2);

    expect(get).toHaveBeenCalledWith("/billing/invoices/inv-1/debit-note-versions/2.pdf", {
      responseType: "blob",
    });
  });
  it("reemissão da nota: os valores da resposta só entram quando a API os manda", async () => {
    post.mockResolvedValueOnce({
      data: { data: { status: "PENDING", amountInCents: 6400, previousAmountInCents: 3200 } },
    });
    await expect(reissueInvoiceNfse("inv-1", { reason: "valor novo" })).resolves.toStrictEqual({
      status: "PENDING",
      number: null,
      failureReason: null,
      amountInCents: 6400,
      previousAmountInCents: 3200,
    });

    post.mockResolvedValueOnce({ data: { data: { status: "PENDING", amountInCents: "64" } } });
    await expect(reissueInvoiceNfse("inv-1", { reason: "valor novo" })).resolves.toStrictEqual({
      status: "PENDING",
      number: null,
      failureReason: null,
    });
  });

  const SIDE = {
    id: "a",
    number: "FAT-1",
    status: "ISSUED",
    periodStart: "2026-10-09",
    periodEnd: "2026-10-15",
    dueDate: "2026-10-19",
    lineCount: 3,
    serviceCount: 2,
    totalInCents: 45000,
  };
  const PREVIEW = {
    kind: "CANCEL",
    allowed: true,
    blockers: [],
    source: { before: SIDE, after: SIDE },
    target: null,
    totalCalc: "conta",
    effects: ["efeito"],
    expected: {
      sourceTotalInCents: 45000,
      sourceLineCount: 3,
      targetTotalInCents: null,
      targetLineCount: null,
    },
  };

  it("detalhe: juntar e cancelar só entram quando a API manda; candidata quebrada sai", async () => {
    get.mockResolvedValueOnce({ data: { data: { actions: { resend: { enabled: true } } } } });
    expect((await getAdminInvoice("inv-1")).actions).toStrictEqual({ resend: { enabled: true } });

    const good = { id: "b", number: "FAT-2", totalInCents: 100, dueDate: "2026-10-19" };
    get.mockResolvedValueOnce({
      data: {
        data: {
          actions: {
            merge: { enabled: true, reason: null, candidates: [good, { id: "c" }] },
            cancel: { enabled: "sim" },
          },
        },
      },
    });
    expect((await getAdminInvoice("inv-1")).actions).toStrictEqual({
      merge: { enabled: true, reason: null, candidates: [good] },
    });
  });

  it("prévia: manda só o que a rota aceita e devolve o expected com as quatro chaves", async () => {
    get.mockResolvedValueOnce({
      data: { data: { ...PREVIEW, expected: { ...PREVIEW.expected, extra: 1 } } },
    });
    await expect(previewInvoiceOperation("inv 1", { kind: "CANCEL" })).resolves.toStrictEqual(PREVIEW);
    expect(get).toHaveBeenLastCalledWith("/billing/invoices/inv%201/operation-preview", {
      params: { kind: "CANCEL" },
    });

    get.mockResolvedValueOnce({ data: { data: { ...PREVIEW, expected: { sourceTotalInCents: 1 } } } });
    await expect(previewInvoiceOperation("inv-1", { kind: "CANCEL" })).rejects.toThrow();
    // Juntar sem o lado do destino não é prévia.
    get.mockResolvedValueOnce({ data: { data: { ...PREVIEW, kind: "MERGE" } } });
    await expect(
      previewInvoiceOperation("inv-1", { kind: "MERGE", targetInvoiceId: "b" }),
    ).rejects.toThrow();
  });

  it("juntar e cancelar: corpos exatos e resposta lida campo a campo", async () => {
    const input = { requestId: "r-1", reason: "  motivo ok  ", expected: PREVIEW.expected };
    post.mockResolvedValueOnce({ data: { data: { status: "OUTRA" } } });
    await expect(mergeInvoice("inv-1", { ...input, targetInvoiceId: "b" })).resolves.toStrictEqual({
      status: null,
      steps: [],
      sourceInvoice: null,
      targetInvoice: null,
    });
    expect(post).toHaveBeenLastCalledWith("/billing/invoices/inv-1/merge", {
      requestId: "r-1",
      targetInvoiceId: "b",
      reason: "motivo ok",
      expected: PREVIEW.expected,
    });

    post.mockResolvedValueOnce({ data: { data: { status: "DONE" } } });
    await cancelInvoice("inv-1", input);
    expect(post).toHaveBeenLastCalledWith("/billing/invoices/inv-1/cancel", {
      requestId: "r-1",
      reason: "motivo ok",
      expected: PREVIEW.expected,
    });
  });

});

describe("andamento da operação (contrato 07, T4)", () => {
  beforeEach(() => {
    get.mockReset();
    post.mockReset();
  });

  const view = {
    id: "op-1",
    kind: "MERGE",
    status: "ATTENTION",
    statusLabel: "Precisa de atenção",
    steps: [{ key: "PIX", label: "Pix antigo cancelado", state: "FAILED", detail: "caiu" }],
    sourceInvoice: { id: "a", number: "FAT-1" },
    targetInvoice: { id: "b", number: "FAT-2" },
    requestedBy: "Fulana",
    reason: "motivo ok",
    createdAt: "2026-10-16T17:32:00.000Z",
    finishedAt: null,
    canRetry: true,
    canAbandon: true,
    canClose: false,
  };

  it("o detalhe lê operation e mergedInto; ausentes continuam ausentes", async () => {
    get.mockResolvedValueOnce({
      data: { data: { operation: view, mergedInto: { id: "b", number: "FAT-2" } } },
    });
    const detail = await getAdminInvoice("a");
    expect(detail.operation).toStrictEqual(view);
    expect(detail.mergedInto).toStrictEqual({ id: "b", number: "FAT-2" });

    get.mockResolvedValueOnce({ data: { data: {} } });
    const old = await getAdminInvoice("a");
    expect(old).not.toHaveProperty("operation");
    expect(old).not.toHaveProperty("mergedInto");
  });

  it("operação quebrada vira null; situação desconhecida e botões que não são true ficam de fora", async () => {
    get.mockResolvedValueOnce({ data: { data: { operation: { status: "RUNNING" }, mergedInto: null } } });
    const broken = await getAdminInvoice("a");
    expect(broken.operation).toBeNull();
    expect(broken.mergedInto).toBeNull();

    get.mockResolvedValueOnce({
      data: { data: { operation: { id: "op-1", status: "OUTRA", canRetry: "sim" } } },
    });
    const odd = await getAdminInvoice("a");
    expect(odd.operation).toMatchObject({ status: null, kind: null, steps: [], canRetry: false });
  });

  it.each([
    ["retry", retryInvoiceOperation],
    ["abandon", abandonInvoiceOperation],
    ["close", closeInvoiceOperation],
  ] as const)("%s manda só o motivo aparado", async (path, call) => {
    post.mockResolvedValueOnce({ data: { data: view } });
    await expect(call("op 1", { reason: "  motivo ok  " })).resolves.toStrictEqual(view);
    expect(post).toHaveBeenLastCalledWith(`/billing/invoice-operations/op%201/${path}`, {
      reason: "motivo ok",
    });
  });
});
