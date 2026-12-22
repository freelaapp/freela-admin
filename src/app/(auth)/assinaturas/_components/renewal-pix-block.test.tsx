import "@testing-library/jest-dom";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError, AxiosHeaders } from "axios";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type {
  AdminRenewalCharge,
  AdminRenewalView,
  OpenRenewalChargeResult,
  RenewalPreview,
} from "@/modules/admin/infrastructure/subscriptions-api";

import { RenewalPixBlock } from "./renewal-pix-block";

const api = vi.hoisted(() => ({
  getRenewalCharge: vi.fn(),
  openRenewalCharge: vi.fn(),
  getRenewalDocuments: vi.fn(),
  sendRenewalDocuments: vi.fn(),
}));

vi.mock("@/modules/admin/infrastructure/subscriptions-api", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  ...api,
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const RENEWAL_KEY = ["admin", "subscriptions", "store-1", "renewal-charge"];
const DETAIL_KEY = ["admin", "subscriptions", "store-1"];

/** CBJK: ciclo de agora termina em 19/01/2027 23:59:59 de Brasília. */
const CYCLE_END = "2027-01-20T02:59:59.999Z";

/** (a) Sem preço combinado: o valor é o da tabela. */
const PREVIEW_CATALOG: RenewalPreview = {
  planCode: "ENTERPRISE",
  planName: "Premium",
  amountInCents: 29900,
  catalogPriceInCents: 29900,
  source: "CATALOG",
  coversPeriodStart: CYCLE_END,
  coversPeriodEnd: "2027-02-20T02:59:59.999Z",
  coversFromDate: "2027-01-20",
  coversUntilDate: "2027-02-19",
  expiresAt: "2027-01-23T02:59:59.999Z",
};
/** (b) Com preço combinado de R$ 199,00. */
const PREVIEW_STORE: RenewalPreview = { ...PREVIEW_CATALOG, amountInCents: 19900, source: "STORE" };

const LIVE: AdminRenewalCharge = {
  id: "r-1",
  planCode: "ENTERPRISE",
  amountInCents: 19900,
  status: "PENDING",
  displayStatus: "AWAITING_PAYMENT",
  brCode: "00020126580014br.gov.bcb.pix-r-1",
  qrCodeImage: "https://api.woovi.com/qr/r-1.png",
  paymentLinkUrl: "https://woovi.com/pay/r-1",
  expiresAt: "2027-01-23T02:59:59.999Z",
  paidAt: null,
  createdAt: "2026-12-21T15:20:00.000Z",
  createdByAdminEmail: "denner@freela.com",
  cancelledAt: null,
  cancelledByAdminEmail: null,
  kind: "RENEWAL",
  coversPeriodStart: CYCLE_END,
  coversPeriodEnd: "2027-02-20T02:59:59.999Z",
  coversFromDate: "2027-01-20",
  coversUntilDate: "2027-02-19",
  currentPriceInCents: 19900,
  priceChanged: false,
  stale: false,
};

const view = (over: Partial<AdminRenewalView> = {}): AdminRenewalView => ({
  preview: PREVIEW_STORE,
  blocked: null,
  live: null,
  recent: [],
  ...over,
});

function apiError(status: number, body: unknown) {
  return new AxiosError("x", "ERR_BAD_GATEWAY", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: body,
  });
}

function renderBlock(props: { currentPeriodEnd?: string | null; courtesyNote?: string | null } = {}) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <RenewalPixBlock
        storeId="store-1"
        currentPeriodEnd={props.currentPeriodEnd === undefined ? CYCLE_END : props.currentPeriodEnd}
        courtesyNote={props.courtesyNote}
      />
    </QueryClientProvider>,
  );
  return client;
}

const writeText = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  api.getRenewalCharge.mockResolvedValue(view());
  // Chave desligada: a tela é a de antes.
  api.getRenewalDocuments.mockResolvedValue(null);
  writeText.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  // Só o relógio: agora é 21/12/2026, 12h em Brasília.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-21T15:00:00.000Z"));
});

afterEach(() => {
  // Desmonta na mão: com vários arquivos no mesmo processo (`singleFork`), a limpeza
  // automática da Testing Library só é registrada no primeiro arquivo que a importa.
  cleanup();
  vi.useRealTimers();
});

describe("RenewalPixBlock — pode gerar", () => {
  it("(a) sem preço combinado: o valor da tabela, sem \"catálogo\", no texto e no botão", async () => {
    api.getRenewalCharge.mockResolvedValue(view({ preview: PREVIEW_CATALOG }));
    renderBlock();

    expect(
      await screen.findByText(
        "Cobra o próximo ciclo do plano Premium: de 20/01/2027 a 19/02/2027. Valor: R$ 299,00. O ciclo de agora não muda: pagar antes só soma um mês no fim. O Pix vale até 22/01/2027, 23h59.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Gerar Pix para renovar o plano atual (R$ 299,00)" }),
    ).toBeEnabled();
    expect(screen.queryByText(/catálogo/)).not.toBeInTheDocument();
  });

  it("(b) com preço combinado: o combinado e o catálogo; gerar manda corpo sem valor e mostra o QR", async () => {
    let finish!: (result: OpenRenewalChargeResult) => void;
    api.openRenewalCharge.mockReturnValue(
      new Promise<OpenRenewalChargeResult>((resolve) => {
        finish = resolve;
      }),
    );
    renderBlock();

    expect(
      await screen.findByText(
        "Cobra o próximo ciclo do plano Premium: de 20/01/2027 a 19/02/2027. Valor: R$ 199,00 (catálogo R$ 299,00). O ciclo de agora não muda: pagar antes só soma um mês no fim. O Pix vale até 22/01/2027, 23h59.",
      ),
    ).toBeInTheDocument();
    const button = screen.getByRole("button", {
      name: "Gerar Pix para renovar o plano atual (R$ 199,00)",
    });
    fireEvent.click(button);

    await waitFor(() => expect(api.openRenewalCharge).toHaveBeenCalledTimes(1));
    // Só a loja: o valor é a API que decide.
    expect(api.openRenewalCharge.mock.calls[0][0]).toBe("store-1");
    expect(api.openRenewalCharge.mock.calls[0][1]).toEqual({});
    expect(api.openRenewalCharge.mock.calls[0][1]?.regenerate).toBeFalsy();
    // Enquanto gera, nada de segundo clique.
    expect(button).toBeDisabled();

    api.getRenewalCharge.mockResolvedValue(view({ live: LIVE, recent: [LIVE] }));
    await act(async () => finish({ charge: LIVE, reused: false, replacedChargeId: null }));

    expect(
      await screen.findByText(
        "Pix da renovação em aberto: R$ 199,00 · paga de 20/01/2027 a 19/02/2027 · vale até 22/01/2027, 23h59 · gerado por denner@freela.com",
      ),
    ).toBeInTheDocument();
    expect(screen.getByAltText("QR Code do Pix da renovação")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copiar código" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir link" })).toHaveAttribute(
      "href",
      "https://woovi.com/pay/r-1",
    );
    expect(screen.queryByRole("button", { name: /Gerar Pix para renovar/ })).not.toBeInTheDocument();
    expect(toast.success).toHaveBeenCalledWith(
      "Pix da renovação gerado. Mande o código ou o link para a empresa.",
    );
  });

  it("Pix que já existia (da rodada automática): avisa que é o mesmo", async () => {
    const fromD3 = { ...LIVE, createdByAdminEmail: null };
    api.openRenewalCharge.mockResolvedValue({ charge: fromD3, reused: true, replacedChargeId: null });
    // A primeira leitura ainda não via o Pix (corrida com a rodada); a seguinte vê.
    api.getRenewalCharge
      .mockResolvedValueOnce(view())
      .mockResolvedValue(view({ live: fromD3, recent: [fromD3] }));
    renderBlock();
    fireEvent.click(
      await screen.findByRole("button", { name: "Gerar Pix para renovar o plano atual (R$ 199,00)" }),
    );

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Esta empresa já tinha o Pix da renovação em aberto. É o mesmo.",
      ),
    );
    expect(
      await screen.findByText(/^Pix da renovação em aberto: R\$ 199,00 .* · gerado pela rodada automática$/),
    ).toBeInTheDocument();
  });
});

describe("RenewalPixBlock — Pix em aberto", () => {
  it("copiar o código", async () => {
    api.getRenewalCharge.mockResolvedValue(view({ live: LIVE, recent: [LIVE] }));
    renderBlock();

    fireEvent.click(await screen.findByRole("button", { name: "Copiar código" }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith(LIVE.brCode));
    expect(toast.success).toHaveBeenCalledWith("Código Pix copiado.");
  });

  it("valor antigo: diz os dois valores; gerar de novo confirma e manda só { regenerate: true }", async () => {
    const old = { ...LIVE, amountInCents: 29900, currentPriceInCents: 19900, priceChanged: true };
    api.getRenewalCharge.mockResolvedValue(view({ live: old, recent: [old] }));
    api.openRenewalCharge.mockResolvedValue({
      charge: { ...LIVE, id: "r-2" },
      reused: false,
      replacedChargeId: "r-1",
    });
    renderBlock();

    expect(
      await screen.findByText("Este Pix tem o valor antigo (R$ 299,00). O valor de agora é R$ 199,00."),
    ).toBeInTheDocument();
    // O QR antigo continua: a empresa pode pagar o que já tem.
    expect(screen.getByAltText("QR Code do Pix da renovação")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Gerar de novo com R$ 199,00" }));

    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Gerar de novo com R$ 199,00?")).toBeInTheDocument();
    expect(
      within(dialog).getByText(
        "O Pix de R$ 299,00 será cancelado na Woovi. Se a empresa já tiver o código antigo, ele para de funcionar. Gerar de novo?",
      ),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar o antigo e gerar" }));

    await waitFor(() => expect(api.openRenewalCharge).toHaveBeenCalledTimes(1));
    expect(api.openRenewalCharge.mock.calls[0]).toEqual(["store-1", { regenerate: true }]);
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Pix novo gerado. O antigo foi cancelado: avise a empresa que o código antigo não vale mais.",
      ),
    );
  });

  it("valor antigo na tolerância (o ciclo já acabou): sem \"Gerar de novo\", com o porquê", async () => {
    const old = {
      ...LIVE,
      amountInCents: 29900,
      priceChanged: true,
      coversPeriodStart: "2026-12-20T02:59:59.999Z",
    };
    api.getRenewalCharge.mockResolvedValue(view({ live: old }));
    renderBlock({ currentPeriodEnd: "2026-12-20T02:59:59.999Z" });

    expect(
      await screen.findByText(
        "O ciclo já acabou e a empresa está na tolerância. O Pix da renovação não pode ser trocado agora: ela paga o que já tem.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gerar de novo/ })).not.toBeInTheDocument();
  });

  it("Pix do ciclo certo, só sem código Pix: o texto é o da API", async () => {
    const message = "Há um Pix da renovação sem código Pix: a Woovi não chegou a gerar o QR.";
    api.getRenewalCharge.mockResolvedValue(
      view({ blocked: { code: "STALE_RENEWAL_OPEN", message }, live: { ...LIVE, brCode: null, stale: true } }),
    );
    renderBlock({ currentPeriodEnd: "2027-01-20T02:59:59.999Z" });

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(screen.queryByText(/de um ciclo que mudou/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Gerar de novo" })).toBeInTheDocument();
  });

  it("Pix de um ciclo que mudou: sem QR nem código, só \"Gerar de novo\" com confirmação", async () => {
    const stale = {
      ...LIVE,
      amountInCents: 29900,
      stale: true,
      // Pagaria de 20/01 a 19/02, mas o admin estendeu o ciclo até 21/01.
    };
    api.getRenewalCharge.mockResolvedValue(
      view({
        preview: null,
        blocked: { code: "STALE_RENEWAL_OPEN", message: "Há um Pix da renovação de um ciclo que mudou." },
        live: stale,
      }),
    );
    api.openRenewalCharge.mockResolvedValue({
      charge: { ...LIVE, id: "r-2" },
      reused: false,
      replacedChargeId: "r-1",
    });
    renderBlock({ currentPeriodEnd: "2027-01-22T02:59:59.999Z" });

    expect(
      await screen.findByText(
        "Pix da renovação de um ciclo que mudou: R$ 299,00 · pagaria de 20/01/2027 a 19/02/2027. O ciclo da empresa agora termina em 21/01/2027. Este Pix não vale mais para a renovação.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByAltText(/QR Code/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Copiar código" })).not.toBeInTheDocument();
    // O bloqueio da API não aparece de novo por cima: a tela já explica.
    expect(screen.queryByText("Há um Pix da renovação de um ciclo que mudou.")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Gerar de novo" }));
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).getByText("O Pix antigo será cancelado na Woovi e sai um novo para o ciclo certo."),
    ).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Cancelar o antigo e gerar" }));

    await waitFor(() => expect(api.openRenewalCharge).toHaveBeenCalledTimes(1));
    expect(api.openRenewalCharge.mock.calls[0]).toEqual(["store-1", { regenerate: true }]);
  });

  it("Pix pago na consulta seguinte: avisa e recarrega o detalhe da loja", async () => {
    const paid = {
      ...LIVE,
      status: "PAID",
      displayStatus: "PAID",
      brCode: null,
      qrCodeImage: null,
      paymentLinkUrl: null,
      paidAt: "2026-12-21T15:30:00.000Z",
    };
    api.getRenewalCharge
      .mockResolvedValueOnce(view({ live: LIVE, recent: [LIVE] }))
      .mockResolvedValue(
        view({
          preview: null,
          blocked: {
            code: "NEXT_CYCLE_ALREADY_PAID",
            message: "O próximo ciclo já está pago. A empresa tem o plano até 19/02/2027.",
          },
          recent: [paid],
        }),
      );
    const client = renderBlock();
    client.setQueryData(DETAIL_KEY, { plan: { code: "ENTERPRISE" } });
    await screen.findByAltText("QR Code do Pix da renovação");

    // A consulta do relógio, aqui adiantada.
    await act(async () => {
      await client.invalidateQueries({ queryKey: RENEWAL_KEY });
    });

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Mensalidade paga. O próximo ciclo da empresa está pago.",
      ),
    );
    expect(
      screen.getByText("O próximo ciclo já está pago. A empresa tem o plano até 19/02/2027."),
    ).toBeInTheDocument();
    expect(client.getQueryState(DETAIL_KEY)?.isInvalidated).toBe(true);
  });
});

describe("RenewalPixBlock — bloqueado", () => {
  it("cortesia (ou outro bloqueio): o texto da API e o botão desligado", async () => {
    api.getRenewalCharge.mockResolvedValue(
      view({
        preview: null,
        blocked: {
          code: "UNDER_COURTESY",
          message: "Esta empresa está em cortesia. Encerre a cortesia antes de gerar o Pix.",
        },
      }),
    );
    renderBlock();

    expect(
      await screen.findByText(
        "Esta empresa está em cortesia. Encerre a cortesia antes de gerar o Pix.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Gerar Pix para renovar o plano atual" }),
    ).toBeDisabled();
  });

  it("cortesia: diz que a empresa volta ao Grátis quando ela acabar, se ninguém gerar o Pix", async () => {
    const note =
      "Quando a cortesia acabar, em 19/01/2027, a empresa volta ao Grátis se ninguém gerar este Pix. Encerre a cortesia para poder gerar.";
    api.getRenewalCharge.mockResolvedValue(
      view({
        blocked: {
          code: "UNDER_COURTESY",
          message: "Esta empresa está em cortesia. Encerre a cortesia antes de gerar o Pix.",
        },
      }),
    );
    renderBlock({ courtesyNote: note });

    expect(await screen.findByText(note)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Gerar Pix para renovar o plano atual" }),
    ).toBeDisabled();
  });

  it("a nota da cortesia só aparece na recusa da cortesia", async () => {
    api.getRenewalCharge.mockResolvedValue(
      view({
        blocked: {
          code: "CANCEL_SCHEDULED",
          message:
            "A empresa pediu para sair do plano no fim do ciclo. Não dá para gerar o Pix da renovação.",
        },
      }),
    );
    renderBlock({ courtesyNote: "NOTA DA CORTESIA" });

    expect(await screen.findByText(/pediu para sair do plano/)).toBeInTheDocument();
    expect(screen.queryByText("NOTA DA CORTESIA")).not.toBeInTheDocument();
  });

  it("Pix de troca em aberto: o texto e o atalho para o bloco do Pix de troca", async () => {
    const target = document.createElement("h3");
    target.id = "plan-pix-title";
    const scrollIntoView = vi.fn();
    target.scrollIntoView = scrollIntoView;
    document.body.appendChild(target);
    api.getRenewalCharge.mockResolvedValue(
      view({
        preview: null,
        blocked: {
          code: "UPGRADE_OPEN",
          message:
            "Há um Pix de troca de plano em aberto (Premium, R$ 299,00, vale até 22/12 14:32). Cancele esse Pix antes de gerar o da renovação.",
        },
      }),
    );
    renderBlock();

    fireEvent.click(await screen.findByRole("button", { name: "Ver o Pix de troca" }));

    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /Gerar Pix para renovar/ })).not.toBeInTheDocument();
    target.remove();
  });

  it("próximo ciclo já pago: só o aviso, sem botão", async () => {
    api.getRenewalCharge.mockResolvedValue(
      view({
        preview: null,
        blocked: {
          code: "NEXT_CYCLE_ALREADY_PAID",
          message: "O próximo ciclo já está pago. A empresa tem o plano até 19/02/2027.",
        },
      }),
    );
    renderBlock();

    expect(
      await screen.findByText("O próximo ciclo já está pago. A empresa tem o plano até 19/02/2027."),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gerar/ })).not.toBeInTheDocument();
  });

  it("API sem a rota (404): o bloco some", async () => {
    api.getRenewalCharge.mockResolvedValue(null);
    renderBlock();

    await waitFor(() => expect(api.getRenewalCharge).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByText("Renovar o plano atual por Pix")).not.toBeInTheDocument(),
    );
  });
});

describe("RenewalPixBlock — erro ao gerar", () => {
  it("mostra o texto da API na tela (sem aviso flutuante) e \"Tentar de novo\" repete o pedido", async () => {
    api.openRenewalCharge
      .mockRejectedValueOnce(
        apiError(502, {
          error: {
            code: "PROVIDER_FAILED_AFTER_CANCEL",
            message:
              "O Pix antigo foi cancelado e a Woovi não gerou o novo. A empresa está SEM Pix para este ciclo. Gere de novo agora e avise a empresa que o código antigo não vale mais.",
          },
        }),
      )
      .mockResolvedValueOnce({ charge: LIVE, reused: false, replacedChargeId: null });
    renderBlock();
    fireEvent.click(
      await screen.findByRole("button", { name: "Gerar Pix para renovar o plano atual (R$ 199,00)" }),
    );

    const alert = await screen.findByRole("alert");
    expect(
      within(alert).getByText(
        "O Pix antigo foi cancelado e a Woovi não gerou o novo. A empresa está SEM Pix para este ciclo. Gere de novo agora e avise a empresa que o código antigo não vale mais.",
      ),
    ).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();

    fireEvent.click(within(alert).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(api.openRenewalCharge).toHaveBeenCalledTimes(2));
    expect(api.openRenewalCharge.mock.calls[1]).toEqual(api.openRenewalCharge.mock.calls[0]);
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("sem texto da API: o texto simples", async () => {
    api.openRenewalCharge.mockRejectedValue(apiError(502, "<html>Bad Gateway</html>"));
    renderBlock();
    fireEvent.click(
      await screen.findByRole("button", { name: "Gerar Pix para renovar o plano atual (R$ 199,00)" }),
    );

    expect(
      await screen.findByText("Não deu para gerar o Pix. Tente de novo."),
    ).toBeInTheDocument();
  });
});

describe("RenewalPixBlock — empresa que paga no cartão (CARD_ACTIVE)", () => {
  const ON =
    "Esta empresa paga a mensalidade no cartão. Para trocar para Pix, desligue o cartão antes.";
  const LEAVING =
    "O cartão desta empresa foi desligado e a mensalidade está virando Pix. Tente de novo em alguns minutos.";
  const blocked = { code: "CARD_ACTIVE", message: ON };

  it("bloqueio na leitura: o texto da API e o botão desligado", async () => {
    api.getRenewalCharge.mockResolvedValue(view({ blocked }));
    renderBlock();

    expect(await screen.findByText(ON)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Gerar Pix para renovar o plano atual" }),
    ).toBeDisabled();
  });

  it("com um Pix em aberto, o texto da API também aparece", async () => {
    api.getRenewalCharge.mockResolvedValue(view({ blocked, live: LIVE, recent: [LIVE] }));
    renderBlock();

    expect(await screen.findByText(ON)).toBeInTheDocument();
    expect(screen.getByAltText("QR Code do Pix da renovação")).toBeInTheDocument();
  });

  it("Pix sem código: o texto da API aparece uma vez só", async () => {
    const noCode = { ...LIVE, brCode: null, stale: true };
    api.getRenewalCharge.mockResolvedValue(view({ blocked, live: noCode }));
    renderBlock();

    expect(await screen.findAllByText(ON)).toHaveLength(1);
  });

  it.each([
    [422, ON],
    [409, LEAVING],
  ])("recusa ao gerar (%i): o texto da API", async (status, message) => {
    api.openRenewalCharge.mockRejectedValue(
      apiError(status, { error: { code: "CARD_ACTIVE", message } }),
    );
    renderBlock();
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Gerar Pix para renovar o plano atual (R$ 199,00)",
      }),
    );

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });

  it("cobrança paga no cartão no histórico: diz \"Cartão\" e não a chama de Pix", async () => {
    const card: AdminRenewalCharge = {
      ...LIVE,
      id: "r-card",
      status: "PAID",
      displayStatus: "PAID",
      brCode: null,
      qrCodeImage: null,
      paymentLinkUrl: null,
      method: "CARD",
      cardBrand: "VISA",
      cardLast4: "1234",
    };
    const waiting = { ...card, id: "r-card-2", cardBrand: null, cardLast4: null };
    api.getRenewalCharge.mockResolvedValue(view({ blocked, recent: [card, waiting] }));
    renderBlock();

    expect(await screen.findByText("Ver as últimas cobranças da renovação")).toBeInTheDocument();
    expect(screen.queryByText("Ver os últimos Pix da renovação")).not.toBeInTheDocument();
    expect(screen.getByText("Cartão Visa final 1234")).toBeInTheDocument();
    expect(screen.getByText("Cartão")).toBeInTheDocument();
  });
});

describe("RenewalPixBlock — últimos Pix", () => {
  it("lista recolhida com valor, situação e período", async () => {
    const paid = {
      ...LIVE,
      id: "r-0",
      status: "PAID",
      displayStatus: "PAID",
      brCode: null,
      qrCodeImage: null,
      paymentLinkUrl: null,
      paidAt: "2026-11-20T15:00:00.000Z",
      coversPeriodStart: "2026-12-20T02:59:59.999Z",
      coversPeriodEnd: "2027-01-20T02:59:59.999Z",
      coversFromDate: null,
      coversUntilDate: null,
      createdByAdminEmail: null,
    };
    api.getRenewalCharge.mockResolvedValue(view({ recent: [paid] }));
    renderBlock();

    expect(await screen.findByText("Ver os últimos Pix da renovação")).toBeInTheDocument();
    expect(screen.getByText("Pago")).toBeInTheDocument();
    expect(
      screen.getByText("Premium · paga de 20/12/2026 a 19/01/2027 · gerado pela rodada automática"),
    ).toBeInTheDocument();
  });

  it("cancelado porque o ciclo mudou (R14): diz quando e por quê", async () => {
    const cancelled = {
      ...LIVE,
      id: "r-old",
      status: "CANCELLED",
      displayStatus: "CANCELLED",
      brCode: null,
      qrCodeImage: null,
      paymentLinkUrl: null,
      cancelledAt: "2026-12-21T17:32:00.000Z", // 21/12 às 14:32 em Brasília
      cancelledByAdminEmail: "system:cycle-moved",
    };
    api.getRenewalCharge.mockResolvedValue(view({ recent: [cancelled] }));
    renderBlock();

    expect(await screen.findByText("Cancelado")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Premium · paga de 20/01/2027 a 19/02/2027 · gerado por denner@freela.com · cancelado em 21/12 às 14:32 porque o ciclo ou o plano da empresa mudou",
      ),
    ).toBeInTheDocument();
  });
});

describe("RenewalPixBlock — cobrança em PDF e nota fiscal", () => {
  const DOCS = { enabled: true, emailTo: "dono@loja.com", chargeId: null, nfse: null };
  const PENDING = { status: "PENDING", number: null, pdfUrl: null, failureReason: null };
  const GENERATE = "Gerar Pix para renovar o plano atual (R$ 199,00)";

  /** Espera a leitura dos documentos chegar antes de clicar. */
  const openGenerate = async () => {
    renderBlock();
    const button = await screen.findByRole("button", { name: GENERATE });
    await waitFor(() => expect(api.getRenewalDocuments).toHaveBeenCalled());
    await act(async () => {});
    fireEvent.click(button);
    return screen.findByRole("dialog");
  };

  it("um clique: confirma, gera o Pix e manda a cobrança e a nota daquele Pix", async () => {
    api.getRenewalDocuments.mockResolvedValue(DOCS);
    api.openRenewalCharge.mockImplementation(async () => {
      api.getRenewalCharge.mockResolvedValue(view({ live: LIVE, recent: [LIVE] }));
      api.getRenewalDocuments.mockResolvedValue({ ...DOCS, chargeId: "r-1", nfse: PENDING });
      return { charge: LIVE, reused: false, replacedChargeId: null };
    });
    api.sendRenewalDocuments.mockResolvedValue({
      email: { sent: true, to: "dono@loja.com", error: null },
      nfse: PENDING,
      nfseOutcome: "SUBMITTED",
    });

    const dialog = await openGenerate();
    expect(api.openRenewalCharge).not.toHaveBeenCalled();
    expect(dialog).toHaveTextContent("vai agora para dono@loja.com");
    expect(dialog).toHaveTextContent("emitida antes do pagamento");
    fireEvent.click(within(dialog).getByRole("button", { name: "Gerar e enviar" }));

    expect(await screen.findByText("Cobrança enviada para dono@loja.com.")).toBeInTheDocument();
    expect(api.openRenewalCharge).toHaveBeenCalledTimes(1);
    expect(api.openRenewalCharge.mock.calls[0][1]).toMatchObject({ expectedAmountInCents: 19900 });
    expect(api.sendRenewalDocuments).toHaveBeenCalledTimes(1);
    expect(api.sendRenewalDocuments).toHaveBeenCalledWith("store-1", "r-1");
    expect(await screen.findByText(/em processamento na prefeitura/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("“Só gerar o Pix” não manda nada à empresa", async () => {
    api.getRenewalDocuments.mockResolvedValue(DOCS);
    api.openRenewalCharge.mockResolvedValue({ charge: LIVE, reused: false, replacedChargeId: null });
    const dialog = await openGenerate();
    fireEvent.click(within(dialog).getByRole("button", { name: "Só gerar o Pix" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(api.openRenewalCharge).toHaveBeenCalledTimes(1);
    expect(api.sendRenewalDocuments).not.toHaveBeenCalled();
  });

  it("o Pix não saiu: nada é enviado", async () => {
    api.getRenewalDocuments.mockResolvedValue(DOCS);
    api.openRenewalCharge.mockRejectedValue(
      apiError(502, { error: { code: "PROVIDER_FAILED", message: "A Woovi não gerou o Pix." } }),
    );
    const dialog = await openGenerate();
    fireEvent.click(within(dialog).getByRole("button", { name: "Gerar e enviar" }));
    expect(await screen.findByText("A Woovi não gerou o Pix.")).toBeInTheDocument();
    expect(api.sendRenewalDocuments).not.toHaveBeenCalled();
  });

  it("Pix já aberto: envia; outra nota viva do ciclo aparece como problema", async () => {
    api.getRenewalCharge.mockResolvedValue(view({ live: LIVE, recent: [LIVE] }));
    api.getRenewalDocuments.mockResolvedValue({ ...DOCS, chargeId: "r-1" });
    api.sendRenewalDocuments.mockResolvedValue({
      email: { sent: true, to: "dono@loja.com", error: null },
      nfse: null,
      nfseOutcome: "OTHER_NOTE_ALIVE",
    });
    renderBlock();
    fireEvent.click(await screen.findByRole("button", { name: "Enviar cobrança e nota fiscal" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Enviar" }),
    );
    expect(await screen.findByText(/Cancele a antiga na Asaas/)).toBeInTheDocument();
    expect(api.openRenewalCharge).not.toHaveBeenCalled();
  });

  it("nota emitida: número, link e só o reenvio da cobrança", async () => {
    api.getRenewalCharge.mockResolvedValue(view({ live: LIVE, recent: [LIVE] }));
    api.getRenewalDocuments.mockResolvedValue({
      ...DOCS,
      chargeId: "r-1",
      nfse: { status: "ISSUED", number: "58", pdfUrl: "https://nf/58.pdf", failureReason: null },
    });
    renderBlock();
    expect(await screen.findByText("Nota fiscal nº 58 emitida.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Abrir a nota" })).toHaveAttribute(
      "href",
      "https://nf/58.pdf",
    );
    fireEvent.click(screen.getByRole("button", { name: "Enviar a cobrança de novo" }));
    expect(await screen.findByRole("dialog")).toHaveTextContent(
      "A nota fiscal não é emitida de novo.",
    );
  });
});
